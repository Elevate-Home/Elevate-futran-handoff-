"use client"

/**
 * Detail sheet for a single write-back queue row.
 *
 * Replaces the Phase 6 inline row-expand in HcpWritebackQueueTable.
 * A right-aligned sheet is the right affordance here: failed rows
 * need full error text + payload + action footer, and forcing all of
 * that into a table cell hid everything behind scroll.
 *
 * Responsibilities:
 *   - Render metadata, target, payload, last error, timing, and
 *     HCP response in clearly-labelled sections.
 *   - Expose Cancel (pending rows only) and Retry (failed rows only)
 *     as the action footer, wired to the server actions added in
 *     Phase 6.9.
 *   - Call `onMutated` after a successful mutation so the parent
 *     queue page refreshes counts + rows in one place.
 */

import { useCallback, useEffect, useState, useTransition } from "react"
import {
  X,
  AlertTriangle,
  Loader2,
  Ban,
  RotateCcw,
  ExternalLink,
} from "lucide-react"
import {
  cancelWritebackAction,
  retryWritebackAction,
} from "@/app/actions/admin-hcp-writebacks"
import type { QueueRow } from "@/lib/hcp/writeback"

export function HcpWritebackDetailSheet({
  row,
  onClose,
  onMutated,
}: {
  row: QueueRow
  onClose: () => void
  onMutated: () => void
}) {
  const [busy, startAction] = useTransition()
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<"cancel" | "retry" | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const doCancel = useCallback(() => {
    setActionError(null)
    startAction(async () => {
      const res = await cancelWritebackAction(row.id)
      if (!res.success) {
        setActionError(res.error)
        setConfirming(null)
        return
      }
      onMutated()
      onClose()
    })
  }, [row.id, onClose, onMutated])

  const doRetry = useCallback(() => {
    setActionError(null)
    startAction(async () => {
      const res = await retryWritebackAction(row.id)
      if (!res.success) {
        setActionError(res.error)
        setConfirming(null)
        return
      }
      onMutated()
      onClose()
    })
  }, [row.id, onClose, onMutated])

  const canCancel = row.status === "pending"
  const canRetry = row.status === "failed"

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Write-back detail"
      className="fixed inset-0 z-50 flex"
    >
      <button
        type="button"
        aria-label="Close detail"
        onClick={onClose}
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
      />

      <div className="relative ml-auto flex h-full w-full max-w-2xl flex-col bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-4">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex items-center gap-2">
              <KindChip kind={row.kind} />
              <StatusChip status={row.status} />
            </div>
            <p className="truncate text-xs text-muted-foreground">
              Queue row{" "}
              <code className="rounded bg-background/60 px-1 text-[11px]">
                {row.id}
              </code>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail"
            className="rounded-lg border border-border bg-background p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <X size={14} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="space-y-5 text-xs">
            <Section label="Target">
              <dl className="grid grid-cols-[120px_1fr] gap-y-1">
                <dt className="text-muted-foreground">HCP customer</dt>
                <dd className="font-mono text-foreground">
                  {row.target_hcp_customer_id ?? "—"}
                </dd>
                <dt className="text-muted-foreground">HCP job</dt>
                <dd className="font-mono text-foreground">
                  {row.target_hcp_job_id ?? "—"}
                </dd>
              </dl>
            </Section>

            <Section label="Timing">
              <dl className="grid grid-cols-[120px_1fr] gap-y-1">
                <dt className="text-muted-foreground">Enqueued</dt>
                <dd className="text-foreground">
                  {formatAbsolute(row.enqueued_at)}
                </dd>
                <dt className="text-muted-foreground">Last attempt</dt>
                <dd className="text-foreground">
                  {row.last_attempt_at
                    ? formatAbsolute(row.last_attempt_at)
                    : "—"}
                </dd>
                <dt className="text-muted-foreground">Completed</dt>
                <dd className="text-foreground">
                  {row.completed_at ? formatAbsolute(row.completed_at) : "—"}
                </dd>
                <dt className="text-muted-foreground">Attempts</dt>
                <dd className="tabular-nums text-foreground">{row.attempts}</dd>
              </dl>
            </Section>

            <Section label="Payload">
              <pre className="max-h-64 overflow-auto rounded-md border border-border bg-background/70 p-3 text-[11px] text-foreground">
                {safeJson(row.payload)}
              </pre>
            </Section>

            {row.last_error && (
              <Section label="Last error">
                <p className="whitespace-pre-wrap rounded-md border border-destructive/30 bg-destructive/5 p-3 text-[11px] text-destructive">
                  {row.last_error}
                </p>
              </Section>
            )}

            <Section label="HCP response">
              <pre className="max-h-64 overflow-auto rounded-md border border-border bg-background/70 p-3 text-[11px] text-foreground">
                {row.hcp_response ? safeJson(row.hcp_response) : "—"}
              </pre>
            </Section>

            {row.target_hcp_customer_id && (
              <Section label="Related">
                <a
                  href={`/admin/customers?q=${encodeURIComponent(
                    row.target_hcp_customer_id,
                  )}`}
                  className="inline-flex items-center gap-1 text-foreground hover:underline"
                >
                  <ExternalLink size={10} />
                  Look up customer in EHA
                </a>
              </Section>
            )}
          </div>
        </div>

        {/* Action footer */}
        <div className="flex flex-col gap-2 border-t border-border bg-background/40 px-6 py-4">
          {actionError && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-[11px] text-destructive">
              <AlertTriangle size={11} className="mt-0.5 flex-none" />
              <span>{actionError}</span>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {!canCancel && !canRetry && (
              <p className="mr-auto text-[11px] text-muted-foreground">
                {row.status === "completed"
                  ? "Already sent to HCP — no actions available."
                  : row.status === "in_flight"
                    ? "Worker is actively processing this row."
                    : row.status === "cancelled"
                      ? "Already cancelled."
                      : "No actions available for this status."}
              </p>
            )}
            {canCancel && (
              <ConfirmButton
                tone="warning"
                label="Cancel writeback"
                pendingLabel="Cancelling…"
                confirmLabel="Confirm cancel"
                icon={<Ban size={12} />}
                busy={busy}
                confirming={confirming === "cancel"}
                onArm={() => setConfirming("cancel")}
                onCancel={() => setConfirming(null)}
                onConfirm={doCancel}
              />
            )}
            {canRetry && (
              <ConfirmButton
                tone="primary"
                label="Retry writeback"
                pendingLabel="Retrying…"
                confirmLabel="Confirm retry"
                icon={<RotateCcw size={12} />}
                busy={busy}
                confirming={confirming === "retry"}
                onArm={() => setConfirming("retry")}
                onCancel={() => setConfirming(null)}
                onConfirm={doRetry}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// Presentational helpers
// ---------------------------------------------------------------------

function Section({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <section>
      <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </h3>
      {children}
    </section>
  )
}

function ConfirmButton({
  tone,
  label,
  pendingLabel,
  confirmLabel,
  icon,
  busy,
  confirming,
  onArm,
  onCancel,
  onConfirm,
}: {
  tone: "primary" | "warning"
  label: string
  pendingLabel: string
  confirmLabel: string
  icon: React.ReactNode
  busy: boolean
  confirming: boolean
  onArm: () => void
  onCancel: () => void
  onConfirm: () => void
}) {
  const base =
    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[11px] font-semibold transition disabled:opacity-50"
  const solid =
    tone === "primary"
      ? "bg-primary text-primary-foreground hover:bg-primary/90"
      : "bg-warning text-warning-foreground hover:bg-warning/90"
  const soft =
    tone === "primary"
      ? "border border-border bg-background text-foreground hover:bg-muted"
      : "border border-border bg-background text-foreground hover:bg-muted"

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={onArm}
        disabled={busy}
        className={`${base} ${soft}`}
      >
        {icon}
        {label}
      </button>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onCancel}
        disabled={busy}
        className={`${base} ${soft}`}
      >
        Keep as-is
      </button>
      <button
        type="button"
        onClick={onConfirm}
        disabled={busy}
        className={`${base} ${solid}`}
      >
        {busy ? <Loader2 size={12} className="animate-spin" /> : icon}
        {busy ? pendingLabel : confirmLabel}
      </button>
    </div>
  )
}

function KindChip({ kind }: { kind: QueueRow["kind"] }) {
  const tone: Record<QueueRow["kind"], string> = {
    "customer.note": "bg-info/10 text-info",
    "job.note": "bg-info/10 text-info",
    "job.create": "bg-primary/10 text-primary",
    "customer.tag.add": "bg-success/10 text-success",
    "customer.tag.remove": "bg-warning/10 text-warning",
  }
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-mono ${tone[kind]}`}
    >
      {kind}
    </span>
  )
}

function StatusChip({ status }: { status: QueueRow["status"] }) {
  const tone: Record<QueueRow["status"], string> = {
    pending: "bg-warning/10 text-warning",
    in_flight: "bg-info/10 text-info",
    completed: "bg-success/10 text-success",
    failed: "bg-destructive/10 text-destructive",
    cancelled: "bg-muted text-muted-foreground",
  }
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${tone[status]}`}
    >
      {status.replace("_", " ")}
    </span>
  )
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v, null, 2)
  } catch {
    return String(v)
  }
}

function formatAbsolute(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleString()
}
