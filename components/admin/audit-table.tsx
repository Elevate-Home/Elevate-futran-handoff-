"use client"

import { ChevronLeft, ChevronRight, Inbox } from "lucide-react"
import {
  AUDIT_ENTITY_LABELS,
  type AuditFeedRow,
} from "@/lib/admin/audit-types"
import type { AuditFeedRowWithActor } from "@/app/actions/admin-audit"

/**
 * Read-only audit feed table. Each row is one event from one of the
 * underlying *_audit tables, normalized through admin_audit_feed.
 *
 * Columns:
 *   - When        relative time + tooltip with absolute
 *   - Type        entity_type chip
 *   - Action      verb (insert/update/delete/publish/...) — short
 *   - Actor       email or "system" if null
 *   - Summary     condensed diff (top 3 changed keys)
 *
 * Click row → opens detail drawer.
 */
export function AuditTable({
  rows,
  total,
  page,
  pageCount,
  onPage,
  onSelect,
  isLoading,
}: {
  rows: AuditFeedRowWithActor[]
  total: number
  page: number
  pageCount: number
  onPage: (page: number) => void
  onSelect: (row: AuditFeedRowWithActor) => void
  isLoading: boolean
}) {
  return (
    <div className="rounded-xl border border-border/60 bg-card/40 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border/60 bg-muted/30 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="px-3 py-2 font-medium">When</th>
              <th className="px-3 py-2 font-medium">Type</th>
              <th className="px-3 py-2 font-medium">Action</th>
              <th className="px-3 py-2 font-medium">Actor</th>
              <th className="px-3 py-2 font-medium">Summary</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !isLoading && (
              <tr>
                <td colSpan={5} className="px-3 py-12 text-center text-sm text-muted-foreground">
                  <Inbox className="mx-auto mb-2 h-6 w-6 opacity-50" />
                  No audit events match the current filters.
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr
                key={`${row.entity_type}-${row.id}`}
                onClick={() => onSelect(row)}
                className="cursor-pointer border-b border-border/40 transition hover:bg-muted/30"
              >
                <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">
                  <span title={row.created_at}>{formatRelative(row.created_at)}</span>
                </td>
                <td className="px-3 py-2">
                  <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                    {AUDIT_ENTITY_LABELS[row.entity_type] ?? row.entity_type}
                  </span>
                </td>
                <td className="px-3 py-2 font-mono text-xs text-foreground">
                  {row.action}
                </td>
                <td className="px-3 py-2 text-xs text-foreground">
                  {row.actor_email ?? <span className="italic text-muted-foreground">system</span>}
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground max-w-[420px] truncate">
                  {summarizeChanges(row)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between border-t border-border/60 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
        <div>
          {total === 0
            ? "0 results"
            : `Page ${page} of ${pageCount} \u00b7 ${total} total`}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPage(Math.max(1, page - 1))}
            disabled={page <= 1 || isLoading}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 transition hover:bg-muted disabled:opacity-40"
            aria-label="Previous page"
          >
            <ChevronLeft size={12} />
            Prev
          </button>
          <button
            type="button"
            onClick={() => onPage(Math.min(pageCount, page + 1))}
            disabled={page >= pageCount || isLoading}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 transition hover:bg-muted disabled:opacity-40"
            aria-label="Next page"
          >
            Next
            <ChevronRight size={12} />
          </button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatRelative(iso: string): string {
  const then = new Date(iso).getTime()
  const now = Date.now()
  const diffSec = Math.max(0, Math.floor((now - then) / 1000))
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 30) return `${diffDay}d ago`
  return new Date(iso).toLocaleDateString()
}

// Compact one-line summary from the changes jsonb. We surface the
// note first if present, otherwise the top changed keys. Keeps the
// table readable; the drawer shows the full diff.
function summarizeChanges(row: Pick<AuditFeedRow, "changes" | "note">): string {
  if (row.note && row.note.trim()) return row.note.trim()
  const changes = row.changes ?? {}
  const keys = Object.keys(changes)
  if (keys.length === 0) return "—"
  const top = keys.slice(0, 3).join(", ")
  return keys.length > 3 ? `${top}, +${keys.length - 3} more` : top
}
