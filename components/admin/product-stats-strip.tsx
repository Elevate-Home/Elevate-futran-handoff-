import type { ProductStats } from "@/lib/admin/product-types"
import {
  Package,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Sparkles,
  DollarSign,
} from "lucide-react"

/**
 * 6-tile KPI strip for /admin/store. Deliberately matches the visual
 * language of <PreorderStatsStrip> so both admin sections read as one
 * cohesive surface.
 *
 * Picks the six metrics an operator actually uses to triage the
 * catalog: total, active count, low stock (needs reordering),
 * out-of-stock (currently lost sales), premium count (membership
 * gate), and total inventory retail value.
 */
export function ProductStatsStrip({ stats }: { stats: ProductStats | null }) {
  if (!stats) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
        Could not load product stats. Try the Refresh button.
      </div>
    )
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      <Tile
        icon={<Package size={16} />}
        label="Total"
        value={stats.total}
        footer={`${stats.inactive} inactive`}
        tone="neutral"
      />
      <Tile
        icon={<CheckCircle2 size={16} />}
        label="Active"
        value={stats.active}
        footer={stats.active === 0 ? "—" : "Selling now"}
        tone="success"
      />
      <Tile
        icon={<AlertTriangle size={16} />}
        label="Low stock"
        value={stats.lowStock}
        footer={stats.lowStock === 0 ? "All stocked" : "Reorder soon"}
        tone={stats.lowStock > 0 ? "warn" : "neutral"}
      />
      <Tile
        icon={<XCircle size={16} />}
        label="Out of stock"
        value={stats.outOfStock}
        footer={stats.outOfStock === 0 ? "—" : "Losing sales"}
        tone={stats.outOfStock > 0 ? "destructive" : "neutral"}
      />
      <Tile
        icon={<Sparkles size={16} />}
        label="Premium"
        value={stats.premiumCount}
        footer={stats.premiumCount === 0 ? "—" : "Members only"}
        tone="primary"
      />
      <Tile
        icon={<DollarSign size={16} />}
        label="Inventory value"
        value={formatDollars(stats.inventoryValueCents)}
        footer="At retail"
        tone="neutral"
      />
    </div>
  )
}

type Tone = "neutral" | "primary" | "success" | "warn" | "destructive"

function Tile({
  icon,
  label,
  value,
  footer,
  tone,
}: {
  icon: React.ReactNode
  label: string
  value: number | string
  footer: string
  tone: Tone
}) {
  const toneClass =
    tone === "primary"
      ? "text-primary"
      : tone === "success"
        ? "text-[var(--elevate-green)]"
        : tone === "warn"
          ? "text-[var(--elevate-gold)]"
          : tone === "destructive"
            ? "text-destructive"
            : "text-foreground"

  return (
    <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm p-4">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        <span className={toneClass} aria-hidden="true">
          {icon}
        </span>
      </div>
      <div className={`mt-2 text-xl font-bold leading-none ${toneClass}`}>
        {value}
      </div>
      <div className="mt-1.5 text-[11px] text-muted-foreground truncate">
        {footer}
      </div>
    </div>
  )
}

function formatDollars(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`
}
