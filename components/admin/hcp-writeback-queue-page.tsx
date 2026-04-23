"use client"

import { useCallback, useEffect, useState, useTransition } from "react"
import { CheckCircle2, Inbox, Pause, RefreshCw } from "lucide-react"
import Link from "next/link"
import {
  getWritebackCountsAction,
  listWritebackQueueAction,
} from "@/app/actions/admin-hcp-writebacks"
import {
  getWorkerStatusAction,
  type WorkerStatus,
} from "@/app/actions/admin-hcp-worker"
import type { QueueCounts, QueueRow } from "@/lib/hcp/writeback"
import { HcpWritebackQueueTable } from "./hcp-writeback-queue-table"

/**
 * Top-level client orchestrator for the write-back queue viewer.
 *
 * One screen, no tabs — the information density is low enough in Phase 6
 * that a simple stats strip + single table covers the need. If later
 * phases need per-status tabs, they split naturally out of this layout.
 *
 * Sections (top to bottom):
 *   1. Worker status banner — live read of settings + last heartbeat.
 *                             Links out to /admin/controls/hcp-sync for
 *                             the actual kill-switch + manual-tick UI.
 *   2. Page header        — title + refresh.
 *   3. Counts strip       — pending / in_flight / completed / failed / cancelled.
 *   4. Status filter row  — clickable chips wired into the same action.
 *   5. Queue table        — most recent 200 rows.
 */
