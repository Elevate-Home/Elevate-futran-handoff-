"use server"

import { revalidatePath } from "next/cache"
import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"
import type {
  ProductRow,
  ProductImageRow,
  ProductAuditRow,
  ProductStats,
  ProductCategory,
} from "@/lib/admin/product-types"
import { PRODUCT_CATEGORY_ORDER } from "@/lib/admin/product-types"

// All public row / stat types intentionally live in `lib/admin/product-types.ts`
// so this "use server" module only exports callable async actions.

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Convert a free-form product name into a URL slug. Used when creating a
 * product without an explicit slug. Idempotent + collision-safe because
 * the DB has a UNIQUE constraint on slug and we surface the error on
 * conflict instead of retrying blindly.
 */
function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
}

// ---------------------------------------------------------------------------
// READ: list all products (active + inactive) for admin UI
// ---------------------------------------------------------------------------
export async function listProducts(): Promise<AdminActionResult<ProductRow[]>> {
  return withAdmin(async ({ admin }) => {
    // Parallel read of products + images (two round-trips is fine at
    // our catalog size; indexes cover both).
    const [productsRes, imagesRes] = await Promise.all([
      admin
        .from("products")
        .select("*")
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: false }),
      admin
        .from("product_images")
        .select("*")
        .order("display_order", { ascending: true }),
    ])

    if (productsRes.error) throw new Error(productsRes.error.message)
    if (imagesRes.error) throw new Error(imagesRes.error.message)

    const images = (imagesRes.data ?? []) as ProductImageRow[]
    const imagesByProduct = new Map<string, ProductImageRow[]>()
    for (const img of images) {
      const arr = imagesByProduct.get(img.product_id) ?? []
      arr.push(img)
      imagesByProduct.set(img.product_id, arr)
    }

    const rows = (productsRes.data ?? []).map((p) => ({
      ...(p as Omit<ProductRow, "images">),
      images: imagesByProduct.get((p as { id: string }).id) ?? [],
    })) as ProductRow[]

    return rows
  })
}

// ---------------------------------------------------------------------------
// READ: aggregate stats for the header strip
// ---------------------------------------------------------------------------
export async function getProductStats(): Promise<
  AdminActionResult<ProductStats>
> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin.from("products").select("*")
    if (error) throw new Error(error.message)

    const stats: ProductStats = {
      total: 0,
      active: 0,
      inactive: 0,
      lowStock: 0,
      outOfStock: 0,
      premiumCount: 0,
      inventoryValueCents: 0,
      categoryCounts: Object.fromEntries(
        PRODUCT_CATEGORY_ORDER.map((c) => [c, 0]),
      ) as Record<ProductCategory, number>,
    }

    for (const row of (data ?? []) as ProductRow[]) {
      stats.total += 1
      if (row.is_active) stats.active += 1
      else stats.inactive += 1
      if (row.is_premium) stats.premiumCount += 1
      if (row.track_inventory) {
        if (row.inventory_count === 0) stats.outOfStock += 1
        else if (row.inventory_count <= row.low_stock_threshold)
          stats.lowStock += 1
      }
      stats.inventoryValueCents += row.price_cents * row.inventory_count
      stats.categoryCounts[row.category] =
        (stats.categoryCounts[row.category] ?? 0) + 1
    }

    return stats
  })
}

// ---------------------------------------------------------------------------
// READ: single-product audit history (drawer > History tab)
// ---------------------------------------------------------------------------
export async function listProductAudit(
  productId: string,
): Promise<AdminActionResult<ProductAuditRow[]>> {
  return withAdmin(async ({ admin }) => {
    // Two-step rather than a PostgREST embedded join so we don't depend
    // on Supabase inferring the FK relationship name. Matches the
    // pattern used by listPreorderStatusHistory in admin-preorders.ts.
    const { data, error } = await admin
      .from("product_audit")
      .select("id, product_id, actor_user_id, action, changes, note, created_at")
      .eq("product_id", productId)
      .order("created_at", { ascending: false })
      .limit(100)
    if (error) throw new Error(error.message)

    const actorIds = Array.from(
      new Set(
        (data ?? [])
          .map((r: Record<string, unknown>) => r.actor_user_id as string | null)
          .filter((v): v is string => typeof v === "string" && v.length > 0),
      ),
    )
    const actorById = new Map<
      string,
      { full_name: string | null; email: string | null }
    >()
    if (actorIds.length > 0) {
      const { data: actors } = await admin
        .from("users")
        .select("id, full_name, email")
        .in("id", actorIds)
      for (const a of actors ?? []) {
        actorById.set(a.id as string, {
          full_name: (a.full_name as string | null) ?? null,
          email: (a.email as string | null) ?? null,
        })
      }
    }

    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => {
      const actor = r.actor_user_id
        ? actorById.get(r.actor_user_id as string)
        : undefined
      return {
        id: r.id as string,
        product_id: (r.product_id as string | null) ?? null,
        actor_user_id: (r.actor_user_id as string | null) ?? null,
        actor_name: actor?.full_name ?? null,
        actor_email: actor?.email ?? null,
        action: r.action as string,
        changes: (r.changes as Record<string, unknown>) ?? {},
        note: (r.note as string | null) ?? null,
        created_at: r.created_at as string,
      }
    })
  })
}

