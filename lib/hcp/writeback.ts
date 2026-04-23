// lib/hcp/writeback.ts
//
// Queue + live worker for outbound HCP operations.
//
// Contract:
//   - enqueueHcpWriteback() inserts a row into public.hcp_writeback_queue
//     with status='pending'.
//   - processWritebackBatch() claims pending rows atomically, dispatches
//     each one to the real HCP client (lib/hcp/client.ts), and updates
//     status/attempts/last_error accordingly. It is driven by both the
//     cron route (/api/internal/hcp/writeback-tick) and the admin
//     "Run now" button on /admin/controls/hcp-sync.
//   - The kill switch on that same admin page short-circuits the batch
//     with skipped_reason='kill_switch_off' when disabled.
//
// PHI sentinel:
//   enqueueHcpWriteback() rejects payloads whose JSONB string form
//   contains any known EHA-private key. Defense in depth — callers
//   should never attempt this, but a coding mistake won't leak
//   health-profile data into HCP.

import { getHcpDb } from "./db"
import type { WritebackKind, WritebackPayload } from "./types"

// ---------------------------------------------------------------------
// Enqueue
// ---------------------------------------------------------------------

export type EnqueueArgs = WritebackPayload & {
  enqueuedByUserId?: string | null
}

export type EnqueueResult =
  | { ok: true; id: string }
  | { ok: false; error: string }

const FORBIDDEN_KEYS = [
  // Keys that exist on customer_health_profiles and must never
  // round-trip into HCP. Any of these appearing anywhere in the
  // payload JSON aborts the enqueue.
  "health_profile",
  "healthProfile",
  "conditions",
  "sensitivities",
  "preferred_humidity_min",
  "preferred_humidity_max",
  "preferred_temp_min",
  "preferred_temp_max",
  "air_quality_threshold",
]

function payloadContainsForbiddenKey(payload: unknown): string | null {
  // JSON.stringify walks the whole tree; checking the serialized form
  // catches nested keys without a bespoke walker.
  const s = JSON.stringify(payload)
  for (const k of FORBIDDEN_KEYS) {
    // Wrap in quotes so `conditionsApproved` doesn't match `conditions`.
    if (s.includes(`"${k}"`)) return k
  }
  return null
}

function splitPayload(args: EnqueueArgs): {
  kind: WritebackKind
  target_hcp_customer_id: string
  target_hcp_job_id: string | null
  payload: Record<string, unknown>
} {
  switch (args.kind) {
    case "customer.note":
      return {
        kind: "customer.note",
        target_hcp_customer_id: args.hcp_customer_id,
        target_hcp_job_id: null,
        payload: {
          note: args.note,
          author_employee_id: args.author_employee_id ?? null,
        },
      }
    case "job.note":
      return {
        kind: "job.note",
        target_hcp_customer_id: args.hcp_customer_id,
        target_hcp_job_id: args.hcp_job_id,
        payload: {
          note: args.note,
          author_employee_id: args.author_employee_id ?? null,
        },
      }
    case "job.create":
      return {
        kind: "job.create",
        target_hcp_customer_id: args.hcp_customer_id,
        target_hcp_job_id: null,
        payload: {
          job_type: args.job_type ?? null,
          description: args.description ?? null,
          scheduled_start: args.scheduled_start ?? null,
          scheduled_end: args.scheduled_end ?? null,
          created_by_employee_id: args.created_by_employee_id ?? null,
        },
      }
    case "customer.tag.add":
      return {
        kind: "customer.tag.add",
        target_hcp_customer_id: args.hcp_customer_id,
        target_hcp_job_id: null,
        payload: { tag: args.tag },
      }
    case "customer.tag.remove":
      return {
        kind: "customer.tag.remove",
        target_hcp_customer_id: args.hcp_customer_id,
        target_hcp_job_id: null,
        payload: { tag: args.tag },
      }
  }
}

/**
 * Enqueue a writeback. Validates the payload shape and the PHI
 * sentinel, then inserts into hcp_writeback_queue with status='pending'.
 * Returns the new row id on success.
 */
