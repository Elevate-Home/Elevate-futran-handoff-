"use client"

import { useState } from "react"
import { ChevronRight } from "lucide-react"
import type { QueueRow } from "@/lib/hcp/writeback"
import { HcpWritebackDetailSheet } from "./hcp-writeback-detail-sheet"

/**
 * Flat table of write-back queue rows. Clicking a row opens the
 * detail sheet where payload, error, timing, and cancel/retry actions
 * live. The table itself stays scannable — no inline expand.
 */
export function HcpWritebackQueueTable({
  rows,
  onMutated,
}: {
  rows: QueueRow[]
  /** Called after a successful cancel / retry so the page reloads. */
  onMutated: () => void
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const openRow = openId ? rows.find((r) => r.id === openId) ?? null : null

  return (
    <>
      <div className="overflow-hidden rounded-lg border border-border bg-background/40">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/40 text-[10px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Kind</th>
                <th className="px-3 py-2">Customer</th>
                <th className="px-3 py-2">Job</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Attempts</th>
                <th className="px-3 py-2">Enqueued</th>
                <th className="w-8 px-3 py-2" aria-label="Open detail" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <QueueTableRow
                  key={row.id}
                  row={row}
                  onOpen={() => setOpenId(row.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {openRow && (
        <HcpWritebackDetailSheet
          row={openRow}
          onClose={() => setOpenId(null)}
          onMutated={onMutated}
        />
      )}
    </>
  )
}

function QueueTableRow({
  row,
  onOpen,
}: {
  row: QueueRow
  onOpen: () => void
}) {
  return (
    <tr
      className="cursor-pointer border-t border-border transition hover:bg-muted/30"
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onOpen()
        }
      }}
    >
      <td className="px-3 py-2 align-top">
        <KindChip kind={row.kind} />
      </td>
      <td className="px-3 py-2 align-top font-mono text-[11px] text-foreground">
        {row.target_hcp_customer_id ?? "—"}
      </td>
      <td className="px-3 py-2 align-top font-mono text-[11px] text-muted-foreground">
        {row.target_hcp_job_id ?? "—"}
      </td>
      <td className="px-3 py-2 align-top">
        <StatusChip status={row.status} />
      </td>
      <td className="px-3 py-2 align-top tabular-nums text-muted-foreground">
        {row.attempts}
      </td>
      <td className="px-3 py-2 align-top tabular-nums text-muted-foreground">
        {formatRelative(row.enqueued_at)}
      </td>
      <td className="px-3 py-2 align-top text-muted-foreground">
        <ChevronRight size={12} aria-hidden="true" />
      </td>
    </tr>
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
      className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-mono ${tone[kind]}`}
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

function formatRelative(iso: string): string {
  const d = new Date(iso)
  const diffMs = Date.now() - d.getTime()
  const sec = Math.round(diffMs / 1000)
  if (sec < 60) return `${sec}s ago`
  const min = Math.round(sec / 60)
  if (min < 60) return `${min}m ago`
  const hr = Math.round(min / 60)
  if (hr < 24) return `${hr}h ago`
  const day = Math.round(hr / 24)
  if (day < 30) return `${day}d ago`
  return d.toLocaleDateString()
}
