"use client"

/**
 * Phase 7A — Writeback worker control panel, rendered on
 * /admin/controls/hcp-sync.
 *
 * Responsibilities (top → bottom):
 *   1. Kill switch toggle — master enabled/disabled flag for the
 *      worker. Persists to admin_settings.hcp_worker.enabled.
 *   2. Heartbeat summary — "last ran Xs ago, completed N" so the
 *      admin can tell whether cron is delivering.
 *   3. Tunables readout — max_attempts, batch_size, backoff_base_seconds.
 *      Read-only in v1; editing lands in 7.5 if we need it.
 *   4. "Run worker tick now" button — fires processWritebackBatch()
 *      inline via server action. Surfaces the tick summary immediately.
 *
 * Design notes:
 *   - No dedicated toast system is wired yet, so status feedback
 *     lives in-panel via a small strip beneath the action button.
 *   - The toggle is a plain <button role="switch"> styled as a
 *     two-position pill. shadcn's <Switch> would also work but would
 *     pull in a dependency for one use site; button is cheaper and
 *     a11y-equivalent.
 */

import { useCallback, useEffect, useState, useTransition } from "react"
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Zap,
} from "lucide-react"
import {
  getWorkerStatusAction,
  runWorkerTickNowAction,
  setWorkerEnabledAction,
  type WorkerStatus,
} from "@/app/actions/admin-hcp-worker"
import type { WorkerTickResult } from "@/lib/hcp/worker-settings"

