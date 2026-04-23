"use client"

import { useMemo } from "react"
import type { PreorderRow } from "@/lib/admin/preorder-types"
import { PREORDER_STATUS_LABEL } from "./preorder-filters"

type Props = {
  rows: PreorderRow[]
  onRowClick: (row: PreorderRow) => void
}

/**
 * Dense table view for preorders. Mirrors the visual language of
 * <AdminUserTable> (same card shell, same row hover behavior) so the
 * admin console reads as one surface. Click a row to open the drawer.
 *
 * Intentionally no sorting controls: the server action returns rows
 * sorted DESC by created_at, which is the overwhelmingly most useful
 * order for operational triage (newest thing on top). If sorting needs
 * arise later, add a client-side sort header without changing the
 * server action.
 */
export function PreorderTable({ rows, onRowClick }: Props) {
  const fmt = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    [],
  )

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
    <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-secondary/40 border-b border-border/60">
            <tr className="text-left">
              <Th>Customer</Th>
              <Th>Location</Th>
              <Th>Status</Th>
              <Th>Assignee</Th>
              <Th>Amount</Th>
              <Th>Created</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                onClick={() => onRowClick(r)}
                className="border-b border-border/30 last:border-b-0 hover:bg-secondary/30 cursor-pointer transition-colors"
              >
                <td className="px-3 py-2.5 align-top">
                  <div className="font-semibold text-foreground truncate max-w-[220px]">
                    {r.full_name || "—"}
                  </div>
                  <div className="text-muted-foreground truncate max-w-[220px]">
                    {r.email}
                  </div>
                  {r.phone && (
                    <div className="text-muted-foreground truncate max-w-[220px]">
                      {r.phone}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2.5 align-top">
                  {r.city || r.state ? (
                    <div className="text-foreground truncate max-w-[180px]">
                      {[r.city, r.state].filter(Boolean).join(", ")}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                  {r.zip && (
                    <div className="text-muted-foreground">{r.zip}</div>
                  )}
                </td>
                <td className="px-3 py-2.5 align-top">
                  <StatusBadge status={r.status} />
                  {r.source === "in_app_upgrade" && (
                    <div className="mt-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Upgrade
                    </div>
                  )}
                </td>
                <td className="px-3 py-2.5 align-top">
                  {r.assigned_to_name || r.assigned_to_email ? (
                    <div className="text-foreground truncate max-w-[160px]">
                      {r.assigned_to_name ?? r.assigned_to_email}
                    </div>
                  ) : (
                    <span className="text-muted-foreground italic">Unassigned</span>
                  )}
                  {r.install_target_start && (
                    <div className="mt-0.5 text-[10px] text-muted-foreground truncate max-w-[160px]">
                      Install:{" "}
                      {fmt.format(new Date(r.install_target_start))}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2.5 align-top whitespace-nowrap">
                  <span className="font-semibold text-foreground">
                    ${(r.amount_cents / 100).toFixed(0)}
                  </span>
                </td>
                <td className="px-3 py-2.5 align-top whitespace-nowrap text-muted-foreground">
                  {r.created_at ? fmt.format(new Date(r.created_at)) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </th>
  )
}

/**
 * Tone-mapped status pill. Reuses the same color slots the Dashboard
 * recent-preorders card uses, so badges render identically across
 * every admin surface.
 */
export function StatusBadge({ status }: { status: string }) {
  let cls = "inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider "
  switch (status) {
    case "paid":
      cls += "bg-[var(--elevate-green)]/15 text-[var(--elevate-green)]"
      break
    case "fulfilled":
      cls += "bg-[var(--elevate-green)]/25 text-[var(--elevate-green)]"
      break
    case "invoiced":
    case "pending":
      cls += "bg-primary/15 text-primary"
      break
    case "pending_payment":
      cls += "bg-[var(--elevate-gold)]/20 text-[var(--elevate-gold)]"
      break
    case "payment_failed":
      cls += "bg-destructive/15 text-destructive"
      break
    case "refunded":
    case "cancelled":
      cls += "bg-secondary text-muted-foreground"
      break
    default:
      cls += "bg-secondary text-muted-foreground"
  }
  return <span className={cls}>{PREORDER_STATUS_LABEL[status] ?? status}</span>
}