export async function enqueueHcpWriteback(
  args: EnqueueArgs,
): Promise<EnqueueResult> {
  const forbidden = payloadContainsForbiddenKey(args)
  if (forbidden) {
    return {
      ok: false,
      error: `Writeback rejected: payload contains forbidden key "${forbidden}". Health-profile data must not round-trip into HCP.`,
    }
  }

  if (!args.hcp_customer_id || args.hcp_customer_id.trim() === "") {
    return { ok: false, error: "hcp_customer_id is required on every writeback." }
  }

  const parts = splitPayload(args)
  const db = getHcpDb()
  const { data, error } = await db
    .from("hcp_writeback_queue")
    .insert({
      kind: parts.kind,
      target_hcp_customer_id: parts.target_hcp_customer_id,
      target_hcp_job_id: parts.target_hcp_job_id,
      payload: parts.payload,
      status: "pending",
      enqueued_by: args.enqueuedByUserId ?? null,
    })
    .select("id")
    .single()

  if (error || !data) {
    return {
      ok: false,
      error: `enqueueHcpWriteback insert failed: ${error?.message ?? "unknown"}`,
    }
  }
  return { ok: true, id: (data as { id: string }).id }
}

// ---------------------------------------------------------------------
// Listing (admin viewer)
// ---------------------------------------------------------------------

export type QueueRow = {
  id: string
  kind: WritebackKind
  target_hcp_customer_id: string | null
  target_hcp_job_id: string | null
  payload: Record<string, unknown>
  status: "pending" | "in_flight" | "completed" | "failed" | "cancelled"
  attempts: number
  last_error: string | null
  last_attempt_at: string | null
  completed_at: string | null
  hcp_response: Record<string, unknown> | null
  enqueued_by: string | null
  enqueued_at: string
}

export async function listWritebackQueue(opts?: {
  status?: QueueRow["status"]
  customerId?: string
  limit?: number
}): Promise<QueueRow[]> {
  const db = getHcpDb()
  let q = db
    .from("hcp_writeback_queue")
    .select("*")
    .order("enqueued_at", { ascending: false })
    .limit(opts?.limit ?? 200)

  if (opts?.status) q = q.eq("status", opts.status)
  if (opts?.customerId) q = q.eq("target_hcp_customer_id", opts.customerId)

  const { data, error } = await q
  if (error) {
    throw new Error(`listWritebackQueue: ${error.message}`)
  }
  return (data as QueueRow[] | null) ?? []
}

export type QueueCounts = Record<QueueRow["status"], number>

export async function getWritebackCounts(): Promise<QueueCounts> {
  const db = getHcpDb()
  const { data, error } = await db
    .from("hcp_writeback_queue")
    .select("status")
  if (error) throw new Error(`getWritebackCounts: ${error.message}`)

  const out: QueueCounts = {
    pending: 0,
    in_flight: 0,
    completed: 0,
    failed: 0,
    cancelled: 0,
  }
  for (const row of (data ?? []) as Array<{ status: QueueRow["status"] }>) {
    out[row.status] = (out[row.status] ?? 0) + 1
  }
  return out
}

// ---------------------------------------------------------------------
// Row mutations (admin cancel / retry)
// ---------------------------------------------------------------------

export type MutationResult =
  | { ok: true; row: QueueRow }
  | { ok: false; error: string }

/**
 * Cancel a pending writeback. Only rows in 'pending' can be cancelled;
 * once the Phase 7 worker claims a row it transitions to 'in_flight'
 * and must be allowed to complete or fail on its own. Completed and
 * already-failed rows are also rejected to keep the state machine
 * strict — there's no reason to rewrite terminal rows.
 */
