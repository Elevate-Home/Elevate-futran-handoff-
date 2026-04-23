"use server"

import { revalidatePath } from "next/cache"
import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"
import type {
  ContentBlockRow,
  ContentBlockAuditRow,
  ContentBlockStats,
  ContentBlockType,
  ContentBlockStatus,
  ContentBlockTier,
} from "@/lib/admin/content-types"
import { effectiveContentStatus } from "@/lib/admin/content-types"

// All public row / stat types intentionally live in `lib/admin/content-types.ts`
// so this "use server" module only exports callable async actions.

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
}

// Look up display names for a set of user ids. Returns a Map so we
// can attach actor_name / updated_by_name fields without pulling the
// users table into a PostgREST embedded join (which is brittle when
// FK relationship names change).
async function resolveUserNames(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  ids: Array<string | null | undefined>,
): Promise<Map<string, { full_name: string | null; email: string | null }>> {
  const unique = Array.from(
    new Set(ids.filter((v): v is string => typeof v === "string" && v.length > 0)),
  )
  const map = new Map<string, { full_name: string | null; email: string | null }>()
  if (unique.length === 0) return map
  const { data } = await admin
    .from("users")
    .select("id, full_name, email")
    .in("id", unique)
  for (const u of data ?? []) {
    map.set(u.id as string, {
      full_name: (u.full_name as string | null) ?? null,
      email: (u.email as string | null) ?? null,
    })
  }
  return map
}

// ---------------------------------------------------------------------------
// READ: list all content blocks for admin UI
// ---------------------------------------------------------------------------
// Uses the service role inside withAdmin so drafts + tier-gated
// rows are all visible, regardless of the Phase 4 public-read RLS.
export async function listContentBlocks(): Promise<
  AdminActionResult<ContentBlockRow[]>
> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("content_blocks")
      .select("*")
      .is("deleted_at", null)
      .order("type", { ascending: true })
      .order("display_order", { ascending: true })
      .order("updated_at", { ascending: false })

    if (error) throw new Error(error.message)

    const rows = (data ?? []) as ContentBlockRow[]

    // Attach author / editor names for the History + Overview tabs.
    const names = await resolveUserNames(
      admin,
      rows.flatMap((r) => [r.created_by, r.updated_by]),
    )
    return rows.map((r) => ({
      ...r,
      created_by_name: r.created_by ? names.get(r.created_by)?.full_name ?? null : null,
      updated_by_name: r.updated_by ? names.get(r.updated_by)?.full_name ?? null : null,
    }))
  })
}

// ---------------------------------------------------------------------------
// READ: single block by id (for drawer deep-link)
// ---------------------------------------------------------------------------
export async function getContentBlock(
  id: string,
): Promise<AdminActionResult<ContentBlockRow | null>> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("content_blocks")
      .select("*")
      .eq("id", id)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) return null

    const row = data as ContentBlockRow
    const names = await resolveUserNames(admin, [row.created_by, row.updated_by])
    return {
      ...row,
      created_by_name: row.created_by ? names.get(row.created_by)?.full_name ?? null : null,
      updated_by_name: row.updated_by ? names.get(row.updated_by)?.full_name ?? null : null,
    }
  })
}

// ---------------------------------------------------------------------------
// READ: stats for the header strip
// ---------------------------------------------------------------------------
export async function getContentBlockStats(): Promise<
  AdminActionResult<ContentBlockStats>
> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("content_blocks")
      .select("status, publish_at, unpublish_at, deleted_at")
      .is("deleted_at", null)

    if (error) throw new Error(error.message)

    const stats: ContentBlockStats = {
      total: 0,
      live: 0,
      scheduled: 0,
      draft: 0,
      archived: 0,
      upcoming: 0,
      expiring: 0,
    }

    const now = new Date()
    const thirtyDays = 30 * 24 * 60 * 60 * 1000

    for (const row of (data ?? []) as Array<{
      status: ContentBlockStatus
      publish_at: string | null
      unpublish_at: string | null
      deleted_at: string | null
    }>) {
      stats.total += 1
      const eff = effectiveContentStatus(row, now)
      stats[eff] += 1

      if (row.publish_at) {
        const pub = new Date(row.publish_at).getTime()
        if (pub > now.getTime() && pub - now.getTime() <= thirtyDays) {
          stats.upcoming += 1
        }
      }
      if (row.unpublish_at) {
        const unp = new Date(row.unpublish_at).getTime()
        if (unp > now.getTime() && unp - now.getTime() <= thirtyDays) {
          stats.expiring += 1
        }
      }
    }

    return stats
  })
}

