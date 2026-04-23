import type { CouponStats } from "@/lib/admin/coupon-types"
import {
  TicketPercent,
  CheckCircle2,
  Clock,
  CalendarX,
  Flame,
  TrendingDown,
} from "lucide-react"

/**
 * 6-tile KPI strip for /admin/coupons. Same visual language as the
 * product and preorder strips.
 *
 * "Discount applied" is the single most valuable metric at a glance
 * (am I losing more to coupons than they're earning in uplift?) so
 * it gets the most prominent slot on the right.
 */
export function CouponStatsStrip({ stats }: { stats: CouponStats | null }) {
  if (!stats) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
        Could not load coupon stats. Try the Refresh button.
      </div>
    )
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      <Tile
        icon={<TicketPercent size={16} />}
        label="Total"
        value={stats.total}
        footer={`${stats.inactive} inactive`}
        tone="neutral"
      />
      <Tile
        icon={<CheckCircle2 size={16} />}
        label="Active"
        value={stats.active}
        footer={stats.active === 0 ? "—" : "Running now"}
        tone="success"
      />
      <Tile
        icon={<Clock size={16} />}
        label="Expiring"
        value={stats.expiringSoon}
        footer={stats.expiringSoon === 0 ? "—" : "Next 30 days"}
        tone={stats.expiringSoon > 0 ? "warn" : "neutral"}
      />
      <Tile
        icon={<CalendarX size={16} />}
        label="Expired"
        value={stats.expired}
        footer={stats.expired === 0 ? "—" : "Past end date"}
        tone="neutral"
      />
      <Tile
        icon={<Flame size={16} />}
        label="Redemptions"
        value={stats.totalRedemptions}
        footer={
          stats.exclusiveCount > 0
            ? `${stats.exclusiveCount} exclusive`
            : "Lifetime"
        }
        tone="primary"
      />
      <Tile
        icon={<TrendingDown size={16} />}
        label="Discount applied"
        value={formatDollars(stats.totalDiscountAppliedCents)}
        footer="Lifetime"
        tone="neutral"
      />
    </div>
  )
}

type Tone = "neutral" | "primary" | "success" | "warn"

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
