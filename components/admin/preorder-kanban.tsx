"use client"

import { useMemo } from "react"
import type { PreorderRow } from "@/lib/admin/preorder-types"
import {
  PREORDER_STATUS_ORDER,
  PREORDER_STATUS_LABEL,
} from "./preorder-filters"

type Props = {
  rows: PreorderRow[]
  onCardClick: (row: PreorderRow) => void
}

/**
 * Horizontally-scrolling kanban board of preorders.
 *
 * Phase 2 is click-to-open, not drag-to-move: a real DnD experience
 * would need optimistic updates, hit-test scaffolding, and a mobile
 * fallback, and that's more scope than the pipeline view needs today.
 * Status transitions happen from the detail drawer, which is the
 * right canonical place for them anyway (they often come with notes,
 * dates, or assignee changes bundled in).
 */
export function PreorderKanban({ rows, onCardClick }: Props) {
  const fmt = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
      }),
    [],
  )

  const columns = useMemo(() => {
    const grouped = new Map<string, PreorderRow[]>()
    for (const s of PREORDER_STATUS_ORDER) grouped.set(s, [])
    for (const r of rows) {
      if (grouped.has(r.status)) {
        grouped.get(r.status)!.push(r)
      } else {
        // Legacy "pending" rows still appear somewhere.
        const bucket = grouped.get("pending_payment") ?? []
        bucket.push(r)
        grouped.set("pending_payment", bucket)
      }
    }
    return Array.from(grouped.entries())
  }, [rows])

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm p-10 text-center">
        <p className="text-sm text-muted-foreground">
          No preorders match your current filters.
        </p>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto pb-3 -mx-4 px-4">
      <div className="flex gap-3 min-w-max">
        {columns.map(([status, items]) => (
          <section
            key={status}
            aria-label={`${PREORDER_STATUS_LABEL[status] ?? status} column`}
            className="w-72 shrink-0 rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm p-3 flex flex-col"
          >
            <header className="flex items-center justify-between mb-2.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-foreground">
                {PREORDER_STATUS_LABEL[status] ?? status}
              </h3>
              <span className="text-[10px] font-bold text-muted-foreground bg-secondary/60 px-1.5 py-0.5 rounded">
                {items.length}
              </span>
            </header>
            <div className="flex flex-col gap-2 max-h-[640px] overflow-y-auto pr-1">
              {items.length === 0 ? (
                <p className="text-[11px] text-muted-foreground italic py-2">
                  None in this column.
                </p>
              ) : (
                items.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onCardClick(r)}
                    className="text-left rounded-lg border border-border/60 bg-background p-2.5 hover:border-primary/50 hover:bg-secondary/30 transition-colors"
                  >
                    <div className="text-xs font-semibold text-foreground truncate">
                      {r.full_name || r.email}
                    </div>
                    <div className="text-[10px] text-muted-foreground truncate mt-0.5">
                      {r.email}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-muted-foreground truncate">
                        {r.city || r.state
                          ? [r.city, r.state].filter(Boolean).join(", ")
                          : "—"}
                      </span>
                      <span className="text-[10px] font-bold text-foreground">
                        ${(r.amount_cents / 100).toFixed(0)}
                      </span>
                    </div>
                    {(r.assigned_to_name || r.install_target_start) && (
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        {r.assigned_to_name && (
                          <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                            {r.assigned_to_name}
                          </span>
                        )}
                        {r.install_target_start && (
                          <span className="text-[9px] text-muted-foreground shrink-0">
                            {fmt.format(new Date(r.install_target_start))}
                          </span>
                        )}
                      </div>
                    )}
                    {r.tags.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {r.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-secondary text-muted-foreground"
                          >
                            {tag}
                          </span>
                        ))}
                        {r.tags.length > 3 && (
                          <span className="text-[9px] text-muted-foreground">
                            +{r.tags.length - 3}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                ))
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