// ---------------------------------------------------------------------------
// READ: per-block audit history
// ---------------------------------------------------------------------------
export async function listContentBlockAudit(
  blockId: string,
): Promise<AdminActionResult<ContentBlockAuditRow[]>> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("content_block_audit")
      .select("id, block_id, actor_user_id, action, changes, note, created_at")
      .eq("block_id", blockId)
      .order("created_at", { ascending: false })
      .limit(100)
    if (error) throw new Error(error.message)

    const rows = (data ?? []) as Array<Record<string, unknown>>
    const names = await resolveUserNames(
      admin,
      rows.map((r) => r.actor_user_id as string | null),
    )

    return rows.map((r) => {
      const actor = r.actor_user_id
        ? names.get(r.actor_user_id as string)
        : undefined
      return {
        id: r.id as string,
        block_id: (r.block_id as string | null) ?? null,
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
// PREVIEW: service-role fetch of blocks as-of a target date
// ---------------------------------------------------------------------------
// Powers the admin drawer's "Preview as of..." mode. Unlike the
// public-read RLS (which only exposes target_tier = 'all'), this
// returns rows of any tier so the author can see exactly what a
// Phase 5 tier-aware delivery layer will serve. Admin-only because
// it runs inside withAdmin.
export async function previewContentBlocksAt(args: {
  at: string // ISO timestamp
  tier?: ContentBlockTier
  type?: ContentBlockType
}): Promise<AdminActionResult<ContentBlockRow[]>> {
  return withAdmin(async ({ admin }) => {
    let q = admin
      .from("content_blocks")
      .select("*")
      .is("deleted_at", null)
      .order("display_order", { ascending: true })

    if (args.type) q = q.eq("type", args.type)
    if (args.tier) q = q.in("target_tier", ["all", args.tier])

    const { data, error } = await q
    if (error) throw new Error(error.message)

    const atMs = new Date(args.at).getTime()
    return (data ?? [])
      .filter((r: Record<string, unknown>) => {
        const eff = effectiveContentStatus(
          r as Pick<
            ContentBlockRow,
            "status" | "publish_at" | "unpublish_at" | "deleted_at"
          >,
          new Date(atMs),
        )
        return eff === "live"
      })
      .map((r) => r as ContentBlockRow)
  })
}

// ---------------------------------------------------------------------------
// CREATE
// ---------------------------------------------------------------------------
export type CreateContentBlockInput = {
  type: ContentBlockType
  slug?: string
  title: string
  payload?: Record<string, unknown>
  status?: ContentBlockStatus
  publish_at?: string | null
  unpublish_at?: string | null
  target_tier?: ContentBlockTier
  display_order?: number
  internal_notes?: string
}

export async function createContentBlock(
  input: CreateContentBlockInput,
): Promise<AdminActionResult<ContentBlockRow>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    const slug = input.slug?.trim() || slugify(input.title)
    if (!slug) throw new Error("Unable to derive a slug from the title.")

    const insertRow = {
      type: input.type,
      slug,
      title: input.title,
      payload: input.payload ?? {},
      status: input.status ?? "draft",
      publish_at: input.publish_at ?? null,
      unpublish_at: input.unpublish_at ?? null,
      target_tier: input.target_tier ?? "all",
      display_order: input.display_order ?? 0,
      internal_notes: input.internal_notes ?? "",
      created_by: actorId,
      updated_by: actorId,
    }

    const { data, error } = await admin
      .from("content_blocks")
      .insert(insertRow)
      .select()
      .single()
    if (error) throw new Error(error.message)
    const row = data as ContentBlockRow

    await admin.from("content_block_audit").insert({
      block_id: row.id,
      actor_user_id: actorId,
      action: "create",
      changes: { after: insertRow },
    })

    revalidatePath("/admin/content")
    return row
  })
}

// ---------------------------------------------------------------------------
// UPDATE
// ---------------------------------------------------------------------------
export type UpdateContentBlockInput = Partial<
  Omit<ContentBlockRow, "id" | "created_at" | "updated_at" | "created_by">