export async function cancelWriteback(id: string): Promise<MutationResult> {
  const db = getHcpDb()
  const cur = await db
    .from("hcp_writeback_queue")
    .select("*")
    .eq("id", id)
    .maybeSingle()
  if (cur.error) return { ok: false, error: cur.error.message }
  if (!cur.data) return { ok: false, error: "Writeback not found" }

  const row = cur.data as QueueRow
  if (row.status !== "pending") {
    return {
      ok: false,
      error: `Cannot cancel a row in status "${row.status}" — only pending rows are cancellable.`,
    }
  }

  const upd = await db
    .from("hcp_writeback_queue")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("status", "pending") // guard against a worker racing us
    .select("*")
    .maybeSingle()
  if (upd.error) return { ok: false, error: upd.error.message }
  if (!upd.data) {
    return {
      ok: false,
      error:
        "Row moved out of pending before the cancel landed — refresh the queue and try again.",
    }
  }
  return { ok: true, row: upd.data as QueueRow }
}

/**
 * Retry a failed writeback. Resets it to 'pending' so the next worker
 * pass picks it up. last_error and last_attempt_at are cleared; the
 * attempts counter is preserved so Phase 7's per-row max-retry budget
 * stays meaningful.
 */
export async function retryWriteback(id: string): Promise<MutationResult> {
  const db = getHcpDb()
  const cur = await db
    .from("hcp_writeback_queue")
    .select("*")
    .eq("id", id)
    .maybeSingle()
  if (cur.error) return { ok: false, error: cur.error.message }
  if (!cur.data) return { ok: false, error: "Writeback not found" }

  const row = cur.data as QueueRow
  if (row.status !== "failed") {
    return {
      ok: false,
      error: `Cannot retry a row in status "${row.status}" — only failed rows are retryable.`,
    }
  }

  const upd = await db
    .from("hcp_writeback_queue")
    .update({
      status: "pending",
      last_error: null,
      last_attempt_at: null,
    })
    .eq("id", id)
    .eq("status", "failed")
    .select("*")
    .maybeSingle()
  if (upd.error) return { ok: false, error: upd.error.message }
  if (!upd.data) {
    return {
      ok: false,
      error:
        "Row moved out of failed before the retry landed — refresh the queue and try again.",
    }
  }
  return { ok: true, row: upd.data as QueueRow }
}

// ---------------------------------------------------------------------
// Dry-run (Phase 6.9 — worker pre-flight)
// ---------------------------------------------------------------------

export type DryRunRowReport = {
  id: string
  kind: WritebackKind
  target_hcp_customer_id: string | null
  target_hcp_job_id: string | null
  valid: boolean
  /** Simulated HTTP target — method + path we'd send to HCP. */
  simulated_endpoint: string
  /** First 200 chars of the serialized (sanitized) payload. */
  payload_preview: string
  issues: string[]
}

export type DryRunReport = {
  attempted: number
  valid: number
  invalid: number
  rows: DryRunRowReport[]
}

function sanitizePayloadForPreview(payload: Record<string, unknown>): string {
  // Defense in depth — the enqueue path already rejects forbidden
  // keys, but if one ever slips through the preview won't leak it.
  const forbidden = payloadContainsForbiddenKey(payload)
  if (forbidden) {
    return `[redacted: contains forbidden key "${forbidden}"]`
  }
  const s = JSON.stringify(payload)
  return s.length > 200 ? `${s.slice(0, 200)}…` : s
}

/**
 * Validate the next N pending rows against their kind-specific shape
 * WITHOUT mutating queue state and WITHOUT calling HCP. Returns a
 * structured report per row (simulated endpoint, payload preview,
 * validation issues). This is the pre-flight check used before the
 * Phase 7 worker goes live — so malformed rows can be spotted and
 * cancelled before they hit the real HCP API.
 */
