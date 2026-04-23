"use server"

/**
 * Phase 7C — Tech-console server actions.
 *
 * Thin, read-mostly surface for the tech tier:
 *
 *   listTechCustomers({ query? })
 *     -> left-column list. Filters to matched preorders only
 *        (hcp_customer_id IS NOT NULL), optional fuzzy name/email/
 *        address search.
 *
 *   getTechCustomerBriefing(preorderId)
 *     -> identity + health snapshot + recent jobs, shaped for the
 *        briefing column. Slimmer than the admin MatchedCustomer
 *        detail on purpose (see lib/tech/customer-types.ts).
 *
 *   pushTechJobNote({ preorderId, hcpJobId, text })
 *     -> enqueues a job.note writeback against HCP's public
 *        `jobs/:id/notes` endpoint and writes an audit row.
 *
 * Permissions:
 *   Reads use withSection("tech","view"); writes use withSection(
 *   "tech","edit"). Platform admins always pass (tier=admin short-
 *   circuits the section matrix in requireSectionAccess).
 *
 * PHI posture:
 *   Health-profile data is EHA-private and never round-trips to HCP.
 *   The UI renders it read-only; pushTechJobNote passes only the
 *   tech's free-form text through enqueueHcpWriteback(), whose PHI
 *   sentinel guard independently blocks any attempt to smuggle a
 *   health key into the HCP payload.
 */

import { withSection } from "@/lib/admin/with-section"
import { writeAdminAudit } from "@/lib/admin/audit"
import { enqueueHcpWriteback } from "@/lib/hcp/writeback"
import type {
  TechCustomerBriefing,
  TechCustomerRow,
  TechJobSummary,
} from "@/lib/tech/customer-types"
import type { AdminActionResult } from "@/lib/admin/with-admin"

// ---------------------------------------------------------------------
// List
// ---------------------------------------------------------------------

/**
 * List matched customers for the tech console's left-column picker.
 *
 * Scope today is "every matched paid customer" — v1 does not scope
 * to a specific tech's assigned jobs. Per-tech assignment is deferred
 * to 7.5 (requires a job_assignments table); for now the console
 * shows all customers and the tech filters client-side by search.
 *
 * Fetching strategy:
 *   1. Fetch paid matched preorders (optionally filtered).
 *   2. Batch-fetch health-profile presence, job counts, and
 *      next-scheduled-start across the result set in a single pass
 *      per dimension — O(1) round trips, not O(N).
 */
export async function listTechCustomers(args?: {
  query?: string | null
  limit?: number | null
}): Promise<AdminActionResult<TechCustomerRow[]>> {
  return withSection("tech", "view", async ({ admin }) => {
    const limit = Math.max(1, Math.min(args?.limit ?? 200, 500))
    const q = (args?.query ?? "").trim()

    // Base preorder query. We only show matched, paid customers —
    // techs should never be briefing against an unpaid lead.
    let pq = admin
      .from("preorders")
      .select(
        `id, full_name, email, phone, address, zip,
         hcp_customer_id, paid_at`,
      )
      .eq("status", "paid")
      .not("hcp_customer_id", "is", null)
      .order("paid_at", { ascending: false, nullsFirst: false })
      .limit(limit)

    if (q.length > 0) {
      // Simple OR across the most useful search fields. Phone is
      // included as a bare `.ilike` because techs commonly search
      // the last 4 digits while on a call.
      //
      // Sanitize: strip wildcard chars (so a literal `%` doesn't
      // become a match-everything), and strip the `,()` characters
      // that PostgREST's `or(...)` grammar uses as separators.
      // Without this a name like "Smith, John" breaks the query.
      const sanitized = q.replace(/[%_,()]/g, " ").trim()
      if (sanitized.length > 0) {
        const like = `%${sanitized}%`
        pq = pq.or(
          `full_name.ilike.${like},email.ilike.${like},address.ilike.${like},phone.ilike.${like}`,
        )
      }
    }

    const preordersRes = await pq
    if (preordersRes.error) throw new Error(preordersRes.error.message)
    const preorders = (preordersRes.data ?? []) as Array<{
      id: string
      full_name: string | null
      email: string | null
      phone: string | null
      address: string | null
      zip: string | null
      hcp_customer_id: string
      paid_at: string | null
    }>

    if (preorders.length === 0) return []

    const preorderIds = preorders.map((p) => p.id)
    const hcpIds = Array.from(
      new Set(preorders.map((p) => p.hcp_customer_id)),
    )

    // Parallel fan-out for the three augmentations the list needs.
    const [healthRes, jobsRes] = await Promise.all([
      admin
        .from("customer_health_profiles")
        .select("preorder_id")
        .in("preorder_id", preorderIds),
      admin
        .from("hcp_jobs")
        .select("hcp_customer_id, work_status, scheduled_start")
        .in("hcp_customer_id", hcpIds),
    ])
    if (healthRes.error) throw new Error(healthRes.error.message)
    if (jobsRes.error) throw new Error(jobsRes.error.message)

    // Build lookups once so the per-row transform is O(1).
    const healthSet = new Set(
      (healthRes.data ?? []).map((r) => r.preorder_id as string),
    )

    // For each hcp_customer_id: active count + earliest upcoming
    // scheduled_start (nulls-last). Tech's list sort key.
    const jobsByCustomer: Record<
      string,
      { active: number; nextStart: string | null }
    > = {}
    for (const row of jobsRes.data ?? []) {
      const hcid = row.hcp_customer_id as string
      const status = ((row.work_status as string | null) ?? "").toLowerCase()
      const start = (row.scheduled_start as string | null) ?? null
      const bucket = jobsByCustomer[hcid] ?? { active: 0, nextStart: null }

      // "active" heuristic: anything that isn't terminal.
      if (status !== "completed" && status !== "canceled") {
        bucket.active += 1
      }
      // Keep the earliest upcoming scheduled_start — i.e., the
      // nearest future date. Past dates are still considered "next"
      // when no future is known; that's a signal to the tech that
      // the schedule is out of date.
      if (start && (!bucket.nextStart || start < bucket.nextStart)) {
        bucket.nextStart = start
      }
      jobsByCustomer[hcid] = bucket
    }

    return preorders.map((p) => {
      const aug = jobsByCustomer[p.hcp_customer_id]
      return {
        preorder_id: p.id,
        hcp_customer_id: p.hcp_customer_id,
        full_name: p.full_name,
        address: p.address,
        zip: p.zip,
        phone: p.phone,
        email: p.email,
        has_health_profile: healthSet.has(p.id),
        active_job_count: aug?.active ?? 0,
        next_scheduled_start: aug?.nextStart ?? null,
      } satisfies TechCustomerRow
    })
  })
}

