"use server"

/**
 * Server actions for the HCP writeback worker control plane
 * (Phase 7A). These back the widget on /admin/controls/hcp-sync and
 * the status banner on /admin/controls/hcp-writebacks:
 *
 *   - getWorkerStatusAction      → settings + heartbeat for display
 *   - setWorkerEnabledAction     → flip the kill switch
 *   - runWorkerTickNowAction     → fire a tick immediately (no cron)
 *
 * The tick route at /api/internal/hcp/writeback-tick is the other
 * entry point into processWritebackBatch(). Having both paths matters:
 *   - Cron does NOT require admin auth (uses CRON_SECRET instead).
 *   - Admin button does NOT require CRON_SECRET (uses session auth).
 *   - Each path calls processWritebackBatch() directly — there's no
 *     loopback HTTP dependency, which keeps the admin "Run now"
 *     button fast and independent of the production domain.
 */

import { revalidatePath } from "next/cache"
import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"
import { withSection } from "@/lib/admin/with-section"
import { writeAdminAudit } from "@/lib/admin/audit"
import { processWritebackBatch } from "@/lib/hcp/writeback"
import {
  getLatestHeartbeat,
  getWorkerSettings,
  updateWorkerSettings,
  type HcpWorkerSettings,
  type WorkerHeartbeat,
  type WorkerTickResult,
} from "@/lib/hcp/worker-settings"

// ---------------------------------------------------------------------
// Read: status payload for the admin UI
// ---------------------------------------------------------------------

export type WorkerStatus = {
  settings: HcpWorkerSettings
  heartbeat: WorkerHeartbeat | null
  cronConfigured: boolean
}

/**
 * Status snapshot for the admin UI. Returns settings + latest
 * heartbeat in one round-trip. `cronConfigured` is a best-effort hint
 * based on whether CRON_SECRET is set in the environment — it tells
 * the admin whether cron-based ticking is at least plausible, not
 * whether Vercel's scheduler is actually delivering.
 */
export async function getWorkerStatusAction(): Promise<
  AdminActionResult<WorkerStatus>
> {
  return withSection("controls", "view", async () => {
    const [settings, heartbeat] = await Promise.all([
      getWorkerSettings(),
      getLatestHeartbeat(),
    ])
    return {
      settings,
      heartbeat,
      cronConfigured: Boolean(
        process.env.CRON_SECRET && process.env.CRON_SECRET.trim() !== "",
      ),
    }
  })
}

// ---------------------------------------------------------------------
// Write: kill switch toggle
// ---------------------------------------------------------------------

/**
 * Flip the master kill switch. Admin-only — this is a policy
 * change, not routine config. Emits an audit row so any on/off
 * action is reviewable in the Audit tab.
 */
export async function setWorkerEnabledAction(
  enabled: boolean,
): Promise<AdminActionResult<HcpWorkerSettings>> {
  return withAdmin(async ({ admin, userId }) => {
    const next = await updateWorkerSettings({ enabled })
    await writeAdminAudit(admin, {
      actorUserId: userId,
      entityType: "hcp_writeback",
      entityId: "hcp_worker_settings",
      // Free-form action string (writeAdminAudit accepts `string` as a
      // union member). "worker_enable" / "worker_disable" are clearer
      // in the audit feed than reusing a CRUD verb.
      action: enabled ? "worker_enable" : "worker_disable",
      changes: {
        field: "enabled",
        to: enabled,
      },
    })
    revalidatePath("/admin/controls/hcp-sync")
    revalidatePath("/admin/controls/hcp-writebacks")
    return next
  })
}

// ---------------------------------------------------------------------
// Write: manual tick
// ---------------------------------------------------------------------

/**
 * Run one tick of the worker immediately. Useful for:
 *   - Verifying the worker loop end-to-end after a config change.
 *   - Hobby-plan Vercel projects where scheduled cron cadence is
 *     daily-at-best and admins want to drain the queue on demand.
 *   - Debugging a specific failed row after fixing it via retry.
 *
 * This path does NOT require the kill switch to be on — it's an
 * explicit admin action. processWritebackBatch() itself honors the
 * kill switch, so a tick invoked while `enabled=false` will simply
 * heartbeat "kill_switch_off" and return. The admin UI surfaces
 * that response verbatim so it's obvious what happened.
 */
export async function runWorkerTickNowAction(): Promise<
  AdminActionResult<WorkerTickResult>
> {
  return withAdmin(async ({ admin, userId }) => {
    const result = await processWritebackBatch()
    await writeAdminAudit(admin, {
      actorUserId: userId,
      entityType: "hcp_writeback",
      entityId: "hcp_worker_tick",
      action: "worker_tick_manual",
      changes: {
        claimed: result.claimed,
        completed: result.completed,
        failed: result.failed,
        deferred: result.deferred,
        skipped_reason: result.skipped_reason ?? null,
      },
    })
    revalidatePath("/admin/controls/hcp-sync")
    revalidatePath("/admin/controls/hcp-writebacks")
    return result
  })
}
