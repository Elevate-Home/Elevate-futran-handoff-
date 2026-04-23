"use server"

import { revalidatePath } from "next/cache"
import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"
import type {
  CouponRow,
  CouponRedemptionRow,
  CouponAuditRow,
  CouponStats,
  CouponDiscountType,
  CouponAppliesTo,
} from "@/lib/admin/coupon-types"

// Public row types live in `lib/admin/coupon-types.ts` so this "use server"
// module only re-exports callable async actions.

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Normalize a user-entered coupon code. Codes are unique case-insensitive
 *  at the DB layer (functional index) but we canonicalize to uppercase so
 *  what the customer sees matches what's stored. */
function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "")
}

// ---------------------------------------------------------------------------
// READ: list all coupons with aggregated redemption stats
// ---------------------------------------------------------------------------
export async function listCoupons(): Promise<AdminActionResult<CouponRow[]>> {
  return withAdmin(async ({ admin }) => {
    const { data: coupons, error } = await admin
      .from("coupons")
      .select("*")
      .order("created_at", { ascending: false })
    if (error) throw new Error(error.message)

    // Pull all redemptions so we can compute counts + sums in one pass.
    // Table is small in Phase 3; swap for a grouped SQL view if it grows.
    const { data: redemptions, error: redErr } = await admin
      .from("coupon_redemptions")
      .select("coupon_id, discount_applied_cents")
    if (redErr) throw new Error(redErr.message)

    const byId = new Map<string, { count: number; sumCents: number }>()
    for (const r of (redemptions ?? []) as Array<{
      coupon_id: string
      discount_applied_cents: number
    }>) {
      const cur = byId.get(r.coupon_id) ?? { count: 0, sumCents: 0 }
      cur.count += 1
      cur.sumCents += r.discount_applied_cents
      byId.set(r.coupon_id, cur)
    }

    return ((coupons ?? []) as Array<Omit<
      CouponRow,
      "redemption_count" | "total_discount_applied_cents"
    >>).map((c) => {
      const agg = byId.get(c.id) ?? { count: 0, sumCents: 0 }
      return {
        ...c,
        redemption_count: agg.count,
        total_discount_applied_cents: agg.sumCents,
      } as CouponRow
    })
  })
}

// ---------------------------------------------------------------------------
// READ: aggregate stats for the header strip
// ---------------------------------------------------------------------------
export async function getCouponStats(): Promise<
  AdminActionResult<CouponStats>
> {
  return withAdmin(async ({ admin }) => {
    const [couponsRes, redemptionsRes] = await Promise.all([
      admin.from("coupons").select("*"),
      admin
        .from("coupon_redemptions")
        .select("discount_applied_cents"),
    ])
    if (couponsRes.error) throw new Error(couponsRes.error.message)
    if (redemptionsRes.error) throw new Error(redemptionsRes.error.message)

    const now = Date.now()
    const thirtyDays = 30 * 24 * 60 * 60 * 1000

    const stats: CouponStats = {
      total: 0,
      active: 0,
      inactive: 0,
      expired: 0,
      expiringSoon: 0,
      exclusiveCount: 0,
      totalRedemptions: 0,
      totalDiscountAppliedCents: 0,
    }

    for (const row of (couponsRes.data ?? []) as CouponRow[]) {
      stats.total += 1
      if (row.is_exclusive) stats.exclusiveCount += 1
      const expiryMs = row.expires_at ? Date.parse(row.expires_at) : null
      const isExpired = expiryMs !== null && expiryMs < now

      if (isExpired) stats.expired += 1
      if (row.is_active && !isExpired) stats.active += 1
      if (!row.is_active) stats.inactive += 1
      if (
        row.is_active &&
        expiryMs !== null &&
        !isExpired &&
        expiryMs - now < thirtyDays
      ) {
        stats.expiringSoon += 1
      }
    }

    for (const r of (redemptionsRes.data ?? []) as Array<{
      discount_applied_cents: number
    }>) {
      stats.totalRedemptions += 1
      stats.totalDiscountAppliedCents += r.discount_applied_cents
    }

    return stats
  })
}

// ---------------------------------------------------------------------------
// READ: single-coupon redemption ledger
// ---------------------------------------------------------------------------
export async function listCouponRedemptions(
  couponId: string,
): Promise<AdminActionResult<CouponRedemptionRow[]>> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("coupon_redemptions")
      .select(
        "id, coupon_id, user_id, order_ref, discount_applied_cents, metadata, created_at",
      )
      .eq("coupon_id", couponId)
      .order("created_at", { ascending: false })
      .limit(500)
    if (error) throw new Error(error.message)

    const userIds = Array.from(
      new Set(
        (data ?? [])
          .map((r: Record<string, unknown>) => r.user_id as string | null)
          .filter((v): v is string => typeof v === "string" && v.length > 0),
      ),
    )
    const usersById = new Map<
      string,
      { full_name: string | null; email: string | null }
    >()
    if (userIds.length > 0) {
      const { data: users } = await admin
        .from("users")
        .select("id, full_name, email")
        .in("id", userIds)
      for (const u of users ?? []) {
        usersById.set(u.id as string, {
          full_name: (u.full_name as string | null) ?? null,
          email: (u.email as string | null) ?? null,
        })
      }
    }

    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => {
      const u = r.user_id ? usersById.get(r.user_id as string) : undefined
      return {
        id: r.id as string,
        coupon_id: r.coupon_id as string,
        user_id: (r.user_id as string | null) ?? null,
        user_name: u?.full_name ?? null,
        user_email: u?.email ?? null,
        order_ref: (r.order_ref as string | null) ?? null,
        discount_applied_cents: (r.discount_applied_cents as number) ?? 0,
        metadata: (r.metadata as Record<string, unknown>) ?? {},
        created_at: r.created_at as string,
      }
    })
  })
}

