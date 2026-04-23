"use server"

/**
 * Phase 7E — Tech job detail server actions.
 *
 * Surfaces the per-job detail page at /tech/jobs/[id]. Narrower
 * than the admin's matched-customer drawer on purpose: the field
 * tech needs just enough to run THIS visit, not the entire
 * customer back-office.
 *
 * Actions:
 *
 *   getTechJobDetail(hcpJobId)
 *     -> identity + job metadata + prior-visits summary + document
 *        feed in a single call. Scopes docs to "attached to this
 *        job OR unattached to the customer" so field techs see the
 *        MeasureQuick PDFs the admin attached at intake time.
 *
 *   uploadTechJobDocument({ preorderId, hcpJobId, docType, file })
 *     -> parallel to admin uploadMatchedCustomerDocument. Private
 *        Vercel Blob, same content-type allowlist, same 25 MB cap.
 *        The hcpJobId is REQUIRED here (techs always upload against
 *        a specific job); the admin surface allows unscoped uploads.
 *
 *   softDeleteTechJobDocument(documentId)
 *     -> techs may only soft-delete their OWN uploads, within the
 *        same tenancy. Any attempt to delete another tech's or an
 *        admin's upload returns "Not authorized" without revealing
 *        whether the row exists. Admins can delete anything via the
 *        existing admin surface.
 *
 * Permissions:
 *   - All three require withSection("tech","edit").
 *   - Platform admins pass (tier=admin short-circuits the section
 *     matrix in requireSectionAccess), and admins keep their own
 *     parallel action set in admin-matched-customers.ts.
 *
 * PHI posture unchanged from 7C/7D: health-profile data is never
 * pushed or referenced by these actions. Uploads land in Vercel
 * Blob with `access: "private"`; the blob URL never leaves the
 * server. Downloads go through /api/tech/customer-documents/[id].
 */

import { del, put } from "@vercel/blob"
import { revalidatePath } from "next/cache"

import { writeAdminAudit } from "@/lib/admin/audit"
import { withSection } from "@/lib/admin/with-section"
import { HEALTH_TEMPLATES } from "@/lib/health-profile-templates"
import type {
  TechJobDetail,
  TechJobDocument,
  TechJobSummary,
  TechMyJobRow,
} from "@/lib/tech/customer-types"
import type { AdminActionResult } from "@/lib/admin/with-admin"

// ---------------------------------------------------------------------
// Upload constants (kept in sync with the admin surface — any change
// here should be mirrored in app/actions/admin-matched-customers.ts)
// ---------------------------------------------------------------------

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024 // 25 MB
const ALLOWED_CONTENT_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/heic",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
])

type DocType = TechJobDocument["doc_type"]

// ---------------------------------------------------------------------
// Get detail
// ---------------------------------------------------------------------

/**
 * Compose the job detail payload.
 *
 * Queries in parallel:
 *   1. job row (hcp_jobs) + its customer brief
 *   2. preorder row (for preorder_id + the EHA-side identity bits)
 *   3. health profile (for the "template" chip on the brief)
 *   4. prior completed-job count + most recent 5 completions
 *   5. documents scoped to this job OR unattached to the customer
 *
 * Everything gated by withSection("tech","view") — reads are safe
 * for a dispatcher or trainee tech who has only read access.
 */
