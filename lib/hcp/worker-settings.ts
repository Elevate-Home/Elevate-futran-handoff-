// lib/hcp/worker-settings.ts
//
// Read/write helpers for the `hcp_worker` row in public.admin_settings
// and the `hcp_writeback` row in public.worker_heartbeats. These two
// rows are the control plane for the Phase 7A writeback worker:
//
//   admin_settings.hcp_worker = {
//     enabled: bool,              // master kill switch
//     max_attempts: int,          // per-row retry budget
//     batch_size: int,            // rows claimed per tick
//     backoff_base_seconds: int,  // exponential backoff base
//   }
//
//   worker_heartbeats[worker_name='hcp_writeback'] = {
//     last_tick_at: timestamptz,
//     last_result: { claimed, completed, failed, deferred,
//                    skipped_reason? },
//   }
//
// Both tables are service-role-only under RLS. All reads and writes
// here go through lib/hcp/db.ts (service role client).
//
// Kept tiny and dependency-free so both the worker (lib/hcp/writeback.ts),
// the API tick route, and the admin UI server actions can share it
// without fighting over transitive imports.

import { getHcpDb } from "./db"

// ---------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------

export type HcpWorkerSettings = {
  enabled: boolean
  max_attempts: number
  batch_size: number
  backoff_base_seconds: number
}

/** Fallback if the row is missing or a field is the wrong type. */
export const DEFAULT_WORKER_SETTINGS: HcpWorkerSettings = {
  enabled: false,
  max_attempts: 5,
  batch_size: 10,
  backoff_base_seconds: 30,
}

function coerceSettings(raw: unknown): HcpWorkerSettings {
  // Defensive coercion — the jsonb column has no schema enforcement,
  // and we'd rather degrade to documented defaults than blow up the
  // worker on a bad edit.
  if (!raw || typeof raw !== "object") return { ...DEFAULT_WORKER_SETTINGS }
  const r = raw as Record<string, unknown>
  return {
    enabled: typeof r.enabled === "boolean" ? r.enabled : false,
    max_attempts:
      typeof r.max_attempts === "number" && r.max_attempts > 0
        ? Math.floor(r.max_attempts)
        : DEFAULT_WORKER_SETTINGS.max_attempts,
    batch_size:
      typeof r.batch_size === "number" && r.batch_size > 0
        ? Math.floor(r.batch_size)
        : DEFAULT_WORKER_SETTINGS.batch_size,
    backoff_base_seconds:
      typeof r.backoff_base_seconds === "number" &&
      r.backoff_base_seconds > 0
        ? Math.floor(r.backoff_base_seconds)
        : DEFAULT_WORKER_SETTINGS.backoff_base_seconds,
  }
}

export async function getWorkerSettings(): Promise<HcpWorkerSettings> {
  const db = getHcpDb()
  const { data, error } = await db
    .from("admin_settings")
    .select("value")
    .eq("key", "hcp_worker")
    .maybeSingle()
  if (error) {
    // A missing row is legitimate (fresh install); a query error is
    // not. Surface the latter so the admin UI can tell the user.
    if (error.code && error.code !== "PGRST116") {
      throw new Error(`getWorkerSettings: ${error.message}`)
    }
  }
  return coerceSettings((data as { value?: unknown } | null)?.value)
}

/**
 * Update the worker settings row. Accepts a partial patch and merges
 * against the current row so one field can be toggled without the
 * caller having to re-send the whole bundle.
 */
export async function updateWorkerSettings(
  patch: Partial<HcpWorkerSettings>,
): Promise<HcpWorkerSettings> {
  const current = await getWorkerSettings()
  const next: HcpWorkerSettings = coerceSettings({ ...current, ...patch })

  const db = getHcpDb()
  const { error } = await db
    .from("admin_settings")
    .upsert(
      {
        key: "hcp_worker",
        value: next as unknown as Record<string, unknown>,
      },
      { onConflict: "key" },
    )
  if (error) throw new Error(`updateWorkerSettings: ${error.message}`)
  return next
}

// ---------------------------------------------------------------------
// Heartbeats
// ---------------------------------------------------------------------

export type WorkerTickResult = {
  claimed: number
  completed: number
  failed: number
  deferred: number // requeued with backoff (will retry later)
  skipped_reason?:
    | "kill_switch_off"
    | "no_pending_rows"
    | "query_error"
}

export type WorkerHeartbeat = {
  worker_name: string
  last_tick_at: string
  last_result: WorkerTickResult
}

const WORKER_NAME = "hcp_writeback"

export async function writeHeartbeat(
  result: WorkerTickResult,
): Promise<void> {
  const db = getHcpDb()
  const { error } = await db
    .from("worker_heartbeats")
    .upsert(
      {
        worker_name: WORKER_NAME,
        last_tick_at: new Date().toISOString(),
        last_result: result as unknown as Record<string, unknown>,
      },
      { onConflict: "worker_name" },
    )
  if (error) {
    // Heartbeat write failure should NOT block the worker — the tick
    // has already done (or skipped) its real work by the time we get
    // here. Log loudly so ops can investigate without a user-facing
    // surface turning red.
    console.error("[v0] writeHeartbeat failed:", error.message)
  }
}

export async function getLatestHeartbeat(): Promise<WorkerHeartbeat | null> {
  const db = getHcpDb()
  const { data, error } = await db
    .from("worker_heartbeats")
    .select("*")
    .eq("worker_name", WORKER_NAME)
    .maybeSingle()
  if (error && error.code && error.code !== "PGRST116") {
    throw new Error(`getLatestHeartbeat: ${error.message}`)
  }
  if (!data) return null
  return {
    worker_name: (data as { worker_name: string }).worker_name,
    last_tick_at: (data as { last_tick_at: string }).last_tick_at,
    last_result: ((data as { last_result: unknown }).last_result ??
      {}) as WorkerTickResult,
  }
}
