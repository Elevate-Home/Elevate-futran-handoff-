"use server"

/**
 * Phase 6 — Matched Customer Drawer backend.
 *
 * "Matched" means the preorder row already carries an hcp_customer_id
 * (written by the Stripe → Zapier flow when the $49 preorder cleared
 * payment). This file is the sole server surface backing the drawer
 * the CSR opens from the Customer Lookup page:
 *
 *   - getMatchedCustomerDetail(preorderId)
 *   - refreshMatchedCustomer(preorderId)      // flips mirror to fresh
 *   - pushMatchedCustomerNote(...)            // enqueues HCP write-back
 *   - uploadMatchedCustomerDocument(...)      // private Blob + DB row
 *   - softDeleteMatchedCustomerDocument(id)
 *
 * Intentionally NOT in this file: any direct POST to HCP. Write-backs
 * enqueue into public.hcp_writeback_queue; the live worker drains the
 * queue on a cron tick or on-demand via the admin "Run now" button at
 * /admin/controls/hcp-sync. See lib/hcp/writeback.ts.
 */

import { revalidatePath } from "next/cache"
import { put, del } from "@vercel/blob"

import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"
import { writeAdminAudit } from "@/lib/admin/audit"
import { hydrateCustomer, hydrateCustomerByEmail } from "@/lib/hcp/sync"
import { enqueueHcpWriteback } from "@/lib/hcp/writeback"
import type {
  MatchedCustomerDetail,
  MatchedCustomerDocument,
  MatchedCustomerDuplicateProfile,
  MatchedCustomerHealthProfile,
  MatchedCustomerJob,
} from "@/lib/admin/matched-customer-types"

/**
 * Core detail fetch. Reads preorders + hcp_customers + hcp_jobs +
 * customer_health_profiles + customer_documents in parallel, plus a
 * duplicate-email lookup. Single round trip to each table; no N+1.
 *
 * If the mirror row is missing (preorder row carries an hcp_customer_id
 * but we've never hydrated it), this hydrates on demand — the
 * "lazy" half of Recommendation 2's hybrid backfill strategy.
 */
