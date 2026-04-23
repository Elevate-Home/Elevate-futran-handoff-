import type { PreorderStats } from "@/lib/admin/preorder-types"
import {
  ClipboardList,
  CreditCard,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  DollarSign,
} from "lucide-react"

/**
 * Compact 6-tile KPI strip that anchors the top of /admin/preorders.
 *
 * Deliberately smaller and visually quieter than the Dashboard KPI
 * cards because this view's job is to jump into detail fast -- the
 * strip is context, not the main attraction. Same card styling as
 * the Dashboard though, so everything reads as one design system.
 */
export function PreorderStatsStrip({ stats }: { stats: PreorderStats | null }) {
  if (!stats) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
        Could not load preorder stats. Try the Refresh button.
      </div>
    )
  }

  const paid = stats.byStatus.paid ?? 0
  const fulfilled = stats.byStatus.fulfilled ?? 0
  const invoiced = stats.byStatus.invoiced ?? 0
  const pendingPayment = stats.byStatus.pending_payment ?? 0
  const paymentFailed = stats.byStatus.payment_failed ?? 0
  const cancelled = stats.byStatus.cancelled ?? 0
  const refunded = stats.byStatus.refunded ?? 0

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      <Tile
        icon={<ClipboardList size={16} />}
        label="Total"
        value={stats.total}
        footer={`${stats.last7Days} this week`}
        tone="neutral"
      />
      <Tile
        icon={<CreditCard size={16} />}
        label="Paid"
        value={paid}
        footer={paid === 0 ? "—" : formatDollars(stats.collectedCents)}
        tone="primary"
      />
      <Tile
        icon={<CheckCircle2 size={16} />}
        label="Fulfilled"
        value={fulfilled}
        footer={fulfilled === 0 ? "—" : "Installed"}
        tone="success"
      />
      <Tile
        icon={<ClipboardList size={16} />}
        label="Invoiced"
        value={invoiced}
        footer={invoiced === 0 ? "—" : "HCP sent"}
        tone="primary"
      />
      <Tile
        icon={<AlertTriangle size={16} />}
        label="Needs attention"
        value={stats.awaitingActionCount}
        footer={
          pendingPayment + paymentFailed > 0
            ? `${pendingPayment + paymentFailed} payment issue${
                pendingPayment + paymentFailed === 1 ? "" : "s"
              }`
            : "All clear"
        }
        tone={stats.awaitingActionCount > 0 ? "warn" : "neutral"}
      />
      <Tile
        icon={<DollarSign size={16} />}
        label="Revenue"
        value={formatDollars(stats.revenueCents)}
        footer={
          refunded > 0 || cancelled > 0
            ? `−${formatDollars(stats.refundedCents)} refunded`
            : `${stats.last30Days} last 30d`
        }
        tone="neutral"
        icon2={<TrendingUp size={12} />}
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
  icon2,
}: {
  icon: React.ReactNode
  label: string
  value: number | string
  footer: string
  tone: Tone
  icon2?: React.ReactNode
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
        <span className={`${toneClass}`} aria-hidden="true">
          {icon}
        </span>
      </div>
      <div className={`mt-2 text-xl font-bold leading-none ${toneClass}`}>
        {value}
      </div>
      <div className="mt-1.5 flex items-center gap-1 text-[11px] text-muted-foreground">
        {icon2 && <span aria-hidden="true">{icon2}</span>}
        <span className="truncate">{footer}</span>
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
