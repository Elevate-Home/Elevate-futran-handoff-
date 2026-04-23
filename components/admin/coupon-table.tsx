"use client"

import { useMemo } from "react"
import { Layers, Lock, CalendarX } from "lucide-react"
import {
  COUPON_DISCOUNT_TYPE_LABEL,
  type CouponRow,
} from "@/lib/admin/coupon-types"

type Props = {
  rows: CouponRow[]
  onRowClick: (row: CouponRow) => void
}

export function CouponTable({ rows, onRowClick }: Props) {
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
          No coupons match your current filters.
        </p>
      </div>
    )
  }

  const now = Date.now()

  return (
    <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-secondary/40 border-b border-border/60">
            <tr className="text-left">
              <Th>Code</Th>
              <Th>Discount</Th>
              <Th>Targeting</Th>
              <Th>Window</Th>
              <Th>Usage</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const expired =
                r.expires_at != null && new Date(r.expires_at).getTime() < now
              return (
                <tr
                  key={r.id}
                  onClick={() => onRowClick(r)}
                  className="border-b border-border/30 last:border-b-0 hover:bg-secondary/30 cursor-pointer transition-colors"
                >
                  <td className="px-3 py-2.5 align-top">
                    <div className="font-mono font-semibold text-foreground truncate max-w-[180px]">
                      {r.code}
                    </div>
                    <div className="text-muted-foreground truncate max-w-[180px] text-[11px]">
                      {r.title}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 align-top whitespace-nowrap">
                    <div className="font-semibold text-foreground">
                      {renderDiscount(r)}
                    </div>
                    <div className="text-muted-foreground text-[10px] font-semibold uppercase tracking-wider">
                      {COUPON_DISCOUNT_TYPE_LABEL[r.discount_type]}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 align-top">
                    {r.applies_to === "all" ? (
                      <span className="text-foreground">All products</span>
                    ) : r.applies_to === "categories" ? (
                      <div className="text-foreground truncate max-w-[160px]">
                        {r.category_filters.length} categor
                        {r.category_filters.length === 1 ? "y" : "ies"}
                      </div>
                    ) : (
                      <div className="text-foreground truncate max-w-[160px]">
                        {r.product_ids.length} product
                        {r.product_ids.length === 1 ? "" : "s"}
                      </div>
                    )}
                    {r.min_subtotal_cents > 0 && (
                      <div className="text-muted-foreground text-[10px]">
                        Min ${(r.min_subtotal_cents / 100).toFixed(0)}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 align-top whitespace-nowrap">
                    <div className="text-foreground">
                      {r.starts_at ? fmt.format(new Date(r.starts_at)) : "Always"}
                    </div>
                    <div className="text-muted-foreground text-[10px]">
                      {r.expires_at
                        ? `→ ${fmt.format(new Date(r.expires_at))}`
                        : "→ Never"}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 align-top whitespace-nowrap">
                    <div className="text-foreground font-semibold">
                      {r.redemption_count}
                      {r.max_uses_total ? ` / ${r.max_uses_total}` : ""}
                    </div>
                    {r.total_discount_applied_cents > 0 && (
                      <div className="text-muted-foreground text-[10px]">
                        -${(r.total_discount_applied_cents / 100).toFixed(0)}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 align-top">
                    <StatusChip row={r} expired={expired} />
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {r.is_exclusive ? (
                        <span className="inline-flex items-center gap-0.5 text-[var(--elevate-gold)] text-[10px] font-semibold uppercase tracking-wider">
                          <Lock size={9} />
                          Exclusive
                        </span>
                      ) : (
                        r.stackable && (
                          <span className="inline-flex items-center gap-0.5 text-primary text-[10px] font-semibold uppercase tracking-wider">
                            <Layers size={9} />
                            Stackable
                          </span>
                        )
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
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

function renderDiscount(r: CouponRow): string {
  if (r.discount_display_text) return r.discount_display_text
  switch (r.discount_type) {
    case "percent":
      return `${(r.discount_value / 100).toFixed(0)}% off`
    case "flat":
      return `$${(r.discount_value / 100).toFixed(0)} off`
    case "free_service":
      return "Free service"
  }
}

function StatusChip({ row, expired }: { row: CouponRow; expired: boolean }) {
  let cls =
    "inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider "
  let label: string
  if (expired) {
    cls += "bg-secondary text-muted-foreground"
    label = "Expired"
  } else if (!row.is_active) {
    cls += "bg-secondary text-muted-foreground"
    label = "Inactive"
  } else {
    cls += "bg-[var(--elevate-green)]/15 text-[var(--elevate-green)]"
    label = "Active"
  }
  return (
    <span className={cls}>
      {expired && (
        <CalendarX size={8} className="inline-block mr-0.5 -mt-0.5" />
      )}
      {label}
    </span>
  )
}
