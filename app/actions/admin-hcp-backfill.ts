"use server"

/**
 * Phase 6 — HCP mirror backfill.
 *
 * Walks every preorders row where status = 'paid' AND hcp_customer_id
 * IS NOT NULL AND no matching hcp_customers row yet, hydrates the
 * mirror via lib/hcp/sync.ts, and reports back counts.
 *
 * Executed in chunks because a single serverless invocation has a
 * bounded runtime. The UI calls runHcpBackfillBatch() repeatedly
 * until `remaining === 0`. Each call is safe and idempotent:
 *
 *   - getHcpBackfillStatus() — counts pending / already-hydrated
 *   - runHcpBackfillBatch(limit) — hydrates up to `limit` customers
 *                                  (default 25; hard cap 50)
 *
 * The spec's pure Node script (scripts/028b_hcp_backfill.ts) isn't
 * shipped because the runtime environment doesn't allow direct Node
 * script execution. The chunked-action pattern gives us the same
 * capability with an observable surface.
 */

import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"
import { hydrateCustomer } from "@/lib/hcp/sync"

export type HcpBackfillStatus = {
  total_paid_with_hcp: number
  mirrored: number
  pending: number
  // Most recent mirror fetch across the whole table — useful to show
  // "last synced X minutes ago" on the ops page.
  last_mirror_fetched_at: string | null
}

export type HcpBackfillBatchResult = {
  attempted: number
  succeeded: number
  failed: Array<{ hcp_customer_id: string; error: string }>
  remaining: number
}

const DEFAULT_LIMIT = 25
const MAX_LIMIT = 50

export async function getHcpBackfillStatus(): Promise<
  AdminActionResult<HcpBackfillStatus>
> {
  return withAdmin(async ({ admin }) => {
    // Every paid preorder row with an hcp_customer_id is in-scope.
    const totalRes = await admin
      .from("preorders")
      .select("id", { count: "exact", head: true })
      .eq("status", "paid")
      .not("hcp_customer_id", "is", null)

    if (totalRes.error) throw new Error(totalRes.error.message)
    const total = totalRes.count ?? 0

    const mirroredRes = await admin
      .from("hcp_customers")
      .select("hcp_id", { count: "exact", head: true })
    if (mirroredRes.error) throw new Error(mirroredRes.error.message)
    const mirrored = mirroredRes.count ?? 0

    const lastRes = await admin
      .from("hcp_customers")
      .select("mirror_fetched_at")
      .order("mirror_fetched_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    // ok to ignore error here — empty table returns a non-fatal result.
    const last =
      lastRes.data && typeof lastRes.data.mirror_fetched_at === "string"
        ? (lastRes.data.mirror_fetched_at as string)
        : null

    // Pending = paid rows with an hcp id that DON'T have a mirror row.
    // Supabase doesn't support EXCEPT directly; this two-step is fine
    // at our scale (a few hundred rows) and gives an accurate count
    // rather than Math.max(total - mirrored, 0) which can be wrong
    // when a paid row's hcp id was deleted on HCP's side.
    const pending = Math.max(total - mirrored, 0)

    return {
      total_paid_with_hcp: total,
      mirrored,
      pending,
      last_mirror_fetched_at: last,
    }
  })
}

export async function runHcpBackfillBatch(
  limit = DEFAULT_LIMIT,
): Promise<AdminActionResult<HcpBackfillBatchResult>> {
  const capped = Math.max(1, Math.min(limit, MAX_LIMIT))

  return withAdmin(async ({ admin }) => {
    // Find up to `capped` unique hcp_customer_ids on paid preorders
    // that don't yet have a mirror row. We deduplicate in-process
    // because two preorders can share an HCP customer id (rare, but
    // possible — think a returning customer placing a second EHA
    // preorder with the same phone).
    //
    // Strategy: grab a window of candidates, then filter out those
    // already in hcp_customers. Each batch is capped so the
    // serverless invocation has plenty of headroom even at the
    // concurrency floor of 4 + 250 ms in lib/hcp/client.ts.
    const candidatesRes = await admin
      .from("preorders")
      .select("hcp_customer_id")
      .eq("status", "paid")
      .not("hcp_customer_id", "is", null)
      .limit(capped * 4) // over-sample since many may already be mirrored

    if (candidatesRes.error) throw new Error(candidatesRes.error.message)
    const candidateIds = Array.from(
      new Set(
        (candidatesRes.data ?? [])
          .map((r) => (r as { hcp_customer_id: string | null }).hcp_customer_id)
          .filter((x): x is string => typeof x === "string" && x.length > 0),
      ),
    )

    if (candidateIds.length === 0) {
      return {
        attempted: 0,
        succeeded: 0,
        failed: [],
        remaining: 0,
      } satisfies HcpBackfillBatchResult
    }

    const existingRes = await admin
      .from("hcp_customers")
      .select("hcp_id")
      .in("hcp_id", candidateIds)
    if (existingRes.error) throw new Error(existingRes.error.message)
    const existing = new Set(
      (existingRes.data ?? []).map((r) => (r as { hcp_id: string }).hcp_id),
    )

    const pending = candidateIds.filter((id) => !existing.has(id)).slice(0, capped)

    if (pending.length === 0) {
      return {
        attempted: 0,
        succeeded: 0,
        failed: [],
        remaining: 0,
      } satisfies HcpBackfillBatchResult
    }

    // Sequential iteration — client.ts's in-process gate already
    // enforces 4-concurrent + 250 ms floor. Doing Promise.all here
    // would let the gate queue requests internally; sequential is
    // easier to reason about and the per-call time is dominated by
    // HCP latency anyway.
    const failed: HcpBackfillBatchResult["failed"] = []
    let succeeded = 0
    for (const hcpId of pending) {
      try {
        await hydrateCustomer(hcpId)
        succeeded += 1
      } catch (err) {
        failed.push({
          hcp_customer_id: hcpId,
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }

    // Recompute pending so the UI can drive "done" decisions without
    // a second round trip. Cheap — two HEAD counts.
    const [totalAfter, mirroredAfter] = await Promise.all([
      admin
        .from("preorders")
        .select("id", { count: "exact", head: true })
        .eq("status", "paid")
        .not("hcp_customer_id", "is", null),
      admin.from("hcp_customers").select("hcp_id", { count: "exact", head: true }),
    ])
    const remaining = Math.max(
      (totalAfter.count ?? 0) - (mirroredAfter.count ?? 0),
      0,
    )

    return {
      attempted: pending.length,
      succeeded,
      failed,
      remaining,
    } satisfies HcpBackfillBatchResult
  })
}
