"use server"

/**
 * Server actions backing /admin/controls/hcp-writebacks.
 *
 * Scope:
 *   - Viewer of the hcp_writeback_queue table (list + counts + detail).
 *   - Admin-initiated enqueue of the 'customer.note' kind from the
 *     matched-customer drawer ("Push note to HCP" action).
 *   - Row mutations: cancel pending, retry failed, dry-run pre-flight.
 *   - Manual tick / kill switch live on /admin/controls/hcp-sync and
 *     are wired via app/actions/admin-hcp-worker.ts.
 */

import { revalidatePath } from "next/cache"
import { withSection } from "@/lib/admin/with-section"
import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"
import { writeAdminAudit } from "@/lib/admin/audit"
import {
  cancelWriteback,
  dryRunNextBatch,
  enqueueHcpWriteback,
  getWritebackCounts,
  listWritebackQueue,
  retryWriteback,
  type DryRunReport,
  type QueueCounts,
  type QueueRow,
} from "@/lib/hcp/writeback"

// ---------------------------------------------------------------------
// Listing
// ---------------------------------------------------------------------

export async function listWritebackQueueAction(opts?: {
  status?: QueueRow["status"]
  customerId?: string
}): Promise<AdminActionResult<QueueRow[]>> {
  return withSection("controls", "view", async () => {
    return listWritebackQueue({
      status: opts?.status,
      customerId: opts?.customerId,
      limit: 200,
    })
  })
}

export async function getWritebackCountsAction(): Promise<
  AdminActionResult<QueueCounts>
> {
  return withSection("controls", "view", async () => {
    return getWritebackCounts()
  })
}

// ---------------------------------------------------------------------
// Enqueue — admin "Push note" action
// ---------------------------------------------------------------------

export type EnqueueCustomerNoteInput = {
  hcp_customer_id: string
  note: string
}

export async function enqueueCustomerNoteAction(
  input: EnqueueCustomerNoteInput,
): Promise<AdminActionResult<{ id: string }>> {
  return withSection("customers", "edit", async ({ userId }) => {
    const note = input.note?.trim() ?? ""
    if (!note) {
      throw new Error("Note text is required.")
    }
    if (!input.hcp_customer_id?.trim()) {
      throw new Error("hcp_customer_id is required.")
    }

    const result = await enqueueHcpWriteback({
      kind: "customer.note",
      hcp_customer_id: input.hcp_customer_id,
      note,
      enqueuedByUserId: userId,
    })
    if (!result.ok) {
      throw new Error(result.error)
    }

    // Refresh the queue viewer and any drawer surface that shows
    // per-customer writeback history.
    revalidatePath("/admin/controls/hcp-writebacks")
    revalidatePath("/admin/customers")
    return { id: result.id }
  })
}

export type EnqueueJobNoteInput = {
  hcp_customer_id: string
  hcp_job_id: string
  note: string
}

export async function enqueueJobNoteAction(
  input: EnqueueJobNoteInput,
): Promise<AdminActionResult<{ id: string }>> {
  return withSection("customers", "edit", async ({ userId }) => {
    const note = input.note?.trim() ?? ""
    if (!note) throw new Error("Note text is required.")
    if (!input.hcp_customer_id?.trim()) {
      throw new Error("hcp_customer_id is required.")
    }
    if (!input.hcp_job_id?.trim()) {
      throw new Error("hcp_job_id is required.")
    }

    const result = await enqueueHcpWriteback({
      kind: "job.note",
      hcp_customer_id: input.hcp_customer_id,
      hcp_job_id: input.hcp_job_id,
      note,
      enqueuedByUserId: userId,
    })
    if (!result.ok) {
      throw new Error(result.error)
    }

    revalidatePath("/admin/controls/hcp-writebacks")
    revalidatePath("/admin/customers")
    return { id: result.id }
  })
}

// ---------------------------------------------------------------------
// Cancel / Retry (Phase 6.9 — make the queue actionable)
// ---------------------------------------------------------------------

/**
 * Cancel a pending writeback. Admin-only: a cancel is a policy
 * decision ("don't send this note after all"), not a routine edit,
 * so we gate on full admin access rather than section-level edit.
 */
export async function cancelWritebackAction(
  id: string,
): Promise<AdminActionResult<{ id: string; status: QueueRow["status"] }>> {
  return withAdmin(async ({ admin, userId }) => {
    if (!id?.trim()) throw new Error("Writeback id is required.")

    const result = await cancelWriteback(id)
    if (!result.ok) throw new Error(result.error)

    await writeAdminAudit(admin, {
      actorUserId: userId,
      entityType: "hcp_writeback",
      entityId: id,
      action: "cancel",
      changes: {
        kind: result.row.kind,
        target_hcp_customer_id: result.row.target_hcp_customer_id,
        target_hcp_job_id: result.row.target_hcp_job_id,
        prior_status: "pending",
      },
    })

    revalidatePath("/admin/controls/hcp-writebacks")
    revalidatePath("/admin/customers")
    return { id: result.row.id, status: result.row.status }
  })
}

/**
 * Retry a failed writeback. Flips 'failed' → 'pending' so the next
 * worker pass picks it up. The row's attempts counter is NOT reset
 * — Phase 7's per-row retry budget remains meaningful across manual
 * retries.
 */
export async function retryWritebackAction(
  id: string,
): Promise<AdminActionResult<{ id: string; status: QueueRow["status"] }>> {
  return withAdmin(async ({ admin, userId }) => {
    if (!id?.trim()) throw new Error("Writeback id is required.")

    const result = await retryWriteback(id)
    if (!result.ok) throw new Error(result.error)

    await writeAdminAudit(admin, {
      actorUserId: userId,
      entityType: "hcp_writeback",
      entityId: id,
      action: "retry",
      changes: {
        kind: result.row.kind,
        target_hcp_customer_id: result.row.target_hcp_customer_id,
        target_hcp_job_id: result.row.target_hcp_job_id,
        attempts_carried: result.row.attempts,
      },
    })

    revalidatePath("/admin/controls/hcp-writebacks")
    revalidatePath("/admin/customers")
    return { id: result.row.id, status: result.row.status }
  })
}

// ---------------------------------------------------------------------
// Dry-run (Phase 6.9 — worker pre-flight)
// ---------------------------------------------------------------------

/**
 * Validate the next N pending writebacks without touching HCP or
 * mutating queue state. Returns a per-row report (simulated endpoint,
 * payload preview, validation issues). Used from the Mirror Sync
 * page to sanity-check the queue before Phase 7 flips the worker on.
 */
export async function dryRunWritebackBatchAction(
  limit = 10,
): Promise<AdminActionResult<DryRunReport>> {
  return withSection("controls", "view", async () => {
    return dryRunNextBatch(limit)
  })
}