export async function dryRunNextBatch(limit = 10): Promise<DryRunReport> {
  const capped = Math.max(1, Math.min(limit, 50))
  const db = getHcpDb()
  const res = await db
    .from("hcp_writeback_queue")
    .select("*")
    .eq("status", "pending")
    .order("enqueued_at", { ascending: true })
    .limit(capped)
  if (res.error) throw new Error(`dryRunNextBatch: ${res.error.message}`)

  const rows = (res.data as QueueRow[] | null) ?? []
  const report: DryRunReport = {
    attempted: rows.length,
    valid: 0,
    invalid: 0,
    rows: [],
  }

  for (const row of rows) {
    const issues: string[] = []
    let endpoint = "(unknown)"
    const customerId = row.target_hcp_customer_id
    const jobId = row.target_hcp_job_id

    if (!customerId) issues.push("Missing target_hcp_customer_id")

    switch (row.kind) {
      case "customer.note": {
        endpoint = `POST /customers/${customerId ?? "<missing>"}/notes`
        const note = (row.payload as { note?: unknown }).note
        if (typeof note !== "string" || note.trim().length === 0) {
          issues.push("payload.note must be a non-empty string")
        } else if (note.length > 4000) {
          issues.push("payload.note exceeds 4000 chars")
        }
        break
      }
      case "job.note": {
        endpoint = `POST /jobs/${jobId ?? "<missing>"}/notes`
        if (!jobId) issues.push("Missing target_hcp_job_id")
        const note = (row.payload as { note?: unknown }).note
        if (typeof note !== "string" || note.trim().length === 0) {
          issues.push("payload.note must be a non-empty string")
        }
        break
      }
      case "job.create": {
        endpoint = `POST /customers/${customerId ?? "<missing>"}/jobs`
        const jt = (row.payload as { job_type?: unknown }).job_type
        if (jt !== null && jt !== undefined && typeof jt !== "string") {
          issues.push("payload.job_type must be string or null")
        }
        break
      }
      case "customer.tag.add":
      case "customer.tag.remove": {
        const verb = row.kind === "customer.tag.add" ? "POST" : "DELETE"
        endpoint = `${verb} /customers/${customerId ?? "<missing>"}/tags`
        const tag = (row.payload as { tag?: unknown }).tag
        if (typeof tag !== "string" || tag.trim().length === 0) {
          issues.push("payload.tag must be a non-empty string")
        }
        break
      }
    }

    const forbidden = payloadContainsForbiddenKey(row.payload)
    if (forbidden) issues.push(`payload contains forbidden key "${forbidden}"`)

    const valid = issues.length === 0
    if (valid) report.valid += 1
    else report.invalid += 1

    report.rows.push({
      id: row.id,
      kind: row.kind,
      target_hcp_customer_id: customerId,
      target_hcp_job_id: jobId,
      valid,
      simulated_endpoint: endpoint,
      payload_preview: sanitizePayloadForPreview(row.payload),
      issues,
    })
  }

  return report
}

// ---------------------------------------------------------------------
// Worker (Phase 7A)
// ---------------------------------------------------------------------

import {
  createJobForCustomer,
  HcpApiError,
  HcpRateLimitError,
  postCustomerNote,
  postJobNote,
  setCustomerTag,
} from "./client"
import { invalidateCustomer } from "./sync"
import {
  DEFAULT_WORKER_SETTINGS,
  getWorkerSettings,
  writeHeartbeat,
  type HcpWorkerSettings,
  type WorkerTickResult,
} from "./worker-settings"

/**
 * Dispatch a single row to the right HCP client method. Any error
 * thrown here propagates back up to processWritebackBatch(), which
 * decides whether to retry or fail based on the error kind.
 *
 * Returns the raw HCP response to persist on the queue row — handy
 * for post-hoc debugging and, for job.create, for extracting the
 * newly minted HCP job id.
 */