export async function getMatchedCustomerDetail(
  preorderId: string,
): Promise<AdminActionResult<MatchedCustomerDetail>> {
  return withAdmin(async ({ admin }) => {
    // Step 1: preorder row. This is the authoritative source for
    // match identity — every other fetch keys off the hcp_customer_id
    // stored here.
    const preorderRes = await admin
      .from("preorders")
      .select(
        `id, status, paid_at, full_name, email, phone,
         address, city, state, zip, hcp_customer_id`,
      )
      .eq("id", preorderId)
      .maybeSingle()

    if (preorderRes.error) throw new Error(preorderRes.error.message)
    if (!preorderRes.data) throw new Error("Preorder not found")

    const preorder = preorderRes.data
    const hcpCustomerId = (preorder.hcp_customer_id as string | null) ?? null

    if (!hcpCustomerId) {
      throw new Error(
        "This preorder is not yet matched to an HCP customer. The Zap " +
          "writes the HCP id only after payment clears.",
      )
    }

    // Step 2: mirror row. If it's absent, hydrate on demand (lazy
    // backfill — spec: hybrid strategy in the Phase 6 plan).
    let mirrorRes = await admin
      .from("hcp_customers")
      .select("*")
      .eq("hcp_id", hcpCustomerId)
      .maybeSingle()
    if (mirrorRes.error) throw new Error(mirrorRes.error.message)

    if (!mirrorRes.data) {
      console.log(
        "[v0] matched-customer: mirror miss, hydrating on demand",
        hcpCustomerId,
      )
      await hydrateCustomer(hcpCustomerId)
      mirrorRes = await admin
        .from("hcp_customers")
        .select("*")
        .eq("hcp_id", hcpCustomerId)
        .maybeSingle()
      if (mirrorRes.error) throw new Error(mirrorRes.error.message)
      if (!mirrorRes.data) {
        throw new Error(
          "HCP customer hydration failed — the id on the preorder row " +
            "did not resolve to an HCP profile.",
        )
      }
    }
    const mirror = mirrorRes.data

    // Step 3 — 6: parallel. Jobs, documents, health profile, duplicate
    // profiles. Duplicate lookup is the mirror's email, not the
    // preorder's — we want "other HCP profiles sharing this HCP
    // customer's email" specifically.
    const [jobsRes, docsRes, healthRes, duplicatesRes] = await Promise.all([
      admin
        .from("hcp_jobs")
        .select(
          `hcp_id, work_status, job_type, description,
           scheduled_start, scheduled_end, completed_at,
           total_amount_cents, notes, line_items, mirror_fetched_at`,
        )
        .eq("hcp_customer_id", hcpCustomerId)
        .order("scheduled_start", { ascending: false, nullsFirst: false })
        .limit(100),

      // NOTE: `customer_documents.uploaded_by` FKs to `auth.users(id)`,
      // not `public.users(id)`. PostgREST can't embed across the auth
      // schema, so asking for `users!customer_documents_uploaded_by_fkey`
      // throws a schema-cache error and takes the whole matched-
      // customer drawer down with it. We fetch uploader identities
      // separately below with a plain `public.users` lookup keyed by
      // the (mirrored) auth user id.
      admin
        .from("customer_documents")
        .select(
          `id, filename, doc_type, size_bytes, content_type,
           uploaded_at, hcp_job_id, uploaded_by`,
        )
        .eq("preorder_id", preorderId)
        .is("deleted_at", null)
        .order("uploaded_at", { ascending: false })
        .limit(50),

      admin
        .from("customer_health_profiles")
        .select("*")
        .eq("preorder_id", preorderId)
        .maybeSingle(),

      mirror.email
        ? admin
            .from("hcp_customers")
            .select(
              `hcp_id, first_name, last_name, email, phone, tags, hcp_updated_at`,
            )
            .ilike("email", mirror.email as string)
            .neq("hcp_id", hcpCustomerId)
            .limit(5)
        : { data: [], error: null },
    ])

    if (jobsRes.error) throw new Error(jobsRes.error.message)
    if (docsRes.error) throw new Error(docsRes.error.message)
    if (healthRes.error) throw new Error(healthRes.error.message)
    if (duplicatesRes.error) throw new Error(duplicatesRes.error.message)

    // Shape transforms — mirror row → drawer payload.
    const jobs: MatchedCustomerJob[] = (jobsRes.data ?? []).map((j) => ({
      hcp_id: j.hcp_id as string,
      work_status: (j.work_status as string | null) ?? null,
      job_type: (j.job_type as string | null) ?? null,
      description: (j.description as string | null) ?? null,
      scheduled_start: (j.scheduled_start as string | null) ?? null,
      scheduled_end: (j.scheduled_end as string | null) ?? null,
      completed_at: (j.completed_at as string | null) ?? null,
      total_amount_cents: (j.total_amount_cents as number | null) ?? null,
      notes: (j.notes as string | null) ?? null,
      line_items: Array.isArray(j.line_items)
        ? (j.line_items as MatchedCustomerJob["line_items"])
        : [],
      mirror_fetched_at: j.mirror_fetched_at as string,
    }))

    // Repairs = jobs where at least one line item looks like a part.
    // HCP doesn't have a structured "part" flag — we heuristically
    // treat a line item as a part when the description mentions any
    // of the common HVAC part keywords. Good enough for a first cut;
    // Phase 6.5 can refine once we see real data.
    const PART_KEYWORDS = [
      "part",
      "capacitor",
      "contactor",
      "compressor",
      "motor",
      "filter",
      "coil",
      "valve",
      "sensor",
      "board",
      "fuse",
      "relay",
      "belt",
      "refrigerant",
      "freon",
      "thermostat",
    ]
    const looksLikePart = (desc: string) =>
      PART_KEYWORDS.some((k) => desc.toLowerCase().includes(k))
    const repairs = jobs.filter((j) =>
      j.line_items.some((li) => {
        const haystack = `${li.name ?? ""} ${li.description ?? ""}`
        return haystack.trim().length > 0 && looksLikePart(haystack)
      }),
    )

    // Resolve uploader display names via a one-shot `public.users`
    // lookup (auth user ids are mirrored there). Anything missing from
    // the mirror just shows as an unattributed doc, which is fine —
    // the doc list must still render when an uploader has been
    // deleted or hasn't been mirrored yet.
    const uploaderIds = Array.from(
      new Set(
        (docsRes.data ?? [])
          .map((d) => (d as { uploaded_by: string | null }).uploaded_by)
          .filter((x): x is string => typeof x === "string" && x.length > 0),
      ),
    )
    const uploaderMap = new Map<
      string,
      { full_name: string | null; email: string | null }
    >()
    if (uploaderIds.length > 0) {
      const uploadersRes = await admin
        .from("users")
        .select("id, full_name, email")
        .in("id", uploaderIds)
      // Swallow errors here: the docs list must still render even if
      // uploader names can't be resolved.
      for (const u of uploadersRes.data ?? []) {
        uploaderMap.set(u.id as string, {
          full_name: (u.full_name as string | null) ?? null,
          email: (u.email as string | null) ?? null,
        })
      }
    }

    const documents: MatchedCustomerDocument[] = (docsRes.data ?? []).map(
      (d) => {
        const row = d as typeof d & { uploaded_by: string | null }
        const uploader = row.uploaded_by
          ? uploaderMap.get(row.uploaded_by)
          : undefined
        return {
          id: row.id as string,
          filename: row.filename as string,
          doc_type: row.doc_type as MatchedCustomerDocument["doc_type"],
          size_bytes: (row.size_bytes as number | null) ?? null,
          content_type: (row.content_type as string | null) ?? null,
          uploaded_at: row.uploaded_at as string,
          uploaded_by_name:
            uploader?.full_name ?? uploader?.email ?? null,
          hcp_job_id: (row.hcp_job_id as string | null) ?? null,
        }
      },
    )

    const health_profile: MatchedCustomerHealthProfile | null = healthRes.data
      ? {
          template_key:
            (healthRes.data.template_key as string | null) ?? null,
          conditions: Array.isArray(healthRes.data.conditions)
            ? (healthRes.data
                .conditions as MatchedCustomerHealthProfile["conditions"])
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

    const duplicate_profiles: MatchedCustomerDuplicateProfile[] = (
      duplicatesRes.data ?? []
    ).map((d) => ({
      hcp_id: d.hcp_id as string,
      full_name:
        [d.first_name, d.last_name].filter(Boolean).join(" ").trim() || null,
      email: (d.email as string | null) ?? null,
      phone: (d.phone as string | null) ?? null,
      tags: (d.tags as string[] | null) ?? [],
      hcp_updated_at: (d.hcp_updated_at as string | null) ?? null,
    }))

    return {
      preorder_id: preorder.id as string,
      preorder_status: (preorder.status as string | null) ?? null,
      preorder_paid_at: (preorder.paid_at as string | null) ?? null,
      preorder_full_name: (preorder.full_name as string | null) ?? null,
      preorder_email: (preorder.email as string | null) ?? null,
      preorder_phone: (preorder.phone as string | null) ?? null,
      preorder_address: (preorder.address as string | null) ?? null,
      preorder_city: (preorder.city as string | null) ?? null,
      preorder_state: (preorder.state as string | null) ?? null,
      preorder_zip: (preorder.zip as string | null) ?? null,

      hcp_customer_id: hcpCustomerId,
      hcp_first_name: (mirror.first_name as string | null) ?? null,
      hcp_last_name: (mirror.last_name as string | null) ?? null,
      hcp_email: (mirror.email as string | null) ?? null,
      hcp_phone: (mirror.phone as string | null) ?? null,
      hcp_mobile_phone: (mirror.mobile_phone as string | null) ?? null,
      hcp_company: (mirror.company as string | null) ?? null,
      hcp_notes: (mirror.notes as string | null) ?? null,
      hcp_tags: (mirror.tags as string[] | null) ?? [],
      hcp_addresses: Array.isArray(mirror.addresses)
        ? (mirror.addresses as MatchedCustomerDetail["hcp_addresses"])
        : [],
      mirror_fetched_at: mirror.mirror_fetched_at as string,
      mirror_stale: Boolean(mirror.mirror_stale),

      jobs,
      repairs,
      documents,
      health_profile,
      duplicate_profiles,
    } satisfies MatchedCustomerDetail
  })
}

/**
 * Force-refresh the HCP mirror for a matched customer. Useful when
 * the admin sees stale data and wants to pull the current HCP state
 * without waiting for a webhook.
 */
export async function refreshMatchedCustomer(
  preorderId: string,
): Promise<AdminActionResult<{ hcpCustomerId: string }>> {
  return withAdmin(async ({ admin }) => {
    const res = await admin
      .from("preorders")
      .select("hcp_customer_id")
      .eq("id", preorderId)
      .maybeSingle()
    if (res.error) throw new Error(res.error.message)
    const hcpId = (res.data?.hcp_customer_id as string | null) ?? null
    if (!hcpId) throw new Error("Preorder has no HCP customer id")
    await hydrateCustomer(hcpId)
    revalidatePath("/admin/customers")
    return { hcpCustomerId: hcpId }
  })
}

/**
 * Enqueue a note write-back. `scope = "customer"` appends to the HCP
 * customer's notes; `scope = "job"` appends to a specific job's notes.
 * The row lands in pending and is picked up by the live worker on the
 * next tick; inspect at /admin/controls/hcp-writebacks.
 */
export async function pushMatchedCustomerNote(args: {
  preorderId: string
  scope: "customer" | "job"
  hcpJobId?: string | null
  text: string
}): Promise<AdminActionResult<{ queuedId: string }>> {
  return withAdmin(async ({ admin, userId }) => {
    const trimmed = args.text.trim()
    if (trimmed.length === 0) throw new Error("Note cannot be empty")
    if (trimmed.length > 4000) {
      throw new Error("Note is too long (max 4000 characters)")
    }

    const res = await admin
      .from("preorders")
      .select("hcp_customer_id")
      .eq("id", args.preorderId)
      .maybeSingle()
    if (res.error) throw new Error(res.error.message)
    const hcpId = (res.data?.hcp_customer_id as string | null) ?? null
    if (!hcpId) throw new Error("Preorder has no HCP customer id")

    if (args.scope === "job") {
      if (!args.hcpJobId) throw new Error("job.note requires hcpJobId")
      const result = await enqueueHcpWriteback({
        kind: "job.note",
        hcp_customer_id: hcpId,
        hcp_job_id: args.hcpJobId,
        note: trimmed,
        enqueuedByUserId: userId,
      })
      if (!result.ok) throw new Error(result.error)
      await writeAdminAudit(admin, {
        actorUserId: userId,
        entityType: "customer_note",
        entityId: args.preorderId,
        action: "enqueue_job_note",
        changes: {
          queue_id: result.id,
          hcp_customer_id: hcpId,
          hcp_job_id: args.hcpJobId,
          // Store length only — PHI-safe. The full note body is in
          // the writeback queue row, behind the admin-only viewer.
          note_length: trimmed.length,
        },
      })
      return { queuedId: result.id }
    }

    const result = await enqueueHcpWriteback({
      kind: "customer.note",
      hcp_customer_id: hcpId,
      note: trimmed,
      enqueuedByUserId: userId,
    })
    if (!result.ok) throw new Error(result.error)
    await writeAdminAudit(admin, {
      actorUserId: userId,
      entityType: "customer_note",
      entityId: args.preorderId,
      action: "enqueue_customer_note",
      changes: {
        queue_id: result.id,
        hcp_customer_id: hcpId,
        note_length: trimmed.length,
      },
    })
    return { queuedId: result.id }
  })
}

/**
 * Schedule a visit for a matched customer. Enqueues a `job.create`
 * writeback; the live worker will POST to HCP on the next tick,
 * then invalidate the customer's mirror so the new job shows up in
 * the Service tab.
 *
 * This is deliberately a queue enqueue, not a direct POST, for the
 * same reasons every other HCP write goes through the queue:
 *   - Rate limiting / backoff / retries are handled uniformly.
 *   - The kill switch on /admin/controls/hcp-sync gives ops one
 *     emergency brake for ALL outbound HCP traffic.
 *   - The row is auditable at /admin/controls/hcp-writebacks.
 *
 * Scheduling semantics:
 *   - `scheduledStartIso` / `scheduledEndIso` are optional. HCP
 *     accepts a job without a schedule ("needs scheduling"), which
 *     is often what the dispatcher wants — create the shell now,
 *     book it later. If both are provided, end must be after start.
 *   - `jobType` is a free-text label ("Maintenance visit", "IAQ
 *     install", etc.). HCP's job-type taxonomy is per-tenant so
 *     we don't enum it here.
 */
export async function scheduleMatchedCustomerVisit(args: {
  preorderId: string
  jobType?: string | null
  description?: string | null
  scheduledStartIso?: string | null
  scheduledEndIso?: string | null
}): Promise<AdminActionResult<{ queuedId: string }>> {
  return withAdmin(async ({ admin, userId }) => {
    const jobType = (args.jobType ?? "").trim()
    const description = (args.description ?? "").trim()

    // Require at least one human-written field so the enqueued row
    // isn't an empty job HCP can't make sense of. "Just a schedule"
    // with no job type or description is a dispatcher anti-pattern.
    if (jobType.length === 0 && description.length === 0) {
      throw new Error(
        "Provide a job type or a description — an empty visit can't be scheduled.",
      )
    }
    if (description.length > 4000) {
      throw new Error("Description is too long (max 4000 characters).")
    }

    // Validate the schedule window. Accepting ISO strings from the
    // client means we must parse and compare here; Date.parse on an
    // invalid string returns NaN, which we surface as an error so
    // the UI shows something actionable.
    let start: Date | null = null
    let end: Date | null = null
    if (args.scheduledStartIso) {
      const t = Date.parse(args.scheduledStartIso)
      if (Number.isNaN(t)) throw new Error("Invalid scheduled start time.")
      start = new Date(t)
    }
    if (args.scheduledEndIso) {
      const t = Date.parse(args.scheduledEndIso)
      if (Number.isNaN(t)) throw new Error("Invalid scheduled end time.")
      end = new Date(t)
    }
    if (start && end && end.getTime() <= start.getTime()) {
      throw new Error("Scheduled end must be after scheduled start.")
    }

    const res = await admin
      .from("preorders")
      .select("hcp_customer_id")
      .eq("id", args.preorderId)
      .maybeSingle()
    if (res.error) throw new Error(res.error.message)
    const hcpId = (res.data?.hcp_customer_id as string | null) ?? null
    if (!hcpId) throw new Error("Preorder has no HCP customer id")

    const result = await enqueueHcpWriteback({
      kind: "job.create",
      hcp_customer_id: hcpId,
      job_type: jobType.length > 0 ? jobType : null,
      description: description.length > 0 ? description : null,
      scheduled_start: start ? start.toISOString() : null,
      scheduled_end: end ? end.toISOString() : null,
      created_by_employee_id: null,
      enqueuedByUserId: userId,
    })
    if (!result.ok) throw new Error(result.error)

    await writeAdminAudit(admin, {
      actorUserId: userId,
      entityType: "hcp_writeback",
      entityId: args.preorderId,
      action: "enqueue_job_create",
      changes: {
        queue_id: result.id,
        hcp_customer_id: hcpId,
        // Store shape only — actual values live on the queue row,
        // behind the admin-only viewer. Keeps the audit log dense.
        job_type: jobType.length > 0 ? jobType : null,
        has_description: description.length > 0,
        description_length: description.length || null,
        scheduled_start: start ? start.toISOString() : null,
        scheduled_end: end ? end.toISOString() : null,
      },
    })

    return { queuedId: result.id }
  })
}

/**
 * Upload a document (PDF, image, report) for a matched customer.
 * Stored in private Vercel Blob; served to the browser through the
 * authenticated /api/admin/customer-documents/[id] route. The raw
 * blob URL never leaves the server.
 */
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

export async function uploadMatchedCustomerDocument(args: {
  preorderId: string
  docType: MatchedCustomerDocument["doc_type"]
  hcpJobId?: string | null
  file: File
}): Promise<AdminActionResult<{ documentId: string }>> {
  return withAdmin(async ({ admin, userId }) => {
    const { preorderId, docType, hcpJobId, file } = args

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

    // Confirm the preorder exists and is matched before we write a
    // blob we don't want.
    const preorderRes = await admin
      .from("preorders")
      .select("id, hcp_customer_id")
      .eq("id", preorderId)
      .maybeSingle()
    if (preorderRes.error) throw new Error(preorderRes.error.message)
    if (!preorderRes.data) throw new Error("Preorder not found")
    if (!preorderRes.data.hcp_customer_id) {
      throw new Error(
        "Cannot attach a document to an unmatched preorder.",
      )
    }

    // Store under a predictable prefix so listing / cleanup is easy.
    // The random suffix at the end prevents name collisions when the
    // same admin uploads two files with the same name.
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_")
    const pathname = `customer-documents/${preorderId}/${Date.now()}-${safeName}`

    let blob
    try {
      // Phase 6 spec: blobs are PRIVATE. blob.url is not publicly
      // accessible; downloads go through the authenticated
      // /api/admin/customer-documents/[id] route which calls
      // get(pathname, { access: "private" }) server-side.
      blob = await put(pathname, file, {
        access: "private",
        contentType,
        addRandomSuffix: false,
      })
    } catch (err) {
      console.error("[v0] blob put failed:", err)
      throw new Error(
        err instanceof Error ? `Blob upload failed: ${err.message}` : "Blob upload failed",
      )
    }

    const insertRes = await admin
      .from("customer_documents")
      .insert({
        preorder_id: preorderId,
        hcp_job_id: hcpJobId ?? null,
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
      // Clean up orphaned blob so we don't accumulate dead files.
      try {
        await del(blob.url)
      } catch {
        // ignore secondary failure; log-only
        console.error(
          "[v0] blob cleanup after insert failure also failed for",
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
      action: "upload",
      changes: {
        preorder_id: preorderId,
        filename: file.name,
        doc_type: docType,
        size_bytes: file.size,
        content_type: contentType,
        hcp_job_id: hcpJobId ?? null,
      },
    })
    revalidatePath("/admin/customers")
    return { documentId }
  })
}

/**
 * Soft-delete a document. We mark deleted_at and leave the blob in
 * place — a Phase 7 cron can hard-delete and clean up blobs on a
 * delay. This lets an admin recover from an accidental delete.
 */
export async function softDeleteMatchedCustomerDocument(
  documentId: string,
): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin, userId }) => {
    // Capture a snapshot BEFORE the update so the audit trail has
    // the filename/doc_type that was deleted. Without this the audit
    // row is just "someone deleted <uuid>" which is not useful in an
    // incident review.
    const snapshot = await admin
      .from("customer_documents")
      .select("preorder_id, filename, doc_type, deleted_at")
      .eq("id", documentId)
      .maybeSingle()

    const res = await admin
      .from("customer_documents")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", documentId)
      .is("deleted_at", null)
    if (res.error) throw new Error(res.error.message)

    // Only audit if the row actually moved from "live" to "deleted"
    // (the snapshot matched and wasn't already deleted). Repeated
    // delete clicks on an already-deleted row produce one audit row,
    // not many.
    if (snapshot.data && !snapshot.data.deleted_at) {
      await writeAdminAudit(admin, {
        actorUserId: userId,
        entityType: "customer_document",
        entityId: documentId,
        action: "delete",
        changes: {
          preorder_id: (snapshot.data.preorder_id as string | null) ?? null,
          filename: (snapshot.data.filename as string | null) ?? null,
          doc_type: (snapshot.data.doc_type as string | null) ?? null,
        },
      })
    }

    revalidatePath("/admin/customers")
    return null
  })
}

