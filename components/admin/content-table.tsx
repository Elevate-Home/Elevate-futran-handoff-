"use client"

import { Layers } from "lucide-react"
import {
  effectiveContentStatus,
  formatContentBlockType,
  type ContentBlockRow,
} from "@/lib/admin/content-types"

/**
 * List view for /admin/content. Clicking a row opens the detail
 * drawer. Empty state matches <ProductTable> and <PreorderTable>
 * so the admin suite has one visual voice.
 */
export function ContentTable({
  rows,
  onRowClick,
}: {
  rows: ContentBlockRow[]
  onRowClick: (row: ContentBlockRow) => void
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm p-10 text-center text-xs text-muted-foreground">
        <Layers size={20} className="mx-auto mb-2 opacity-50" aria-hidden="true" />
        No content blocks match these filters.
      </div>
    )
  }

  const now = new Date()

  return (
    <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm overflow-hidden">
      {/* Desktop table */}
      <div className="hidden md:block">
        <table className="w-full text-sm">
          <thead className="bg-background/40 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="text-left px-4 py-2.5">Title</th>
              <th className="text-left px-4 py-2.5">Type</th>
              <th className="text-left px-4 py-2.5">Status</th>
              <th className="text-left px-4 py-2.5">Tier</th>
              <th className="text-left px-4 py-2.5">Window</th>
              <th className="text-left px-4 py-2.5">Updated</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const eff = effectiveContentStatus(row, now)
              return (
                <tr
                  key={row.id}
                  onClick={() => onRowClick(row)}
                  className="border-t border-border/40 hover:bg-secondary/40 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3">
                    <div className="font-semibold text-foreground truncate max-w-[260px]">
                      {row.title || "(untitled)"}
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate max-w-[260px]">
                      {row.slug}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-foreground">
                    {formatContentBlockType(row.type)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={eff} />
                  </td>
                  <td className="px-4 py-3 text-xs capitalize text-foreground">
                    {row.target_tier}
                  </td>
                  <td className="px-4 py-3 text-[11px] text-muted-foreground">
                    {formatWindow(row.publish_at, row.unpublish_at)}
                  </td>
                  <td className="px-4 py-3 text-[11px] text-muted-foreground whitespace-nowrap">
                    {new Date(row.updated_at).toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="md:hidden divide-y divide-border/40">
        {rows.map((row) => {
          const eff = effectiveContentStatus(row, now)
          return (
            <button
              key={row.id}
              type="button"
              onClick={() => onRowClick(row)}
              className="w-full text-left p-4 hover:bg-secondary/40 transition-colors"
            >
              <div className="flex items-start justify-between gap-3 mb-1">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-foreground truncate">
                    {row.title || "(untitled)"}
                  </div>
                  <div className="text-[11px] text-muted-foreground truncate">
                    {row.slug}
                  </div>
                </div>
                <StatusBadge status={eff} />
              </div>
              <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                <span>{formatContentBlockType(row.type)}</span>
                <span className="capitalize">Tier: {row.target_tier}</span>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function StatusBadge({
  status,
}: {
  status: "draft" | "scheduled" | "live" | "archived"
}) {
  const map: Record<typeof status, string> = {
    live: "bg-[var(--elevate-green)]/15 text-[var(--elevate-green)] border-[var(--elevate-green)]/30",
    scheduled: "bg-primary/15 text-primary border-primary/30",
    draft: "bg-secondary text-muted-foreground border-border/60",
    archived: "bg-muted text-muted-foreground border-border/60 line-through",
  }
  return (
    <span
      className={
        "inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wider " +
        map[status]
      }
    >
      {status}
    </span>
  )
}

function formatWindow(publishAt: string | null, unpublishAt: string | null): string {
  if (!publishAt && !unpublishAt) return "—"
  const fmt = (s: string) =>
    new Date(s).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })
  if (publishAt && unpublishAt) return `${fmt(publishAt)} → ${fmt(unpublishAt)}`
  if (publishAt) return `from ${fmt(publishAt)}`
  return `until ${fmt(unpublishAt!)}`
}
