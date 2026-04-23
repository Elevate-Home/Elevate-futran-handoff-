"use server"

import { withSection } from "@/lib/admin/with-section"
import type { AdminActionResult } from "@/lib/admin/with-admin"
import type {
  AuditFeedRow,
  AuditFeedFilters,
  AuditFeedStats,
} from "@/lib/admin/audit-types"

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

// Resolve display names/emails for a set of actor user ids. Same
// pattern the content admin actions use — we avoid PostgREST
// embedded joins for relationship-name stability.
async function resolveActors(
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

// Public row shape returned to the client — view row + resolved actor.
export type AuditFeedRowWithActor = AuditFeedRow & {
  actor_name: string | null
  actor_email: string | null
}

// ---------------------------------------------------------------------------
// READ: filtered page of the unified feed
// ---------------------------------------------------------------------------

const DEFAULT_PAGE_SIZE = 50

export async function listAuditFeed(
  filters: AuditFeedFilters = {},
): Promise<AdminActionResult<{ rows: AuditFeedRowWithActor[]; total: number }>> {
  return withSection("audit", "view", async ({ admin }) => {
    const page = Math.max(1, filters.page ?? 1)
    const pageSize = Math.min(200, Math.max(10, filters.page_size ?? DEFAULT_PAGE_SIZE))
    const from = (page - 1) * pageSize
    const to = from + pageSize - 1

    // If filtering by actor_email, resolve to user id first. The
    // admin_audit_feed view stores actor_user_id only; emails live
    // on public.users.
    let actorUserIds: string[] | null = null
    if (filters.actor_email && filters.actor_email.trim()) {
      const { data: userRows } = await admin
        .from("users")
        .select("id")
        .ilike("email", `%${filters.actor_email.trim()}%`)
      actorUserIds = (userRows ?? []).map((r: { id: string }) => r.id)
      // If the email search resolves to zero users, short-circuit.
      if (actorUserIds.length === 0) {
        return { rows: [], total: 0 }
      }
    }

    let q = admin
      .from("admin_audit_feed")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(from, to)

    if (filters.entity_type) q = q.eq("entity_type", filters.entity_type)
    if (actorUserIds) q = q.in("actor_user_id", actorUserIds)
    if (filters.since) q = q.gte("created_at", filters.since)
    if (filters.until) q = q.lte("created_at", filters.until)
    if (filters.search && filters.search.trim()) {
      // OR across action + note. `or` takes a PostgREST-style string.
      const term = `%${filters.search.trim()}%`
      q = q.or(`action.ilike.${term},note.ilike.${term}`)
    }

    const { data, error, count } = await q
    if (error) throw new Error(error.message)

    const rows = (data ?? []) as AuditFeedRow[]
    const actors = await resolveActors(admin, rows.map((r) => r.actor_user_id))

    const enriched: AuditFeedRowWithActor[] = rows.map((r) => {
      const a = r.actor_user_id ? actors.get(r.actor_user_id) : null
      return {
        ...r,
        actor_name: a?.full_name ?? null,
        actor_email: a?.email ?? null,
      }
    })

    return { rows: enriched, total: count ?? enriched.length }
  })
}

// ---------------------------------------------------------------------------
// READ: one row by id + entity_type (for drawer deep-link)
// ---------------------------------------------------------------------------

export async function getAuditRow(
  id: string,
  entityType: string,
): Promise<AdminActionResult<AuditFeedRowWithActor | null>> {
  return withSection("audit", "view", async ({ admin }) => {
    const { data, error } = await admin
      .from("admin_audit_feed")
      .select("*")
      .eq("id", id)
      .eq("entity_type", entityType)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) return null

    const row = data as AuditFeedRow
    const actors = await resolveActors(admin, [row.actor_user_id])
    const a = row.actor_user_id ? actors.get(row.actor_user_id) : null

    return {
      ...row,
      actor_name: a?.full_name ?? null,
      actor_email: a?.email ?? null,
    }
  })
}

// ---------------------------------------------------------------------------
// READ: stats strip
// ---------------------------------------------------------------------------

export async function getAuditStats(): Promise<AdminActionResult<AuditFeedStats>> {
  return withSection("audit", "view", async ({ admin }) => {
    const nowIso = new Date().toISOString()
    const d24 = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const d7 = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    const d30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()

    // Pull a 30-day window once and aggregate in memory. Faster than
    // 4 separate queries on small audit volumes; still cheap on large
    // ones since the underlying tables have created_at DESC indexes.
    const { data, error } = await admin
      .from("admin_audit_feed")
      .select("entity_type, actor_user_id, created_at")
      .gte("created_at", d30)
      .order("created_at", { ascending: false })
      .limit(5000)
    if (error) throw new Error(error.message)

    const rows = (data ?? []) as Array<Pick<AuditFeedRow, "entity_type" | "actor_user_id" | "created_at">>

    let c24 = 0
    let c7 = 0
    const byType: Record<string, number> = {}
    const byActor = new Map<string, number>()
    let mostRecent: string | null = null

    for (const r of rows) {
      if (!mostRecent) mostRecent = r.created_at
      if (r.created_at >= d24) c24++
      if (r.created_at >= d7) c7++
      byType[r.entity_type] = (byType[r.entity_type] ?? 0) + 1
      if (r.actor_user_id) {
        byActor.set(r.actor_user_id, (byActor.get(r.actor_user_id) ?? 0) + 1)
      }
    }

    // Resolve top actor email.
    let topActorEmail: string | null = null
    let topActorCount = 0
    for (const [uid, n] of byActor) {
      if (n > topActorCount) {
        topActorCount = n
        const { data: userRow } = await admin
          .from("users")
          .select("email")
          .eq("id", uid)
          .maybeSingle()
        topActorEmail = (userRow?.email as string | undefined) ?? null
      }
    }

    // Guard against clock skew / future timestamps.
    if (mostRecent && mostRecent > nowIso) mostRecent = nowIso

    return {
      total_24h: c24,
      total_7d: c7,
      total_30d: rows.length,
      by_entity_type: byType,
      top_actor_email: topActorEmail,
      top_actor_count: topActorCount,
      most_recent_at: mostRecent,
    }
  })
}