async function dispatchRow(row: QueueRow): Promise<unknown> {
  const customerId = row.target_hcp_customer_id
  if (!customerId) {
    // This is a data integrity failure, not a retryable runtime
    // error. Fail the row immediately on the caller side.
    throw new HcpApiError(
      400,
      "missing target_hcp_customer_id",
      "Row has no target_hcp_customer_id; cannot dispatch.",
    )
  }

  switch (row.kind) {
    case "customer.note": {
      const note = (row.payload as { note?: unknown }).note
      if (typeof note !== "string" || note.trim() === "") {
        throw new HcpApiError(400, "empty note", "payload.note is required")
      }
      return postCustomerNote(customerId, note)
    }
    case "job.note": {
      const jobId = row.target_hcp_job_id
      if (!jobId) {
        throw new HcpApiError(
          400,
          "missing job id",
          "job.note requires target_hcp_job_id",
        )
      }
      const note = (row.payload as { note?: unknown }).note
      if (typeof note !== "string" || note.trim() === "") {
        throw new HcpApiError(400, "empty note", "payload.note is required")
      }
      return postJobNote(jobId, note)
    }
    case "job.create": {
      const p = row.payload as {
        job_type?: unknown
        description?: unknown
        scheduled_start?: unknown
        scheduled_end?: unknown
      }
      const hcpJob = await createJobForCustomer(customerId, {
        job_type: typeof p.job_type === "string" ? p.job_type : null,
        description: typeof p.description === "string" ? p.description : null,
        scheduled_start:
          typeof p.scheduled_start === "string" ? p.scheduled_start : null,
        scheduled_end:
          typeof p.scheduled_end === "string" ? p.scheduled_end : null,
      })

      // If the customer submitted notes, post them as a proper HCP job
      // note so they appear in the Notes accordion in HCP's UI. The
      // top-level `description` field on POST /jobs is accepted but
      // not surfaced in HCP's mobile Notes section — a separate
      // POST /jobs/:id/notes call is required. Extract the customer
      // note text from the description (everything after the
      // "Customer notes:" marker) to avoid duplicating the full
      // internal dispatch description.
      if (hcpJob.id && typeof p.description === "string") {
        // Extract service type (line 1: "Service Type: X")
        const serviceTypeMarker = "Service Type:"
        const customerNotesMarker = "Customer Notes:"
        const stopMarker = "Internal appt id:"

        const stIdx = p.description.indexOf(serviceTypeMarker)
        const cnIdx = p.description.indexOf(customerNotesMarker)

        const serviceType = stIdx !== -1
          ? p.description.slice(stIdx + serviceTypeMarker.length, cnIdx !== -1 ? cnIdx : undefined).trim()
          : null

        const afterCn = cnIdx !== -1 ? p.description.slice(cnIdx + customerNotesMarker.length) : ""
        const stopIdx = afterCn.indexOf(stopMarker)
        const rawCustomerNote = afterCn
          ? (stopIdx !== -1 ? afterCn.slice(0, stopIdx) : afterCn).trim()
          : ""
        const customerNote = rawCustomerNote !== "None" ? rawCustomerNote : ""

        // Build the note — service type always on line 1, customer notes below if present.
        const noteParts: string[] = []
        if (serviceType) noteParts.push(`Service Type: ${serviceType}`)
        if (customerNote) noteParts.push(`Customer Notes: ${customerNote}`)
        const noteText = noteParts.join("\n")

        if (noteText.length > 0) {
          // Best-effort — don't let a note-enqueue failure roll back
          // the job creation. If this fails the job is still in HCP;
          // the dispatcher just won't see the service type or customer note.
          try {
            await enqueueHcpWriteback({
              kind: "job.note",
              hcp_customer_id: customerId,
              hcp_job_id: hcpJob.id,
              note: noteText,
            })
          } catch {
            // swallow — job creation already succeeded
          }
        }
      }

      return hcpJob
    }
    case "customer.tag.add":
    case "customer.tag.remove": {
      const tag = (row.payload as { tag?: unknown }).tag
      if (typeof tag !== "string" || tag.trim() === "") {
        throw new HcpApiError(400, "empty tag", "payload.tag is required")
      }
      return setCustomerTag(
        customerId,
        tag,
        row.kind === "customer.tag.add" ? "add" : "remove",
      )
    }
  }
}