// ---------------------------------------------------------------------------
// CREATE
// ---------------------------------------------------------------------------
export type CreateProductInput = {
  name: string
  slug?: string
  sku?: string | null
  short_description?: string
  long_description?: string
  price_cents: number
  compare_at_price_cents?: number | null
  category?: ProductCategory
  inventory_count?: number
  low_stock_threshold?: number
  track_inventory?: boolean
  image_url?: string | null
  is_premium?: boolean
  is_active?: boolean
  display_order?: number
  is_featured?: boolean
  badge_text?: string | null
  badge_color?: string | null
  seo_title?: string | null
  seo_description?: string | null
  seo_keywords?: string[]
  internal_notes?: string
  public_notes?: string
}

export async function createProduct(
  input: CreateProductInput,
): Promise<AdminActionResult<ProductRow>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    const slug = input.slug?.trim() || slugify(input.name)
    if (!slug) throw new Error("Unable to derive a slug from the product name.")

    const insertRow = {
      name: input.name.trim(),
      slug,
      sku: input.sku ?? null,
      short_description: input.short_description ?? "",
      long_description: input.long_description ?? "",
      price_cents: input.price_cents,
      compare_at_price_cents: input.compare_at_price_cents ?? null,
      category: input.category ?? "filter",
      inventory_count: input.inventory_count ?? 0,
      low_stock_threshold: input.low_stock_threshold ?? 5,
      track_inventory: input.track_inventory ?? true,
      image_url: input.image_url ?? null,
      is_premium: input.is_premium ?? false,
      is_active: input.is_active ?? true,
      display_order: input.display_order ?? 0,
      is_featured: input.is_featured ?? false,
      badge_text: input.badge_text ?? null,
      badge_color: input.badge_color ?? "green",
      seo_title: input.seo_title ?? null,
      seo_description: input.seo_description ?? null,
      seo_keywords: input.seo_keywords ?? [],
      internal_notes: input.internal_notes ?? "",
      public_notes: input.public_notes ?? "",
      created_by: actorId,
      updated_by: actorId,
    }

    const { data, error } = await admin
      .from("products")
      .insert(insertRow)
      .select("*")
      .single()
    if (error) throw new Error(error.message)
    const row = data as Omit<ProductRow, "images">

    // Write audit entry. Failures here are non-fatal: a create that
    // succeeded at the products table shouldn't roll back because the
    // audit trail insert blipped.
    await admin.from("product_audit").insert({
      product_id: row.id,
      actor_user_id: actorId,
      action: "create",
      changes: { after: insertRow },
    })

    revalidatePath("/admin/store")
    revalidatePath("/store")
    return { ...row, images: [] } as ProductRow
  })
}

// ---------------------------------------------------------------------------
// UPDATE
// ---------------------------------------------------------------------------
export type UpdateProductInput = Partial<CreateProductInput> & {
  id: string
  changeNote?: string
}

export async function updateProduct(
  input: UpdateProductInput,
): Promise<AdminActionResult<ProductRow>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    // Fetch current state for diffing in the audit log.
    const { data: before, error: beforeErr } = await admin
      .from("products")
      .select("*")
      .eq("id", input.id)
      .single()
    if (beforeErr) throw new Error(beforeErr.message)

    const { id, changeNote, ...rest } = input
    const patch: Record<string, unknown> = { updated_by: actorId }
    for (const [k, v] of Object.entries(rest)) {
      if (v !== undefined) patch[k] = v
    }
    if (rest.name && !rest.slug) {
      // Don't silently re-slug on rename — stable slugs matter for SEO.
      // Admins who want a new slug provide one explicitly.
    }

    const { data: after, error } = await admin
      .from("products")
      .update(patch)
      .eq("id", id)
      .select("*")
      .single()
    if (error) throw new Error(error.message)

    const changes: Record<string, { from: unknown; to: unknown }> = {}
    for (const key of Object.keys(patch)) {
      if (key === "updated_by") continue
      const from = (before as Record<string, unknown>)[key]
      const to = (after as Record<string, unknown>)[key]
      if (JSON.stringify(from) !== JSON.stringify(to)) {
        changes[key] = { from, to }
      }
    }
    await admin.from("product_audit").insert({
      product_id: id,
      actor_user_id: actorId,
      action: "update",
      changes,
      note: changeNote ?? null,
    })

    revalidatePath("/admin/store")
    revalidatePath("/store")

    const { data: imgs } = await admin
      .from("product_images")
      .select("*")
      .eq("product_id", id)
      .order("display_order", { ascending: true })

    return {
      ...(after as Omit<ProductRow, "images">),
      images: (imgs ?? []) as ProductImageRow[],
    } as ProductRow
  })
}