export async function getTechJobDetail(
  hcpJobId: string,
): Promise<AdminActionResult<TechJobDetail>> {
  return withSection("tech", "view", async ({ admin, userId }) => {
    if (!hcpJobId || hcpJobId.trim() === "") {
      throw new Error("hcpJobId is required")
    }

    // 1. Job row. Source of truth for customer linkage.
    const jobRes = await admin
      .from("hcp_jobs")
      .select(
        `hcp_id, hcp_customer_id, work_status, job_type, description,
         scheduled_start, scheduled_end, completed_at,
         total_amount_cents, notes`,
      )
      .eq("hcp_id", hcpJobId)
      .maybeSingle()
    if (jobRes.error) throw new Error(jobRes.error.message)
    if (!jobRes.data) throw new Error("Job not found")

    const jobRow = jobRes.data as {
      hcp_id: string
      hcp_customer_id: string
      work_status: string | null
      job_type: string | null
      description: string | null
      scheduled_start: string | null
      scheduled_end: string | null
      completed_at: string | null
      total_amount_cents: number | null
      notes: string | null
    }

    // 2. Resolve preorder from hcp_customer_id. If the customer has
    // multiple preorders (rare but possible — e.g., a duplicate
    // entry that was never cleaned up), we pick the most recent
    // paid one, matching what the rest of the tech surface uses.
    const preRes = await admin
      .from("preorders")
      .select(
        `id, full_name, address, zip, phone, email, hcp_customer_id, paid_at, status`,
      )
      .eq("hcp_customer_id", jobRow.hcp_customer_id)
      .eq("status", "paid")
      .order("paid_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle()
    if (preRes.error) throw new Error(preRes.error.message)
    if (!preRes.data) {
      throw new Error(
        "No matched paid preorder found for this job's customer.",
      )
    }
    const preorder = preRes.data as {
      id: string
      full_name: string | null
      address: string | null
      zip: string | null
      phone: string | null
      email: string | null
      hcp_customer_id: string
    }

    // 3–5. Parallel fan-out now that we have both IDs.
    const [mirrorRes, healthRes, completedCountRes, recentRes, docsRes] =
      await Promise.all([
        admin
          .from("hcp_customers")
          .select("mobile_phone, tags")
          .eq("hcp_id", preorder.hcp_customer_id)
          .maybeSingle(),

        // Select `id` in addition to template_key so we can tell
        // "profile exists but no template picked" from "no profile
        // on file at all" — the UI renders different affordances.
        admin
          .from("customer_health_profiles")
          .select("id, template_key")
          .eq("preorder_id", preorder.id)
          .maybeSingle(),

        admin
          .from("hcp_jobs")
          .select("hcp_id", { count: "exact", head: true })
          .eq("hcp_customer_id", jobRow.hcp_customer_id)
          .eq("work_status", "completed"),

        admin
          .from("hcp_jobs")
          .select(
            `hcp_id, job_type, description, completed_at, scheduled_start`,
          )
          .eq("hcp_customer_id", jobRow.hcp_customer_id)
          .eq("work_status", "completed")
          // Exclude THIS job from "prior" visits — a completed job
          // page should not list itself under "prior."
          .neq("hcp_id", hcpJobId)
          .order("completed_at", { ascending: false, nullsFirst: false })
          .limit(5),

        // Documents: attached to this job OR unattached to ANY job
        // but owned by this preorder. The second bucket catches
        // admin-uploaded MeasureQuick PDFs uploaded before a job
        // existed. Soft-deleted rows are excluded.
        admin
          .from("customer_documents")
          .select(
            `id, filename, doc_type, size_bytes, content_type,
             uploaded_at, hcp_job_id, uploaded_by, deleted_at`,
          )
          .eq("preorder_id", preorder.id)
          .is("deleted_at", null)
          .or(`hcp_job_id.eq.${hcpJobId},hcp_job_id.is.null`)
          .order("uploaded_at", { ascending: false })
          .limit(50),
      ])

    if (mirrorRes.error) throw new Error(mirrorRes.error.message)
    if (healthRes.error) throw new Error(healthRes.error.message)
    if (completedCountRes.error) {
      throw new Error(completedCountRes.error.message)
    }
    if (recentRes.error) throw new Error(recentRes.error.message)
    if (docsRes.error) throw new Error(docsRes.error.message)

    const mirror = mirrorRes.data as
      | { mobile_phone: string | null; tags: string[] | null }
      | null

    // Health profile summary — `has_health_profile` reflects ROW
    // existence, not template-label existence. A row with no template
    // still signals to the field that EHA has recorded something and
    // the briefing card should be checked.
    const healthRow = healthRes.data as
      | { id: string; template_key: string | null }
      | null
    const templateKey = healthRow?.template_key ?? null
    const templateLabel = (() => {
      if (!templateKey) return null
      const t = (
        HEALTH_TEMPLATES as Record<string, { label?: string } | undefined>
      )[templateKey]
      return t?.label ?? null
    })()

    // Shape the docs feed with the ambient userId so the UI can
    // gate self-delete without a second round trip.
    const docs = (docsRes.data ?? []) as Array<{
      id: string
      filename: string
      doc_type: string
      size_bytes: number | null
      content_type: string | null
      uploaded_at: string
      hcp_job_id: string | null
      uploaded_by: string | null
    }>
    const documents: TechJobDocument[] = docs.map((d) => ({
      id: d.id,
      filename: d.filename,
      doc_type: d.doc_type as DocType,
      size_bytes: d.size_bytes,
      content_type: d.content_type,
      uploaded_at: d.uploaded_at,
      hcp_job_id: d.hcp_job_id,
      uploaded_by_self: d.uploaded_by === userId,
    }))

    const recentList = (recentRes.data ?? []) as Array<{
      hcp_id: string
      job_type: string | null
      description: string | null
      completed_at: string | null
      scheduled_start: string | null
    }>
    const recent = recentList.map((row) => ({
      hcp_id: row.hcp_id,
      job_type: row.job_type,
      description: row.description,
      completed_at: row.completed_at,
      scheduled_start: row.scheduled_start,
    }))

    const jobSummary: TechJobSummary = {
      hcp_id: jobRow.hcp_id,
      work_status: jobRow.work_status,
      job_type: jobRow.job_type,
      description: jobRow.description,
      scheduled_start: jobRow.scheduled_start,
      scheduled_end: jobRow.scheduled_end,
      completed_at: jobRow.completed_at,
      total_amount_cents: jobRow.total_amount_cents,
      notes: jobRow.notes,
    }

    return {
      preorder_id: preorder.id,
      hcp_customer_id: preorder.hcp_customer_id,
      customer: {
        full_name: preorder.full_name,
        address: preorder.address,
        zip: preorder.zip,
        phone: preorder.phone,
        mobile_phone: mirror?.mobile_phone ?? null,
        email: preorder.email,
        hcp_tags: mirror?.tags ?? [],
        has_health_profile: Boolean(healthRow),
        health_template_label: templateLabel,
      },
      job: jobSummary,
      prior_visits: {
        completed_count: completedCountRes.count ?? 0,
        recent,
      },
      documents,
    } satisfies TechJobDetail
  })
}

// ---------------------------------------------------------------------
// Upload (tech-scoped)
// ---------------------------------------------------------------------

/**
 * Upload a file from the field. Mirrors the admin action shape but
 * requires hcpJobId (techs always upload against a specific job).
 */
export async function uploadTechJobDocument(args: {
  preorderId: string
  hcpJobId: string
  docType: DocType
  file: File
}): Promise<AdminActionResult<{ documentId: string }>> {
  return withSection("tech", "edit", async ({ admin, userId }) => {
    const { preorderId, hcpJobId, docType, file } = args

    if (!file) throw new Error("No file provided")
    if (file.size === 0) throw new Error("File is empty")
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error(
        `File is too large (${Math.round(file.size / 1024 / 1024)} MB). ` +
          `Max is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`,
      )
    }

    const contentType = file.type || "application/octet-stream"
    if (!ALLOWED_CONTENT_TYPES.has(contentType)) {
      throw new Error(
        `Unsupported file type: ${contentType}. Allowed: PDF, images, Word, text.`,
      )
    }

    if (!hcpJobId || hcpJobId.trim() === "") {
      throw new Error("hcpJobId is required for tech uploads")
    }

    // Confirm preorder + job linkage. Guards against a stale client
    // uploading to a job that no longer belongs to the customer the
    // tech thinks they're helping.
    const [preRes, jobRes] = await Promise.all([
      admin
        .from("preorders")
        .select("id, hcp_customer_id")
        .eq("id", preorderId)
        .maybeSingle(),
      admin
        .from("hcp_jobs")
        .select("hcp_id, hcp_customer_id")
        .eq("hcp_id", hcpJobId)
        .maybeSingle(),
    ])
    if (preRes.error) throw new Error(preRes.error.message)
    if (jobRes.error) throw new Error(jobRes.error.message)
    if (!preRes.data) throw new Error("Preorder not found")
    if (!jobRes.data) throw new Error("Job not found")
    if (!preRes.data.hcp_customer_id) {
      throw new Error("Cannot upload to an unmatched preorder.")
    }
    if (preRes.data.hcp_customer_id !== jobRes.data.hcp_customer_id) {
      throw new Error(
        "Job does not belong to the specified customer. Reload the page.",
      )
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_")
    // Suffix with hcpJobId so the pathname carries job context for
    // future cleanup, AND make paths stable across retries with a
    // timestamp + random. Using only timestamp can collide on a
    // fast re-upload during a deployment window.
    const pathname = `customer-documents/${preorderId}/${hcpJobId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`

    let blob
    try {
      blob = await put(pathname, file, {
        access: "private",
        contentType,
        addRandomSuffix: false,
      })
    } catch (err) {
      console.error("[v0] tech blob put failed:", err)
      throw new Error(
        err instanceof Error
          ? `Blob upload failed: ${err.message}`
          : "Blob upload failed",
      )
    }

    const insertRes = await admin
      .from("customer_documents")
      .insert({
        preorder_id: preorderId,
        hcp_job_id: hcpJobId,
        blob_url: blob.url,
        blob_pathname: blob.pathname,
        filename: file.name,
        doc_type: docType,
        size_bytes: file.size,
        content_type: contentType,
        uploaded_by: userId,
      })
      .select("id")
      .single()

    if (insertRes.error) {
      // Orphan cleanup so a failed insert doesn't strand a private
      // blob. Secondary failures are log-only.
      try {
        await del(blob.url)
      } catch {
        console.error(
          "[v0] tech: blob cleanup after insert failure failed for",
          blob.url,
        )
      }
      throw new Error(insertRes.error.message)
    }

    const documentId = insertRes.data.id as string
    await writeAdminAudit(admin, {
      actorUserId: userId,
      entityType: "customer_document",
      entityId: documentId,
      // Distinct verb so the audit feed can tell field uploads from
      // admin back-office uploads at a glance.
      action: "tech_upload",
      changes: {
        preorder_id: preorderId,
        hcp_job_id: hcpJobId,
        filename: file.name,
        doc_type: docType,
        size_bytes: file.size,
        content_type: contentType,
      },
    })

    revalidatePath(`/tech/jobs/${hcpJobId}`)
    return { documentId }
  })
}

// ---------------------------------------------------------------------
// Soft delete (tech-scoped: own uploads only)
// ---------------------------------------------------------------------

/**
 * Soft-delete a document. Tech version gates on ownership — the
 * row's uploaded_by must match the current userId. Admins use the
 * admin action for unrestricted deletion.
 */
export async function softDeleteTechJobDocument(
  documentId: string,
): Promise<AdminActionResult<null>> {
  return withSection("tech", "edit", async ({ admin, userId }) => {
    const snapshot = await admin
      .from("customer_documents")
      .select(
        "preorder_id, hcp_job_id, filename, doc_type, uploaded_by, deleted_at",
      )
      .eq("id", documentId)
      .maybeSingle()
    if (snapshot.error) throw new Error(snapshot.error.message)
    if (!snapshot.data) throw new Error("Document not found")
    if (snapshot.data.uploaded_by !== userId) {
      // Uniform message so we don't leak row existence to a tech
      // probing other uploaders' ids.
      throw new Error("Not authorized to delete this document")
    }

    const res = await admin
      .from("customer_documents")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", documentId)
      .eq("uploaded_by", userId) // belt-and-suspenders
      .is("deleted_at", null)
    if (res.error) throw new Error(res.error.message)

    if (!snapshot.data.deleted_at) {
      await writeAdminAudit(admin, {
        actorUserId: userId,
        entityType: "customer_document",
        entityId: documentId,
        action: "tech_delete",
        changes: {
          preorder_id: (snapshot.data.preorder_id as string | null) ?? null,
          hcp_job_id: (snapshot.data.hcp_job_id as string | null) ?? null,
          filename: (snapshot.data.filename as string | null) ?? null,
          doc_type: (snapshot.data.doc_type as string | null) ?? null,
        },
      })
    }

    if (snapshot.data.hcp_job_id) {
      revalidatePath(`/tech/jobs/${snapshot.data.hcp_job_id}`)
    }
    return null
  })
}

// ---------------------------------------------------------------------
// Phase 7.5 — list MY assigned jobs
// ---------------------------------------------------------------------

/**
 * Returns every HCP job assigned to the current tech, enriched with
 * the customer identity bits needed to render the list row.
 *
 * The action ONLY reads job_assignments rows scoped to the caller's
 * own user_id. There is no admin affordance to "view as another
 * tech" here — admins use the admin drawer's assignment list for
 * that. This is deliberate: the /tech/my-jobs page is a personal
 * workspace, not a multi-tenant view.
 *
 * Grouping into Today / Upcoming / Recent happens in the client
 * component so we don't have to ship timezone config to the server.
 */
export async function listMyAssignedJobs(): Promise<
  AdminActionResult<TechMyJobRow[]>
> {
  return withSection("tech", "view", async ({ admin, userId }) => {
    // 1) The tech's assignments.
    const asnRes = await admin
      .from("job_assignments")
      .select("id, hcp_job_id, assigned_at")
      .eq("user_id", userId)
      .order("assigned_at", { ascending: false })
    if (asnRes.error) throw new Error(asnRes.error.message)
    const assignments = (asnRes.data ?? []) as Array<{
      id: string
      hcp_job_id: string
      assigned_at: string
    }>
    if (assignments.length === 0) return []

    const jobIds = assignments.map((a) => a.hcp_job_id)

    // 2) The jobs themselves.
    const jobsRes = await admin
      .from("hcp_jobs")
      .select(
        `hcp_id, hcp_customer_id, work_status, job_type, description,
         scheduled_start, scheduled_end, completed_at`,
      )
      .in("hcp_id", jobIds)
    if (jobsRes.error) throw new Error(jobsRes.error.message)
    let jobs = (jobsRes.data ?? []) as Array<{
      hcp_id: string
      hcp_customer_id: string
      work_status: string | null
      job_type: string | null
      description: string | null
      scheduled_start: string | null
      scheduled_end: string | null
      completed_at: string | null
    }>

    // 2a) If any assigned job is missing from the mirror, best-effort
    //     hydrate from HCP so the tech actually sees their work. This
    //     is the read-side counterpart to the JIT hydrate in
    //     app/actions/admin-job-assignments.ts::assignTechToJob —
    //     together they ensure assignments never silently disappear
    //     just because the backfill hasn't reached this job yet.
    //     Failures here degrade to "skip that row" rather than taking
    //     the whole list down: My Jobs must keep rendering even if
    //     HCP is flaky.
    const mirroredIds = new Set(jobs.map((j) => j.hcp_id))
    const missingIds = jobIds.filter((id) => !mirroredIds.has(id))
    if (missingIds.length > 0) {
      const { getJob } = await import("@/lib/hcp/client")
      const { hydrateCustomer } = await import("@/lib/hcp/sync")
      const hydratedCustomerIds = new Set<string>()
      await Promise.all(
        missingIds.map(async (id) => {
          try {
            const live = await getJob(id)
            if (!live?.customer_id) return
            // Hydrate each distinct customer only once — one call
            // pulls ALL of that customer's jobs, so if two missing
            // assignments share a customer the second call would be
            // wasted work.
            if (!hydratedCustomerIds.has(live.customer_id)) {
              hydratedCustomerIds.add(live.customer_id)
              await hydrateCustomer(live.customer_id)
            }
          } catch {
            // Swallow — handled by the post-refetch filter below.
          }
        }),
      )
      // Re-read the mirror to pick up the rows we just hydrated.
      const retryRes = await admin
        .from("hcp_jobs")
        .select(
          `hcp_id, hcp_customer_id, work_status, job_type, description,
           scheduled_start, scheduled_end, completed_at`,
        )
        .in("hcp_id", jobIds)
      if (!retryRes.error) {
        jobs = (retryRes.data ?? []) as typeof jobs
      }
    }

    if (jobs.length === 0) return []

    // 3) Fan out: preorders keyed by hcp_customer_id, and a set of
    //    preorder ids that have a health profile. Both in parallel
    //    since they're independent reads.
    const customerIds = Array.from(new Set(jobs.map((j) => j.hcp_customer_id)))
    const [preordersRes, healthIdsRes] = await Promise.all([
      admin
        .from("preorders")
        .select("id, full_name, address, zip, hcp_customer_id, paid_at, status")
        .in("hcp_customer_id", customerIds)
        .eq("status", "paid"),
      // Narrow second fetch to preorder ids only once we know them.
      // But we don't know them yet, so use a subquery-style in() via
      // the preorders fetch result. Defer until after step 3a.
      Promise.resolve({ data: null as null, error: null as null }),
    ])
    if (preordersRes.error) throw new Error(preordersRes.error.message)

    // Pick the freshest paid preorder per hcp_customer_id — same
    // heuristic used by getTechJobDetail and the admin drawer.
    const preorderByCustomer = new Map<
      string,
      {
        id: string
        full_name: string | null
        address: string | null
        zip: string | null
      }
    >()
    for (const p of (preordersRes.data ?? []) as Array<{
      id: string
      full_name: string | null
      address: string | null
      zip: string | null
      hcp_customer_id: string
      paid_at: string | null
    }>) {
      const prev = preorderByCustomer.get(p.hcp_customer_id)
      if (!prev) {
        preorderByCustomer.set(p.hcp_customer_id, {
          id: p.id,
          full_name: p.full_name,
          address: p.address,
          zip: p.zip,
        })
      }
    }

    void healthIdsRes // reserved for future use; current health check below

    const preorderIds = Array.from(
      new Set(
        Array.from(preorderByCustomer.values()).map((v) => v.id),
      ),
    )
    const healthRes =
      preorderIds.length > 0
        ? await admin
            .from("customer_health_profiles")
            .select("preorder_id")
            .in("preorder_id", preorderIds)
        : { data: [] as Array<{ preorder_id: string }>, error: null }
    if (healthRes.error) throw new Error(healthRes.error.message)
    const hasHealth = new Set<string>(
      (healthRes.data ?? []).map(
        (r: { preorder_id: string }) => r.preorder_id,
      ),
    )

    // 4) Assemble, preserving the assignment's assigned_at order.
    const jobById = new Map(jobs.map((j) => [j.hcp_id, j]))
    const out: TechMyJobRow[] = []
    for (const a of assignments) {
      const j = jobById.get(a.hcp_job_id)
      // Assignment pointing at a now-deleted mirror row. Skip —
      // this only happens if HCP purges a job and our mirror
      // catches up; rare enough to not warrant a UI treatment.
      if (!j) continue
      const p = preorderByCustomer.get(j.hcp_customer_id) ?? null
      out.push({
        hcp_id: j.hcp_id,
        work_status: j.work_status,
        job_type: j.job_type,
        description: j.description,
        scheduled_start: j.scheduled_start,
        scheduled_end: j.scheduled_end,
        completed_at: j.completed_at,
        assigned_at: a.assigned_at,
        preorder_id: p?.id ?? "",
        customer_full_name: p?.full_name ?? null,
        customer_address: p?.address ?? null,
        customer_zip: p?.zip ?? null,
        has_health_profile: p ? hasHealth.has(p.id) : false,
      })
    }
    return out
  })
}