/**
 * Duplicate-email lookup surface — called by the banner's "View them"
 * button when the CSR wants to see more detail than the banner shows.
 * Same logic as the inline lookup in getMatchedCustomerDetail, but
 * returns a larger result set (up to 10 matches).
 */
export async function listDuplicateHcpProfiles(
  preorderId: string,
): Promise<AdminActionResult<MatchedCustomerDuplicateProfile[]>> {
  return withAdmin(async ({ admin }) => {
    // 1. Resolve the preorder's HCP id (the anchor for "duplicates").
    const preorderRes = await admin
      .from("preorders")
      .select("hcp_customer_id")
      .eq("id", preorderId)
      .maybeSingle()
    if (preorderRes.error) throw new Error(preorderRes.error.message)
    const hcpId = (preorderRes.data?.hcp_customer_id as string | null) ?? null
    if (!hcpId) return []

    // 2. Pull the anchor's email off the mirror — the dedupe key.
    const mirrorRes = await admin
      .from("hcp_customers")
      .select("email")
      .eq("hcp_id", hcpId)
      .maybeSingle()
    if (mirrorRes.error) throw new Error(mirrorRes.error.message)
    const email = (mirrorRes.data?.email as string | null) ?? null
    if (!email) return []

    // 3. Primary path: mirror-first lookup. This is the common case —
    // if duplicates exist and are backfilled, we're done here.
    const local = await admin
      .from("hcp_customers")
      .select(
        `hcp_id, first_name, last_name, email, phone, tags, hcp_updated_at`,
      )
      .ilike("email", email)
      .neq("hcp_id", hcpId)
      .limit(10)
    if (local.error) throw new Error(local.error.message)

    const localRows = local.data ?? []
    if (localRows.length > 0) {
      return localRows.map((d) => ({
        hcp_id: d.hcp_id as string,
        full_name:
          [d.first_name, d.last_name].filter(Boolean).join(" ").trim() || null,
        email: (d.email as string | null) ?? null,
        phone: (d.phone as string | null) ?? null,
        tags: (d.tags as string[] | null) ?? [],
        hcp_updated_at: (d.hcp_updated_at as string | null) ?? null,
      }))
    }

    // 4. Fallback: duplicates may exist in HCP but haven't been
    // hydrated into the mirror yet. Poll HCP directly. Failure here
    // is non-fatal — we just return an empty set and let the UI show
    // "no duplicates" rather than bubble a transient HCP outage.
    try {
      const hcpMatches = await hydrateCustomerByEmail(email)
      return hcpMatches
        .filter((c) => c.id !== hcpId)
        .slice(0, 10)
        .map((c) => ({
          hcp_id: c.id,
          full_name:
            [c.first_name, c.last_name].filter(Boolean).join(" ").trim() ||
            null,
          email: c.email ?? null,
          phone: c.mobile_number ?? c.home_number ?? c.work_number ?? null,
          tags: c.tags ?? [],
          hcp_updated_at: c.updated_at ?? null,
        }))
    } catch (err) {
      console.error("[v0] duplicate HCP lookup fallback failed:", err)
      return []
    }
  })
}