// ---------------------------------------------------------------------
// Briefing
// ---------------------------------------------------------------------

/**
 * Detailed briefing for a single selected customer. Mirrors the
 * admin `getMatchedCustomerDetail` but is intentionally slimmer:
 *   - No duplicate-email detection (admin-only surface).
 *   - No repair-vs-job heuristic (admin-only surface).
 *   - No document feed (covered by the tech job detail page in 7E).
 */
export async function getTechCustomerBriefing(
  preorderId: string,
): Promise<AdminActionResult<TechCustomerBriefing>> {
  return withSection("tech", "view", async ({ admin }) => {
    const preRes = await admin
      .from("preorders")
      .select(
        `id, full_name, email, phone, address, zip, hcp_customer_id`,
      )
      .eq("id", preorderId)
      .maybeSingle()
    if (preRes.error) throw new Error(preRes.error.message)
    if (!preRes.data) throw new Error("Customer not found")

    const preorder = preRes.data as {
      id: string
      full_name: string | null
      email: string | null
      phone: string | null
      address: string | null
      zip: string | null
      hcp_customer_id: string | null
    }

    const hcpCustomerId = preorder.hcp_customer_id
    if (!hcpCustomerId) {
      throw new Error(
        "This customer is not matched to an HCP record yet. Tech briefings require a matched customer.",
      )
    }

    // Parallel reads. No lazy hydration here on purpose: the tech
    // console is a high-traffic surface, and we don't want an
    // interactive click to fall into a synchronous HCP round-trip.
    // If the mirror is missing, the admin should hydrate from the
    // admin drawer first. The stale banner communicates this.
    const [mirrorRes, healthRes, jobsRes, completedRes] = await Promise.all([
      admin
        .from("hcp_customers")
        .select(
          `mobile_phone, tags, mirror_fetched_at, mirror_stale`,
        )
        .eq("hcp_id", hcpCustomerId)
        .maybeSingle(),

      admin
        .from("customer_health_profiles")
        .select("*")
        .eq("preorder_id", preorderId)
        .maybeSingle(),

      admin
        .from("hcp_jobs")
        .select(
          `hcp_id, work_status, job_type, description,
           scheduled_start, scheduled_end, completed_at,
           total_amount_cents, notes`,
        )
        .eq("hcp_customer_id", hcpCustomerId)
        // Show the most operationally relevant jobs first: anything
        // not yet completed, then completed by most recent.
        .order("completed_at", { ascending: true, nullsFirst: true })
        .order("scheduled_start", { ascending: false, nullsFirst: false })
        .limit(25),

      admin
        .from("hcp_jobs")
        .select("hcp_id", { count: "exact", head: true })
        .eq("hcp_customer_id", hcpCustomerId)
        .eq("work_status", "completed"),
    ])

    if (mirrorRes.error) throw new Error(mirrorRes.error.message)
    if (healthRes.error) throw new Error(healthRes.error.message)
    if (jobsRes.error) throw new Error(jobsRes.error.message)
    if (completedRes.error) throw new Error(completedRes.error.message)

    const mirror = mirrorRes.data as
      | {
          mobile_phone: string | null
          tags: string[] | null
          mirror_fetched_at: string
          mirror_stale: boolean | null
        }
      | null

    const jobs: TechJobSummary[] = (jobsRes.data ?? []).map((j) => ({
      hcp_id: j.hcp_id as string,
      work_status: (j.work_status as string | null) ?? null,
      job_type: (j.job_type as string | null) ?? null,
      description: (j.description as string | null) ?? null,
      scheduled_start: (j.scheduled_start as string | null) ?? null,
      scheduled_end: (j.scheduled_end as string | null) ?? null,
      completed_at: (j.completed_at as string | null) ?? null,
      total_amount_cents: (j.total_amount_cents as number | null) ?? null,
      notes: (j.notes as string | null) ?? null,
    }))

    const health = healthRes.data
      ? {
          template_key:
            (healthRes.data.template_key as string | null) ?? null,
          conditions: Array.isArray(healthRes.data.conditions)
            ? (healthRes.data.conditions as Array<{
                label?: string | null
                severity?: string | null
              }>)
            : [],
          sensitivities:
            (healthRes.data.sensitivities as string[] | null) ?? [],
          preferred_humidity_min:
            (healthRes.data.preferred_humidity_min as number | null) ?? null,
          preferred_humidity_max:
            (healthRes.data.preferred_humidity_max as number | null) ?? null,
          preferred_temp_min:
            (healthRes.data.preferred_temp_min as number | null) ?? null,
          preferred_temp_max:
            (healthRes.data.preferred_temp_max as number | null) ?? null,
          air_quality_threshold:
            (healthRes.data.air_quality_threshold as number | null) ?? null,
          notes: (healthRes.data.notes as string | null) ?? null,
          updated_at: (healthRes.data.updated_at as string | null) ?? null,
        }
      : null

    return {
      preorder_id: preorder.id,
      hcp_customer_id: hcpCustomerId,
      full_name: preorder.full_name,
      email: preorder.email,
      phone: preorder.phone,
      mobile_phone: mirror?.mobile_phone ?? null,
      address: preorder.address,
      zip: preorder.zip,
      hcp_tags: mirror?.tags ?? [],
      mirror_fetched_at:
        mirror?.mirror_fetched_at ?? new Date(0).toISOString(),
      mirror_stale: Boolean(mirror?.mirror_stale),
      health_profile: health,
      jobs,
      completed_job_count: completedRes.count ?? 0,
    } satisfies TechCustomerBriefing
  })
}

