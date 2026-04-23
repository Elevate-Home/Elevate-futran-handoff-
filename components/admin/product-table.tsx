"use client"

import { Star, Sparkles, EyeOff } from "lucide-react"
import {
  PRODUCT_CATEGORY_LABEL,
  type ProductRow,
} from "@/lib/admin/product-types"

type Props = {
  rows: ProductRow[]
  onRowClick: (row: ProductRow) => void
}

/**
 * Dense product table. Click a row to open the 9-tab detail drawer.
 * Columns intentionally mirror <PreorderTable> layout and styling so
 * the admin console reads as one surface.
 *
 * Hero image is rendered inline at 40x40 so the admin can scan the
 * catalog visually. If no image is set (common during stocking) we
 * fall back to a subtle placeholder block rather than a broken-image
 * icon.
 */
export function ProductTable({ rows, onRowClick }: Props) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm p-10 text-center">
        <p className="text-sm text-muted-foreground">
          No products match your current filters.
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
              <Th>Product</Th>
              <Th>Category</Th>
              <Th>Price</Th>
              <Th>Inventory</Th>
              <Th>Access</Th>
              <Th>Merchandising</Th>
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
                  <div className="flex items-start gap-2.5">
                    <HeroThumb url={r.image_url} alt={r.name} />
                    <div className="min-w-0">
                      <div className="font-semibold text-foreground truncate max-w-[240px]">
                        {r.name}
                      </div>
                      <div className="text-muted-foreground truncate max-w-[240px] text-[11px]">
                        {r.sku ? `SKU ${r.sku}` : r.slug}
                      </div>
                      {!r.is_active && (
                        <div className="mt-1 inline-flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                          <EyeOff size={9} />
                          Inactive
                        </div>
                      )}
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5 align-top">
                  <span className="text-foreground">
                    {PRODUCT_CATEGORY_LABEL[r.category]}
                  </span>
                </td>
                <td className="px-3 py-2.5 align-top whitespace-nowrap">
                  <div className="font-semibold text-foreground">
                    {formatCents(r.price_cents)}
                  </div>
                  {r.compare_at_price_cents &&
                    r.compare_at_price_cents > r.price_cents && (
                      <div className="text-muted-foreground line-through text-[10px]">
                        {formatCents(r.compare_at_price_cents)}
                      </div>
                    )}
                </td>
                <td className="px-3 py-2.5 align-top whitespace-nowrap">
                  {r.track_inventory ? (
                    <InventoryBadge
                      count={r.inventory_count}
                      threshold={r.low_stock_threshold}
                    />
                  ) : (
                    <span className="text-muted-foreground italic text-[11px]">
                      Untracked
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5 align-top">
                  {r.is_premium ? (
                    <span className="inline-flex items-center gap-1 text-primary text-[10px] font-semibold uppercase tracking-wider">
                      <Sparkles size={10} />
                      Premium
                    </span>
                  ) : (
                    <span className="text-muted-foreground text-[10px] font-semibold uppercase tracking-wider">
                      Standard
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5 align-top">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {r.is_featured && (
                      <span className="inline-flex items-center gap-0.5 text-[var(--elevate-gold)] text-[10px] font-semibold uppercase tracking-wider">
                        <Star size={10} />
                        Featured
                      </span>
                    )}
                    {r.badge_text && (
                      <span
                        className="inline-block px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wider"
                        style={{
                          backgroundColor: `${r.badge_color ?? "var(--primary)"}22`,
                          color: r.badge_color ?? "var(--primary)",
                        }}
                      >
                        {r.badge_text}
                      </span>
                    )}
                    <span className="text-muted-foreground text-[10px]">
                      #{r.display_order}
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function HeroThumb({ url, alt }: { url: string | null; alt: string }) {
  if (!url) {
    return (
      <div
        className="w-10 h-10 rounded-md bg-secondary/60 border border-border/60 flex items-center justify-center text-muted-foreground text-[9px] font-semibold uppercase tracking-wider shrink-0"
        aria-hidden="true"
      >
        No img
      </div>
    )
  }
  // Plain <img> rather than next/image because product image_url can
  // come from arbitrary hosts and we don't want to maintain an allow
  // list in next.config. Size is fixed so CLS isn't an issue.
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={url || "/placeholder.svg"}
      alt={alt}
      className="w-10 h-10 rounded-md object-cover border border-border/60 shrink-0 bg-secondary/40"
      loading="lazy"
    />
  )
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </th>
  )
}

function InventoryBadge({
  count,
  threshold,
}: {
  count: number
  threshold: number
}) {
  let cls =
    "inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider "
  let label: string
  if (count === 0) {
    cls += "bg-destructive/15 text-destructive"
    label = "Out"
  } else if (count <= threshold) {
    cls += "bg-[var(--elevate-gold)]/20 text-[var(--elevate-gold)]"
    label = `Low (${count})`
  } else {
    cls += "bg-[var(--elevate-green)]/15 text-[var(--elevate-green)]"
    label = `${count} in stock`
  }
  return <span className={cls}>{label}</span>
}

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`
}