> & {
  id: string
  changeNote?: string
}

export async function updateContentBlock(
  input: UpdateContentBlockInput,
): Promise<AdminActionResult<ContentBlockRow>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    const { data: before, error: beforeErr } = await admin
      .from("content_blocks")
      .select("*")
      .eq("id", input.id)
      .single()
    if (beforeErr) throw new Error(beforeErr.message)

    const { id, changeNote, ...rest } = input
    const patch: Record<string, unknown> = { updated_by: actorId }
    for (const [k, v] of Object.entries(rest)) {
      if (v !== undefined) patch[k] = v
    }

    const { data, error } = await admin
      .from("content_blocks")
      .update(patch)
      .eq("id", id)
      .select()
      .single()
    if (error) throw new Error(error.message)

    // Shallow diff for the audit log so History can show what changed.
    const changes: Record<string, { from: unknown; to: unknown }> = {}
    for (const k of Object.keys(patch)) {
      if (k === "updated_by") continue
      const b = (before as Record<string, unknown>)[k]
      const a = (data as Record<string, unknown>)[k]
      if (JSON.stringify(b) !== JSON.stringify(a)) {
        changes[k] = { from: b, to: a }
      }
    }

    await admin.from("content_block_audit").insert({
      block_id: id,
      actor_user_id: actorId,
      action: "update",
      changes,
      note: changeNote ?? null,
    })

    revalidatePath("/admin/content")
    return data as ContentBlockRow
  })
}

// ---------------------------------------------------------------------------
// PUBLISH / UNPUBLISH shortcuts
// ---------------------------------------------------------------------------
// Single-click lifecycle controls for the drawer. Thin wrappers around
// updateContentBlock that write a targeted audit entry so History
// reads "published" / "archived" rather than a generic "update".
export async function publishContentBlock(args: {
  id: string
  note?: string
}): Promise<AdminActionResult<ContentBlockRow>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    const { data, error } = await admin
      .from("content_blocks")
      .update({ status: "live", updated_by: actorId })
      .eq("id", args.id)
      .select()
      .single()
    if (error) throw new Error(error.message)
    await admin.from("content_block_audit").insert({
      block_id: args.id,
      actor_user_id: actorId,
      action: "publish",
      changes: { status: { to: "live" } },
      note: args.note ?? null,
    })
    revalidatePath("/admin/content")
    return data as ContentBlockRow
  })
}

export async function archiveContentBlock(args: {
  id: string
  note?: string
}): Promise<AdminActionResult<ContentBlockRow>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    const { data, error } = await admin
      .from("content_blocks")
      .update({ status: "archived", updated_by: actorId })
      .eq("id", args.id)
      .select()
      .single()
    if (error) throw new Error(error.message)
    await admin.from("content_block_audit").insert({
      block_id: args.id,
      actor_user_id: actorId,
      action: "archive",
      changes: { status: { to: "archived" } },
      note: args.note ?? null,
    })
    revalidatePath("/admin/content")
    return data as ContentBlockRow
  })
}

// ---------------------------------------------------------------------------
// DELETE (soft by default; hard available to clean up test rows)
// ---------------------------------------------------------------------------
export async function deleteContentBlock(args: {
  id: string
  hard?: boolean
  note?: string
}): Promise<AdminActionResult<{ removed: true }>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    if (args.hard) {
      const { error } = await admin
        .from("content_blocks")
        .delete()
        .eq("id", args.id)
      if (error) throw new Error(error.message)
      await admin.from("content_block_audit").insert({
        block_id: null,
        actor_user_id: actorId,
        action: "delete_hard",
        changes: { id: args.id },
        note: args.note ?? null,
      })
    } else {
      const { error } = await admin
        .from("content_blocks")
        .update({
          deleted_at: new Date().toISOString(),
          updated_by: actorId,
        })
        .eq("id", args.id)
      if (error) throw new Error(error.message)
      await admin.from("content_block_audit").insert({
        block_id: args.id,
        actor_user_id: actorId,
        action: "delete_soft",
        changes: { deleted_at: { to: "now" } },
        note: args.note ?? null,
      })
    }
    revalidatePath("/admin/content")
    return { removed: true as const }
  })
}