// ---------------------------------------------------------------------
// Push note (writeback)
// ---------------------------------------------------------------------

/**
 * Enqueue a note on a specific HCP job. Tech-facing wrapper around
 * the shared writeback queue; the worker processes the row through
 * the Phase 7A dispatcher.
 *
 * Validation is paranoid on purpose: this is the only tech-tier
 * write path in the console today, and any shape error here would
 * leave a row in the queue that eventually gets fail-retried.
 */
export async function pushTechJobNote(args: {
  preorderId: string
  hcpJobId: string
  text: string
}): Promise<AdminActionResult<{ queuedId: string }>> {
  return withSection("tech", "edit", async ({ admin, userId }) => {
    const trimmed = args.text.trim()
    if (trimmed.length === 0) throw new Error("Note cannot be empty")
    if (trimmed.length > 4000) {
      throw new Error("Note is too long (max 4000 characters)")
    }
    if (!args.hcpJobId || args.hcpJobId.trim() === "") {
      throw new Error("hcpJobId is required")
    }

    const res = await admin
      .from("preorders")
      .select("hcp_customer_id")
      .eq("id", args.preorderId)
      .maybeSingle()
    if (res.error) throw new Error(res.error.message)
    const hcpId = (res.data?.hcp_customer_id as string | null) ?? null
    if (!hcpId) throw new Error("Preorder has no HCP customer id")

    // Confirm the hcpJobId actually belongs to this customer. Guards
    // against a stale client passing a job id from a previously
    // selected customer.
    const jobRes = await admin
      .from("hcp_jobs")
      .select("hcp_id")
      .eq("hcp_id", args.hcpJobId)
      .eq("hcp_customer_id", hcpId)
      .maybeSingle()
    if (jobRes.error) throw new Error(jobRes.error.message)
    if (!jobRes.data) {
      throw new Error(
        "Job does not belong to the selected customer. Reload the console.",
      )
    }

    const qres = await enqueueHcpWriteback({
      kind: "job.note",
      hcp_customer_id: hcpId,
      hcp_job_id: args.hcpJobId,
      note: trimmed,
      enqueuedByUserId: userId,
    })
    if (!qres.ok) throw new Error(qres.error)

    await writeAdminAudit(admin, {
      actorUserId: userId,
      entityType: "customer_note",
      entityId: args.preorderId,
      // Distinct from the admin's enqueue_job_note verb so the audit
      // feed can distinguish tech-originated field notes from admin-
      // originated back-office notes.
      action: "tech_enqueue_job_note",
      changes: {
        queue_id: qres.id,
        hcp_customer_id: hcpId,
        hcp_job_id: args.hcpJobId,
        // Length only — PHI-safe. Full text lives in the queue row,
        // gated behind the admin writeback viewer.
        note_length: trimmed.length,
      },
    })

    return { queuedId: qres.id }
  })
}
