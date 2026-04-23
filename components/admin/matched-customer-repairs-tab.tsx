"use client"

import { Wrench, Calendar, Package } from "lucide-react"

import type { MatchedCustomerDetail } from "@/lib/admin/matched-customer-types"
import { formatRelativeShort } from "./matched-customer-detail-drawer"

/**
 * Repairs tab — a focused view of jobs that involved parts/components
 * rather than routine service. The filter lives server-side in
 * getMatchedCustomerDetail (heuristic on line-item descriptions);
 * this tab is a renderer only.
 *
 * This view matters for warranty conversations: when a customer calls
 * asking "what did you do to my system last year," the CSR can answer
 * with the actual part list, not just "a service visit."
 */
export function MatchedCustomerRepairsTab({
  detail,
}: {
  detail: MatchedCustomerDetail
}) {
  if (detail.repairs.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-background/40 p-8 text-center">
        <Wrench
          size={18}
          className="mx-auto mb-2 text-muted-foreground"
          aria-hidden="true"
        />
        <p className="text-sm font-semibold text-foreground">
          No repair jobs on record
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Repairs are jobs whose line items mention parts (capacitor,
          motor, filter, etc.). Routine service visits appear under the
          Service tab.
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {detail.repairs.map((job) => {
        const parts = job.line_items.filter((li) => {
          const text = `${li.name ?? ""} ${li.description ?? ""}`.trim()
          return text.length > 0
        })
        return (
          <div
            key={job.hcp_id}
            className="rounded-xl border border-border bg-background/40 p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-foreground">
                    {job.job_type ?? "Repair"}
                  </p>
                  {job.work_status && (
                    <span className="rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {job.work_status.replace(/_/g, " ")}
                    </span>
                  )}
                </div>
                {job.description && (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {job.description}
                  </p>
                )}
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                  {job.scheduled_start && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar size={11} />
                      {new Date(job.scheduled_start).toLocaleDateString(
                        undefined,
                        {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        },
                      )}
                    </span>
                  )}
                  {job.completed_at && (
                    <span className="text-green-400">
                      completed {formatRelativeShort(job.completed_at)}
                    </span>
                  )}
                  <code className="rounded bg-background/80 px-1 text-[10px]">
                    {job.hcp_id}
                  </code>
                </div>
              </div>
              {job.total_amount_cents !== null && (
                <span className="flex-none text-sm font-semibold text-foreground">
                  ${(job.total_amount_cents / 100).toFixed(2)}
                </span>
              )}
            </div>

            <div className="mt-3">
              <h4 className="mb-1 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <Package size={10} />
                Parts &amp; labor
              </h4>
              <ul className="flex flex-col gap-1">
                {parts.map((li, i) => (
                  <li
                    key={i}
                    className="flex items-start justify-between gap-3 rounded border border-border bg-background/60 px-2 py-1.5 text-xs"
                  >
                    <span className="min-w-0 truncate text-foreground">
                      {li.name ?? li.description ?? "(unnamed)"}
                      {li.quantity && li.quantity !== 1 ? (
                        <span className="text-muted-foreground">
                          {" "}
                          × {li.quantity}
                        </span>
                      ) : null}
                    </span>
                    {li.total !== null && li.total !== undefined && (
                      <span className="flex-none text-muted-foreground">
                        ${Number(li.total).toFixed(2)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            {job.notes && (
              <div className="mt-3 rounded-lg border border-border bg-background/60 p-2.5">
                <h4 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  HCP notes
                </h4>
                <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                  {job.notes}
                </p>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