export function HcpWritebackQueuePage() {
  const [counts, setCounts] = useState<QueueCounts | null>(null)
  const [rows, setRows] = useState<QueueRow[]>([])
  const [workerStatus, setWorkerStatus] = useState<WorkerStatus | null>(null)
  const [filter, setFilter] = useState<QueueRow["status"] | "all">("all")
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isLoading, startLoad] = useTransition()

  const load = useCallback(() => {
    startLoad(async () => {
      setErrorMsg(null)
      const [countsRes, rowsRes, workerRes] = await Promise.all([
        getWritebackCountsAction(),
        listWritebackQueueAction(
          filter === "all" ? undefined : { status: filter },
        ),
        getWorkerStatusAction(),
      ])
      if (countsRes.success) setCounts(countsRes.data)
      else setErrorMsg(countsRes.error)
      if (rowsRes.success) setRows(rowsRes.data)
      else if (!errorMsg) setErrorMsg(rowsRes.error)
      if (workerRes.success) setWorkerStatus(workerRes.data)
      // Worker-status errors are non-fatal for the queue viewer —
      // swallow them so the table still renders.
    })
  }, [filter, errorMsg])

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter])

  return (
    <div className="flex min-h-screen flex-col gap-6 px-4 py-6 md:px-6">
      <WorkerStatusBanner status={workerStatus} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            HCP Write-back Queue
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Outbound operations queued against Housecall Pro. The worker
            drains these rows on cron and on-demand from the Mirror Sync
            page.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
        >
          <RefreshCw size={12} className={isLoading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          {errorMsg}
        </div>
      )}

      <CountsStrip counts={counts} />

      <StatusFilterRow
        filter={filter}
        onChange={setFilter}
        counts={counts}
      />

      {rows.length === 0 ? (
        <EmptyState filter={filter} />
      ) : (
        <HcpWritebackQueueTable rows={rows} onMutated={load} />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------

/**
 * Live status strip for the worker. Three visual states:
 *
 *   - loading  — status is still being fetched; show a neutral skeleton
 *   - paused   — warning tone + link to the kill switch on Mirror Sync
 *   - enabled  — success tone + last heartbeat summary
 *
 * Deliberately links out to /admin/controls/hcp-sync (Mirror Sync page)
 * for the actual controls rather than duplicating them here. The queue
 * viewer is for reviewing row state; the Mirror Sync page is the
 * worker's control plane.
 */
function WorkerStatusBanner({ status }: { status: WorkerStatus | null }) {
  if (!status) {
    return (
      <div className="h-14 animate-pulse rounded-lg border border-border bg-muted/20" />
    )
  }

  const enabled = status.settings.enabled
  const hb = status.heartbeat
  const last = hb?.last_result

  const summary = !hb
    ? "Never run"
    : last?.skipped_reason
      ? `Last tick skipped — ${last.skipped_reason.replace(/_/g, " ")}`
      : `Last tick: claimed ${last?.claimed ?? 0} · completed ${last?.completed ?? 0} · deferred ${last?.deferred ?? 0} · failed ${last?.failed ?? 0}`

  return (
    <div
      role="status"
      className={`flex flex-wrap items-start gap-3 rounded-lg border px-4 py-3 ${
        enabled
          ? "border-success/30 bg-success/5"
          : "border-warning/30 bg-warning/5"
      }`}
    >
      {enabled ? (
        <CheckCircle2
          size={16}
          className="mt-0.5 flex-shrink-0 text-success"
          aria-hidden="true"
        />
      ) : (
        <Pause
          size={16}
          className="mt-0.5 flex-shrink-0 text-warning"
          aria-hidden="true"
        />
      )}
      <div className="flex-1 space-y-1">
        <p className="text-sm font-medium text-foreground">
          {enabled ? "Worker enabled" : "Worker paused"}
        </p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {enabled
            ? `Outbound HCP writes are active. ${summary}.`
            : `Queued rows are accumulating and will not be sent to HCP until the kill switch is flipped back on.`}
        </p>
      </div>
      <Link
        href="/admin/controls/hcp-sync"
        className="self-center text-[11px] font-semibold text-foreground underline-offset-4 hover:underline"
      >
        Open controls
      </Link>
    </div>
  )
}

function CountsStrip({ counts }: { counts: QueueCounts | null }) {
  const items: Array<{ key: keyof QueueCounts; label: string; tone: string }> = [
    { key: "pending", label: "Pending", tone: "text-warning" },
    { key: "in_flight", label: "In flight", tone: "text-info" },
    { key: "completed", label: "Completed", tone: "text-success" },
    { key: "failed", label: "Failed", tone: "text-destructive" },
    { key: "cancelled", label: "Cancelled", tone: "text-muted-foreground" },
  ]
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {items.map((it) => (
        <div
          key={it.key}
          className="rounded-lg border border-border bg-background/40 p-3"
        >
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            {it.label}
          </p>
          <p className={`mt-1 text-xl font-semibold ${it.tone}`}>
            {counts ? counts[it.key] : "–"}
          </p>
        </div>
      ))}
    </div>
  )
}

function StatusFilterRow({
  filter,
  onChange,
  counts,
}: {
  filter: QueueRow["status"] | "all"
  onChange: (f: QueueRow["status"] | "all") => void
  counts: QueueCounts | null
}) {
  const options: Array<{
    value: QueueRow["status"] | "all"
    label: string
  }> = [
    { value: "all", label: "All" },
    { value: "pending", label: "Pending" },
    { value: "in_flight", label: "In flight" },
    { value: "completed", label: "Completed" },
    { value: "failed", label: "Failed" },
    { value: "cancelled", label: "Cancelled" },
  ]

  return (
    <div className="flex flex-wrap items-center gap-2">
      {options.map((opt) => {
        const active = filter === opt.value
        const n =
          opt.value === "all"
            ? counts
              ? Object.values(counts).reduce((a, b) => a + b, 0)
              : null
            : counts
              ? counts[opt.value]
              : null
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
              active
                ? "border-primary bg-primary/10 text-foreground"
                : "border-border bg-background text-muted-foreground hover:text-foreground"
            }`}
          >
            {opt.label}
            {n !== null && (
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                {n}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

function EmptyState({ filter }: { filter: QueueRow["status"] | "all" }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background/40 px-6 py-12 text-center">
      <Inbox size={28} className="text-muted-foreground" aria-hidden="true" />
      <p className="text-sm font-medium text-foreground">
        {filter === "all"
          ? "No write-backs yet"
          : `No ${filter.replace("_", " ")} write-backs`}
      </p>
      <p className="max-w-sm text-xs text-muted-foreground">
        Admin-initiated notes from the matched-customer drawer will show up
        here. The queue is the single source of truth for every outbound
        HCP operation.
      </p>
    </div>
  )
}