// ---------------------------------------------------------------------------
// READ: single-coupon audit history
// ---------------------------------------------------------------------------
export async function listCouponAudit(
  couponId: string,
): Promise<AdminActionResult<CouponAuditRow[]>> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("coupon_audit")
      .select("id, coupon_id, actor_user_id, action, changes, note, created_at")
      .eq("coupon_id", couponId)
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
        coupon_id: (r.coupon_id as string | null) ?? null,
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
export type CreateCouponInput = {
  code: string
  title: string
  description?: string
  discount_type?: CouponDiscountType
  discount_value?: number
  discount_display_text?: string
  starts_at?: string | null
  expires_at?: string | null
  is_active?: boolean
  is_exclusive?: boolean
  applies_to?: CouponAppliesTo
  product_ids?: string[]
  category_filters?: string[]
  min_subtotal_cents?: number
  max_uses_total?: number | null
  max_uses_per_user?: number | null
  stackable?: boolean
  internal_notes?: string
}

export async function createCoupon(
  input: CreateCouponInput,
): Promise<AdminActionResult<CouponRow>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    const code = normalizeCode(input.code)
    if (!code) throw new Error("Coupon code is required.")

    const insertRow = {
      code,
      title: input.title.trim(),
      description: input.description ?? "",
      discount_type: input.discount_type ?? "percent",
      discount_value: input.discount_value ?? 0,
      discount_display_text: input.discount_display_text ?? "",
      starts_at: input.starts_at ?? null,
      expires_at: input.expires_at ?? null,
      is_active: input.is_active ?? true,
      is_exclusive: input.is_exclusive ?? false,
      applies_to: input.applies_to ?? "all",
      product_ids: input.product_ids ?? [],
      category_filters: input.category_filters ?? [],
      min_subtotal_cents: input.min_subtotal_cents ?? 0,
      max_uses_total: input.max_uses_total ?? null,
      max_uses_per_user: input.max_uses_per_user ?? null,
      stackable: input.stackable ?? false,
      internal_notes: input.internal_notes ?? "",
      created_by: actorId,
      updated_by: actorId,
    }

    const { data, error } = await admin
      .from("coupons")
      .insert(insertRow)
      .select("*")
      .single()
    if (error) throw new Error(error.message)
    const row = data as Omit<
      CouponRow,
      "redemption_count" | "total_discount_applied_cents"
    >

    await admin.from("coupon_audit").insert({
      coupon_id: row.id,
      actor_user_id: actorId,
      action: "create",
      changes: { after: insertRow },
    })

    revalidatePath("/admin/coupons")
    revalidatePath("/coupons")
    return {
      ...row,
      redemption_count: 0,
      total_discount_applied_cents: 0,
    } as CouponRow
  })
}

// ---------------------------------------------------------------------------
// UPDATE
// ---------------------------------------------------------------------------
export type UpdateCouponInput = Partial<CreateCouponInput> & {
  id: string
  changeNote?: string
}

export async function updateCoupon(
  input: UpdateCouponInput,
): Promise<AdminActionResult<CouponRow>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    const { data: before, error: beforeErr } = await admin
      .from("coupons")
      .select("*")
      .eq("id", input.id)
      .single()
    if (beforeErr) throw new Error(beforeErr.message)

    const { id, changeNote, code, ...rest } = input
    const patch: Record<string, unknown> = { updated_by: actorId }
    if (code !== undefined) patch.code = normalizeCode(code)
    for (const [k, v] of Object.entries(rest)) {
      if (v !== undefined) patch[k] = v
    }

    const { data: after, error } = await admin
      .from("coupons")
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
    await admin.from("coupon_audit").insert({
      coupon_id: id,
      actor_user_id: actorId,
      action: "update",
      changes,
      note: changeNote ?? null,
    })

    // Re-compute aggregates so the caller always sees a consistent row.
    const { data: aggRows } = await admin
      .from("coupon_redemptions")
      .select("discount_applied_cents")
      .eq("coupon_id", id)
    const agg = (aggRows ?? []) as Array<{ discount_applied_cents: number }>

    revalidatePath("/admin/coupons")
    revalidatePath("/coupons")
    return {
      ...(after as Omit<
        CouponRow,
        "redemption_count" | "total_discount_applied_cents"
      >),
      redemption_count: agg.length,
      total_discount_applied_cents: agg.reduce(
        (s, r) => s + r.discount_applied_cents,
        0,
      ),
    } as CouponRow
  })
}

// ---------------------------------------------------------------------------
// DELETE (soft by default)
// ---------------------------------------------------------------------------
export async function deleteCoupon(args: {
  id: string
  hard?: boolean
  note?: string
}): Promise<AdminActionResult<{ deleted: boolean }>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    if (args.hard) {
      const { error } = await admin.from("coupons").delete().eq("id", args.id)
      if (error) throw new Error(error.message)
      await admin.from("coupon_audit").insert({
        coupon_id: null,
        actor_user_id: actorId,
        action: "delete_hard",
        changes: { id: args.id },
        note: args.note ?? null,
      })
    } else {
      const { error } = await admin
        .from("coupons")
        .update({ is_active: false, updated_by: actorId })
        .eq("id", args.id)
      if (error) throw new Error(error.message)
      await admin.from("coupon_audit").insert({
        coupon_id: args.id,
        actor_user_id: actorId,
        action: "delete_soft",
        changes: { is_active: { from: true, to: false } },
        note: args.note ?? null,
      })
    }

    revalidatePath("/admin/coupons")
    revalidatePath("/coupons")
    return { deleted: true }
  })
}
