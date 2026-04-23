"use client"

/**
 * HCP mirror backfill panel. Lives at the top of the Write-back Queue
 * page as the main operational surface for Phase 6 ingest. The
 * runbook is:
 *
 *   1. Admin opens /admin/controls/hcp-writebacks for the first time
 *      after Phase 6 goes live. Panel shows, e.g., "247 mirrored,
 *      138 pending, last sync never".
 *   2. Admin clicks "Run next batch". The panel calls
 *      runHcpBackfillBatch(25) and updates the bar.
 *   3. Click again as many times as needed; each click processes
 *      another batch. Failures are surfaced inline (non-blocking).
 *
 * Deliberately NOT fully automated: backfill is a one-time bootstrap
 * operation. A button that the admin clicks a handful of times is a
 * clearer abstraction than a long-running background worker that
 * might finish halfway through and need restart logic.
 */

import { useCallback, useEffect, useState, useTransition } from "react"
import { Database, Play, RefreshCw, AlertTriangle, CheckCircle2 } from "lucide-react"
import {
  getHcpBackfillStatus,
  runHcpBackfillBatch,
  type HcpBackfillBatchResult,
  type HcpBackfillStatus,
} from "@/app/actions/admin-hcp-backfill"

export function HcpBackfillPanel() {
  const [status, setStatus] = useState<HcpBackfillStatus | null>(null)
  const [lastBatch, setLastBatch] = useState<HcpBackfillBatchResult | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [isLoading, startLoad] = useTransition()
  const [isRunning, startRun] = useTransition()

  const refresh = useCallback(() => {
    startLoad(async () => {
      setErr(null)
      const res = await getHcpBackfillStatus()
      if (res.success) setStatus(res.data)
      else setErr(res.error)
    })
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const runBatch = useCallback(() => {
    startRun(async () => {
      setErr(null)
      const res = await runHcpBackfillBatch(25)
      if (!res.success) {
        setErr(res.error)
        return
      }
      setLastBatch(res.data)
      refresh()
    })
  }, [refresh])

  const totalPercent =
    status && status.total_paid_with_hcp > 0
      ? Math.round((status.mirrored / status.total_paid_with_hcp) * 100)
      : 0
  const done = status && status.pending === 0 && status.total_paid_with_hcp > 0
  const working = isRunning || isLoading

  return (
    <section className="rounded-lg border border-border bg-background/40 p-4">
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="rounded-md bg-primary/10 p-2 text-primary">
            <Database size={14} aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Mirror Backfill
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Hydrate HCP customer mirror rows for every paid preorder with a
              Housecall Pro id. Safe to re-run; already-mirrored rows are
              skipped.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={working}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
        >
          <RefreshCw size={11} className={isLoading ? "animate-spin" : ""} />
          Refresh
        </button>
      </header>

      {/* Progress */}
      {status && (
        <div className="mt-4 flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-medium text-foreground">
              {status.mirrored} / {status.total_paid_with_hcp} mirrored
            </span>
            <span className="text-muted-foreground">
              {status.pending} pending
              {status.last_mirror_fetched_at && (
                <>
                  {" "}
                  · last sync{" "}
                  <span title={status.last_mirror_fetched_at}>
                    {formatRelative(status.last_mirror_fetched_at)}
                  </span>
                </>
              )}
            </span>
          </div>
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={totalPercent}
          >
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${totalPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={runBatch}
          disabled={working || (status !== null && status.pending === 0)}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
        >
          <Play size={11} />
          {isRunning ? "Running…" : "Run next batch (25)"}
        </button>
        {done && (
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-500">
            <CheckCircle2 size={10} />
            Mirror fully hydrated
          </span>
        )}
      </div>

      {/* Errors */}
      {err && (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">
          <AlertTriangle size={12} className="mt-0.5 flex-none" />
          <span>{err}</span>
        </div>
      )}

      {/* Last-batch outcome */}
      {lastBatch && (
        <div className="mt-3 rounded-md border border-border bg-background/60 p-3 text-[11px]">
          <div className="flex items-center justify-between gap-2 font-medium text-foreground">
            <span>
              Last batch: {lastBatch.succeeded}/{lastBatch.attempted} hydrated
            </span>
            <span className="text-muted-foreground">
              {lastBatch.remaining} still pending
            </span>
          </div>
          {lastBatch.failed.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1 text-destructive">
              {lastBatch.failed.slice(0, 5).map((f) => (
                <li key={f.hcp_customer_id} className="truncate">
                  <code className="mr-1 text-[10px]">{f.hcp_customer_id}</code>
                  {f.error}
                </li>
              ))}
              {lastBatch.failed.length > 5 && (
                <li className="italic opacity-80">
                  {lastBatch.failed.length - 5} more suppressed — check server
                  logs.
                </li>
              )}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

function formatRelative(iso: string): string {
  const now = Date.now()
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return iso
  const s = Math.round((now - t) / 1000)
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.round(s / 60)}m ago`
  if (s < 86400) return `${Math.round(s / 3600)}h ago`
  return `${Math.round(s / 86400)}d ago`
}