// ---------------------------------------------------------------------------
// DELETE (soft by default: flip is_active=false; hard delete opt-in)
// ---------------------------------------------------------------------------
export async function deleteProduct(args: {
  id: string
  hard?: boolean
  note?: string
}): Promise<AdminActionResult<{ deleted: boolean }>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    if (args.hard) {
      const { error } = await admin.from("products").delete().eq("id", args.id)
      if (error) throw new Error(error.message)
      // FK cascade removes product_images; audit_log rows keep product_id
      // because of ON DELETE SET NULL, so the history survives the row.
      await admin.from("product_audit").insert({
        product_id: null,
        actor_user_id: actorId,
        action: "delete_hard",
        changes: { id: args.id },
        note: args.note ?? null,
      })
    } else {
      const { error } = await admin
        .from("products")
        .update({ is_active: false, updated_by: actorId })
        .eq("id", args.id)
      if (error) throw new Error(error.message)
      await admin.from("product_audit").insert({
        product_id: args.id,
        actor_user_id: actorId,
        action: "delete_soft",
        changes: { is_active: { from: true, to: false } },
        note: args.note ?? null,
      })
    }

    revalidatePath("/admin/store")
    revalidatePath("/store")
    return { deleted: true }
  })
}

// ---------------------------------------------------------------------------
// IMAGES (gallery beyond the hero image_url)
// ---------------------------------------------------------------------------
export async function addProductImage(args: {
  productId: string
  url: string
  altText?: string
}): Promise<AdminActionResult<ProductImageRow>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    // Place new image at end of current order. One extra round-trip to
    // read the current max — avoids the fragile "just use 999" trick.
    const { data: existing } = await admin
      .from("product_images")
      .select("display_order")
      .eq("product_id", args.productId)
      .order("display_order", { ascending: false })
      .limit(1)
    const nextOrder =
      existing && existing.length > 0
        ? ((existing[0].display_order as number) ?? 0) + 10
        : 10

    const { data, error } = await admin
      .from("product_images")
      .insert({
        product_id: args.productId,
        url: args.url.trim(),
        alt_text: args.altText ?? "",
        display_order: nextOrder,
      })
      .select("*")
      .single()
    if (error) throw new Error(error.message)

    await admin.from("product_audit").insert({
      product_id: args.productId,
      actor_user_id: actorId,
      action: "image_add",
      changes: { url: args.url },
    })

    revalidatePath("/admin/store")
    return data as ProductImageRow
  })
}

export async function removeProductImage(args: {
  imageId: string
}): Promise<AdminActionResult<{ removed: true }>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    const { data: img } = await admin
      .from("product_images")
      .select("product_id, url")
      .eq("id", args.imageId)
      .single()

    const { error } = await admin
      .from("product_images")
      .delete()
      .eq("id", args.imageId)
    if (error) throw new Error(error.message)

    if (img) {
      await admin.from("product_audit").insert({
        product_id: (img as { product_id: string }).product_id,
        actor_user_id: actorId,
        action: "image_remove",
        changes: { url: (img as { url: string }).url },
      })
    }
    revalidatePath("/admin/store")
    return { removed: true as const }
  })
}

export async function reorderProductImages(args: {
  productId: string
  imageIds: string[] // new order, first = position 10, step 10
}): Promise<AdminActionResult<{ reordered: true }>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    // Sequence of updates, one per image. Kept simple (no bulk) because
    // the gallery is small and RLS policies/triggers stay clearer.
    for (let i = 0; i < args.imageIds.length; i += 1) {
      const { error } = await admin
        .from("product_images")
        .update({ display_order: (i + 1) * 10 })
        .eq("id", args.imageIds[i])
        .eq("product_id", args.productId)
      if (error) throw new Error(error.message)
    }
    await admin.from("product_audit").insert({
      product_id: args.productId,
      actor_user_id: actorId,
      action: "reorder",
      changes: { order: args.imageIds },
    })
    revalidatePath("/admin/store")
    return { reordered: true as const }
  })
}