export function HcpWorkerControlPanel() {
  const [status, setStatus] = useState<WorkerStatus | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [lastTick, setLastTick] = useState<WorkerTickResult | null>(null)
  const [isLoading, startLoad] = useTransition()
  const [isToggling, startToggle] = useTransition()
  const [isTicking, startTick] = useTransition()

  const load = useCallback(() => {
    startLoad(async () => {
      setErrorMsg(null)
      const res = await getWorkerStatusAction()
      if (res.success) setStatus(res.data)
      else setErrorMsg(res.error)
    })
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const onToggle = useCallback(() => {
    if (!status) return
    const next = !status.settings.enabled
    startToggle(async () => {
      setErrorMsg(null)
      const res = await setWorkerEnabledAction(next)
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      setStatus((prev) =>
        prev ? { ...prev, settings: res.data } : prev,
      )
    })
  }, [status])

  const onTickNow = useCallback(() => {
    startTick(async () => {
      setErrorMsg(null)
      setLastTick(null)
      const res = await runWorkerTickNowAction()
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      setLastTick(res.data)
      // Pull fresh heartbeat so the "last ran" timestamp updates.
      const again = await getWorkerStatusAction()
      if (again.success) setStatus(again.data)
    })
  }, [])

  return (
    <section
      aria-labelledby="worker-panel-title"
      className="flex flex-col gap-4 rounded-xl border border-border bg-background/40 p-4 md:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="worker-panel-title"
            className="text-sm font-semibold tracking-tight text-foreground"
          >
            Writeback worker
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Drains the outbound queue into Housecall Pro. Toggle off to
            pause all outbound HCP writes without deleting queued rows.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw size={11} className={isLoading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
        >
          <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {!status ? (
        <SkeletonRow />
      ) : (
        <>
          {/* 1. Kill switch */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background/60 px-4 py-3">
            <div className="flex items-center gap-3">
              <StateIndicator enabled={status.settings.enabled} />
              <div>
                <p className="text-sm font-medium text-foreground">
                  {status.settings.enabled ? "Enabled" : "Paused"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {status.settings.enabled
                    ? "Cron ticks and manual runs will POST to HCP."
                    : "Queued rows accumulate. No HCP calls will be made."}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={status.settings.enabled}
              onClick={onToggle}
              disabled={isToggling}
              className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center rounded-full border transition disabled:opacity-50 ${
                status.settings.enabled
                  ? "border-success bg-success/80"
                  : "border-border bg-muted"
              }`}
            >
              <span className="sr-only">
                {status.settings.enabled ? "Disable worker" : "Enable worker"}
              </span>
              <span
                aria-hidden="true"
                className={`inline-block h-4 w-4 transform rounded-full bg-background shadow transition ${
                  status.settings.enabled ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          {/* 2. Heartbeat + cron configured */}
          <HeartbeatStrip status={status} />

          {/* 3. Tunables */}
          <TunablesReadout settings={status.settings} />

          {/* 4. Run now */}
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={onTickNow}
              disabled={isTicking}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground transition hover:bg-muted disabled:opacity-50"
            >
              {isTicking ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Zap size={13} />
              )}
              Run worker tick now
            </button>
            <p className="text-[11px] text-muted-foreground">
              Fires one tick immediately. Useful after enabling the worker,
              for Hobby-plan projects without minutely cron, or when
              draining a specific failed row after a manual retry.
            </p>
            {lastTick && <TickSummary result={lastTick} />}
          </div>
        </>
      )}
    </section>
  )
}

// ---------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------

function StateIndicator({ enabled }: { enabled: boolean }) {
  return (
    <span
      className={`flex h-8 w-8 items-center justify-center rounded-full ${
        enabled
          ? "bg-success/15 text-success"
          : "bg-muted text-muted-foreground"
      }`}
      aria-hidden="true"
    >
      {enabled ? <Play size={14} /> : <Pause size={14} />}
    </span>
  )
}

function SkeletonRow() {
  return (
    <div className="flex flex-col gap-2">
      <div className="h-14 animate-pulse rounded-lg bg-muted/40" />
      <div className="h-10 animate-pulse rounded-lg bg-muted/30" />
      <div className="h-14 animate-pulse rounded-lg bg-muted/30" />
    </div>
  )
}

function HeartbeatStrip({ status }: { status: WorkerStatus }) {
  const hb = status.heartbeat
  const rel = hb ? timeSince(hb.last_tick_at) : null
  const last = hb?.last_result

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-background/60 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          Last tick
        </p>
        <p className="mt-0.5 text-sm font-medium text-foreground">
          {hb ? rel : "Never"}
        </p>
        {last && (
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {last.skipped_reason
              ? `Skipped — ${labelForSkipReason(last.skipped_reason)}`
              : `Claimed ${last.claimed} · Completed ${last.completed} · Deferred ${last.deferred} · Failed ${last.failed}`}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 rounded-md border border-border px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            status.cronConfigured ? "bg-success" : "bg-warning"
          }`}
        />
        {status.cronConfigured ? "CRON_SECRET set" : "CRON_SECRET missing"}
      </div>
    </div>
  )
}

function TunablesReadout({ settings }: { settings: WorkerStatus["settings"] }) {
  const items: Array<{ label: string; value: string }> = [
    { label: "Max attempts / row", value: String(settings.max_attempts) },
    { label: "Batch size", value: String(settings.batch_size) },
    {
      label: "Backoff base",
      value: `${settings.backoff_base_seconds}s`,
    },
  ]
  return (
    <dl className="grid grid-cols-3 gap-2">
      {items.map((it) => (
        <div
          key={it.label}
          className="rounded-md border border-border bg-background/60 px-3 py-2"
        >
          <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            {it.label}
          </dt>
          <dd className="mt-0.5 text-sm font-semibold text-foreground">
            {it.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function TickSummary({ result }: { result: WorkerTickResult }) {
  const pieces: string[] = []
  if (result.skipped_reason) {
    pieces.push(`Skipped — ${labelForSkipReason(result.skipped_reason)}`)
  } else {
    pieces.push(`Claimed ${result.claimed}`)
    pieces.push(`Completed ${result.completed}`)
    if (result.deferred > 0) pieces.push(`Deferred ${result.deferred}`)
    if (result.failed > 0) pieces.push(`Failed ${result.failed}`)
  }
  const succeeded = !result.skipped_reason && result.failed === 0
  return (
    <div
      className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${
        succeeded
          ? "border-success/30 bg-success/5 text-success"
          : "border-border bg-muted/30 text-foreground"
      }`}
    >
      {succeeded ? (
        <CheckCircle2 size={13} className="mt-0.5 flex-shrink-0" />
      ) : (
        <AlertTriangle size={13} className="mt-0.5 flex-shrink-0" />
      )}
      <span>{pieces.join(" · ")}</span>
    </div>
  )
}

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------

function labelForSkipReason(reason: string): string {
  switch (reason) {
    case "kill_switch_off":
      return "kill switch off"
    case "no_pending_rows":
      return "queue empty"
    case "query_error":
      return "query error (see logs)"
    default:
      return reason
  }
}

function timeSince(iso: string): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return "—"
  const diff = Math.max(0, Date.now() - then)
  const s = Math.floor(diff / 1000)
  if (s < 60) return `${s}s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  return `${d}d ago`
}