/**
 * Classify a dispatch error to decide retry vs permanent fail.
 *
 *   - HcpRateLimitError (429)           → retryable (backoff)
 *   - HcpApiError with status >= 500    → retryable (HCP transient)
 *   - HcpApiError with status 4xx (!429)→ NOT retryable (bad payload)
 *   - Any other thrown Error            → retryable (network / unknown)
 *
 * Returning `retryable=true` means the row goes back to 'pending'
 * with next_attempt_at pushed out; `retryable=false` means the row
 * becomes 'failed' even if attempts < max_attempts (no sense
 * retrying a 4xx — the payload is wrong).
 */
function classifyError(err: unknown): {
  retryable: boolean
  message: string
  retryAfterMs?: number
} {
  if (err instanceof HcpRateLimitError) {
    return {
      retryable: true,
      message: `HCP rate limit: ${err.message}`,
      retryAfterMs: err.retryAfterMs,
    }
  }
  if (err instanceof HcpApiError) {
    const retryable = err.status >= 500
    return {
      retryable,
      message: `HCP ${err.status}: ${err.body?.slice(0, 500) ?? err.message}`,
    }
  }
  if (err instanceof Error) {
    // Network / DNS / timeout: assume transient.
    return { retryable: true, message: err.message.slice(0, 500) }
  }
  return { retryable: true, message: String(err).slice(0, 500) }
}

function computeBackoffMs(
  attempts: number,
  settings: HcpWorkerSettings,
  hcpHintMs?: number,
): number {
  // Cap at ~8 minutes. Beyond that the ops admin should just fix
  // the underlying issue; there's no value in rows sitting for
  // hours on an exponential curve.
  const MAX_BACKOFF_MS = 8 * 60 * 1000
  // attempt counter was bumped already on claim (so first failure
  // has attempts=1). Start exponent at max(0, attempts-1).
  const exponent = Math.max(0, attempts - 1)
  const baseMs = settings.backoff_base_seconds * 1000
  const computed = baseMs * Math.pow(2, exponent)
  // Prefer HCP's own Retry-After hint when present and sensible.
  const candidate = hcpHintMs && hcpHintMs > 0 ? Math.max(hcpHintMs, computed) : computed
  return Math.min(candidate, MAX_BACKOFF_MS)
}

/**
 * Process one tick's worth of pending writebacks.
 *
 * Concurrency model:
 *   We deliberately do NOT hold a process-wide or database-level
 *   advisory lock around the tick. The atomic row claim below
 *   (UPDATE ... WHERE status='pending') is sufficient — two
 *   overlapping ticks simply claim different rows and parallelize
 *   HCP calls, which is a throughput win, not a correctness risk.
 *   Rate limiting is already handled by the in-process gate in
 *   lib/hcp/client.ts. Advisory locks would add complexity (they're
 *   session-scoped, which doesn't play well with Supabase's pooled
 *   JS client) for no correctness benefit.
 *
 * Claim strategy:
 *   Supabase JS doesn't expose `FOR UPDATE SKIP LOCKED`, but a
 *   conditional UPDATE with a `.eq("status","pending")` guard gives
 *   us the same atomic property — only one tick can flip a given
 *   row from pending to in_flight. Rows lost to a racing tick simply
 *   return null from the claim step and we move on.
 *
 * Order:
 *   Pending rows are claimed in enqueue order (FIFO by enqueued_at).
 *   A partial index on (enqueued_at) WHERE status='pending' keeps
 *   this cheap at scale — see migration 033.
 */
export async function processWritebackBatch(): Promise<WorkerTickResult> {
  const settings = await getWorkerSettings().catch(() => ({
    ...DEFAULT_WORKER_SETTINGS,
  }))

  // Kill switch. Heartbeat with the skipped reason so the admin UI
  // can render "paused by admin" instead of "worker is dead".
  if (!settings.enabled) {
    const result: WorkerTickResult = {
      claimed: 0,
      completed: 0,
      failed: 0,
      deferred: 0,
      skipped_reason: "kill_switch_off",
    }
    await writeHeartbeat(result)
    return result
  }

  const db = getHcpDb()
  const nowIso = new Date().toISOString()

  // Candidate selection. We fetch a generous batch and then claim
  // them one at a time — SELECT + UPDATE is two round-trips per
  // row but keeps the claim race window tiny and avoids having to
  // rollback a multi-row UPDATE on partial failure.
  const candidates = await db
    .from("hcp_writeback_queue")
    .select("*")
    .eq("status", "pending")
    .or(`next_attempt_at.is.null,next_attempt_at.lte.${nowIso}`)
    .order("enqueued_at", { ascending: true })
    .limit(settings.batch_size)

  if (candidates.error) {
    const result: WorkerTickResult = {
      claimed: 0,
      completed: 0,
      failed: 0,
      deferred: 0,
      skipped_reason: "query_error",
    }
    console.error(
      "[v0] processWritebackBatch: candidate query failed:",
      candidates.error.message,
    )
    await writeHeartbeat(result)
    return result
  }

  const rows = (candidates.data as QueueRow[] | null) ?? []
  if (rows.length === 0) {
    const result: WorkerTickResult = {
      claimed: 0,
      completed: 0,
      failed: 0,
      deferred: 0,
      skipped_reason: "no_pending_rows",
    }
    await writeHeartbeat(result)
    return result
  }

  const tally: WorkerTickResult = {
    claimed: 0,
    completed: 0,
    failed: 0,
    deferred: 0,
  }

  for (const candidate of rows) {
    // Atomic claim. The .eq("status","pending") guard makes this
    // race-safe; a concurrent tick that already grabbed this row
    // will cause the update to affect zero rows and .maybeSingle()
    // to return null.
    const claimAt = new Date().toISOString()
    const claim = await db
      .from("hcp_writeback_queue")
      .update({
        status: "in_flight",
        last_attempt_at: claimAt,
        attempts: (candidate.attempts ?? 0) + 1,
      })
      .eq("id", candidate.id)
      .eq("status", "pending")
      .select("*")
      .maybeSingle()

    if (claim.error || !claim.data) {
      // Raced by another tick (or query error). Skip this row; the
      // other tick will handle it or the next tick will pick it up.
      continue
    }

    const claimed = claim.data as QueueRow
    tally.claimed += 1

    try {
      const response = await dispatchRow(claimed)

      // Success path. Persist the HCP response verbatim on the row
      // — useful for auditability AND for job.create, where the
      // admin may want to see the new HCP job id.
      await db
        .from("hcp_writeback_queue")
        .update({
          status: "completed",
          completed_at: new Date().toISOString(),
          hcp_response:
            response && typeof response === "object"
              ? (response as Record<string, unknown>)
              : response === undefined
                ? null
                : { value: response },
          last_error: null,
        })
        .eq("id", claimed.id)
      tally.completed += 1

      // Side effect: refresh the mirror for the affected customer
      // so HCP state changes are reflected locally without waiting
      // for a webhook. Best-effort — don't let a hydrate failure
      // poison the tick.
      if (claimed.target_hcp_customer_id) {
        try {
          await invalidateCustomer(claimed.target_hcp_customer_id)
        } catch (hydrateErr) {
          console.error(
            "[v0] post-writeback invalidateCustomer failed:",
            hydrateErr,
          )
        }
      }
    } catch (err) {
      const cls = classifyError(err)
      const attemptsUsed = claimed.attempts + 1 // we just bumped it on claim
      const hitCeiling = attemptsUsed >= settings.max_attempts

      if (!cls.retryable || hitCeiling) {
        await db
          .from("hcp_writeback_queue")
          .update({
            status: "failed",
            last_error: cls.message,
          })
          .eq("id", claimed.id)
        tally.failed += 1
      } else {
        const backoffMs = computeBackoffMs(
          attemptsUsed,
          settings,
          cls.retryAfterMs,
        )
        const nextAt = new Date(Date.now() + backoffMs).toISOString()
        await db
          .from("hcp_writeback_queue")
          .update({
            status: "pending",
            last_error: cls.message,
            next_attempt_at: nextAt,
          })
          .eq("id", claimed.id)
        tally.deferred += 1
      }
    }
  }

  await writeHeartbeat(tally)
  return tally
}
