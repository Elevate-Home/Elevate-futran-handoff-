"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTransition } from "react"
import type {
  AdminDashboardStats,
  AdminDashboardAlert,
} from "@/app/actions/admin"
import { normalizeTier, formatTierLabelShort } from "@/lib/tier-label"
import {
  Users,
  UserCheck,
  Crown,
  Briefcase,
  ShieldCheck,
  ClipboardList,
  ClipboardCheck,
  DollarSign,
  Ticket,
  AlertCircle,
  UserPlus,
  Plus,
  ShoppingBag,
  Download,
  Megaphone,
  CheckCircle2,
  AlertTriangle,
  Info,
  ArrowRight,
} from "lucide-react"

type Props = {
  stats: AdminDashboardStats
}

/**
 * The /admin landing page — an operations overview.
 *
 * Sources:
 *   - KPI counts:        derived from users + preorders + error_logs
 *   - Recent signups:    public.users (top 5 by created_at)
 *   - Recent preorders:  public.preorders (top 5 by created_at)
 *   - Alerts:            computed server-side in getAdminDashboardStats
 *
 * Sections that don't exist yet (Low-Stock IAQ, Coupon Approvals, Recent
 * Content Edits) are intentionally omitted — their tables don't ship
 * until later phases, and the plan rejected "coming soon" placeholders.
 * The grid will naturally grow as each backing table lands.
 */
export function DashboardOverview({ stats }: Props) {
  const { counts, revenueCents, couponsRedeemed, recentSignups, recentPreorders, alerts } = stats
  const paidOrVip = counts.paid + counts.vip

  return (
    <div className="flex flex-col gap-6">
      {/* KPI grid */}
      <section aria-label="Key metrics" className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* Consumer headcount only. Staff (employees + admins) live in their
            own KPI cards later in this row, so re-using "Total users" here
            would double-count operations headcount. The action payload
            field is still named `totalUsers` for back-compat but the
            server subtracts staff before returning it — see
            getAdminDashboardStats(). */}
        <KpiCard icon={Users} label="Total consumers" value={counts.totalUsers} />
        <KpiCard icon={UserCheck} label="Free" value={counts.free} />
        <KpiCard icon={Crown} label="Paid / VIP" value={paidOrVip} tone="green" />
        <KpiCard icon={Briefcase} label="Employees" value={counts.employees} />
        <KpiCard icon={ShieldCheck} label="Admins" value={counts.admins} tone="primary" />

        <KpiCard icon={ClipboardList} label="Active preorders" value={counts.activePreorders} tone="primary" />
        <KpiCard icon={ClipboardCheck} label="Pending approvals" value={counts.pendingApprovals} />
        <KpiCard icon={DollarSign} label="Store revenue" value={formatCurrency(revenueCents)} />
        <KpiCard icon={Ticket} label="Coupons redeemed" value={couponsRedeemed} />
        <KpiCard
          icon={AlertCircle}
          label="Open support issues"
          value={counts.openSupportIssues}
          tone={counts.openSupportIssues > 0 ? "destructive" : undefined}
        />
      </section>

      {/* Quick actions */}
      <section aria-label="Quick actions">
        <SectionHeading title="Quick actions" />
        <div className="flex flex-wrap gap-2">
          <QuickActionLink href="/admin/users?create=1" icon={UserPlus} label="New user" />
          <QuickActionDisabled icon={UserPlus} label="New employee" hint="Phase 2 — Employee Access" />
          <QuickActionDisabled icon={ShoppingBag} label="Add product" hint="Phase 2 — IAQ Store" />
          <QuickActionDisabled icon={Ticket} label="Create coupon" hint="Phase 2 — Coupons" />
          <QuickActionDisabled icon={Plus} label="Add preorder" hint="Phase 2 — Preorders" />
          <QuickActionDisabled icon={Megaphone} label="Send announcement" hint="Phase 2 — Content" />
          <QuickActionLink href="/admin/users?export=1" icon={Download} label="Export users" />
        </div>
      </section>

      {/* Two-column activity feeds */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ActivityPanel
          title="Recent user signups"
          emptyLabel="No signups yet."
          actionHref="/admin/users"
          actionLabel="View all"
        >
          {recentSignups.length === 0 ? null : (
            <ul className="divide-y divide-border/40">
              {recentSignups.map((u) => (
                <li key={u.id} className="py-2.5 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <span className="text-[11px] font-bold text-primary">
                      {(u.full_name?.[0] ?? u.email?.[0] ?? "?").toUpperCase()}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-foreground truncate">
                      {u.full_name || "—"}
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate">
                      {u.email || "—"}
                    </div>
                  </div>
                  <TierPill tier={u.tier} />
                  <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                    {formatRelative(u.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ActivityPanel>

        <ActivityPanel
          title="Recent preorder activity"
          emptyLabel="No preorders yet."
          actionHref={undefined}
          actionLabel={undefined}
          disabledAction="Phase 2"
        >
          {recentPreorders.length === 0 ? null : (
            <ul className="divide-y divide-border/40">
              {recentPreorders.map((p) => (
                <li key={p.id} className="py-2.5 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-[var(--elevate-green)]/15 flex items-center justify-center shrink-0">
                    <ClipboardList size={13} className="text-[var(--elevate-green)]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-foreground truncate">
                      {p.full_name}
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate">
                      {p.email}
                    </div>
                  </div>
                  <PreorderStatusPill status={p.status} />
                  <span className="text-[11px] font-semibold text-foreground whitespace-nowrap">
                    {formatCurrency(p.amount_cents)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ActivityPanel>
      </section>

      {/* Alerts */}
      <section aria-label="Alerts">
        <SectionHeading title="Alerts" />
        {alerts.length === 0 ? (
          <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm px-4 py-6 flex items-center gap-3">
            <CheckCircle2 size={16} className="text-[var(--elevate-green)]" />
            <div>
              <div className="text-xs font-semibold text-foreground">All systems nominal</div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Nothing requires admin attention right now.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {alerts.map((alert, i) => (
              <AlertRow key={i} alert={alert} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function KpiCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof Users
  label: string
  value: number | string
  tone?: "primary" | "green" | "destructive"
}) {
  const iconTone =
    tone === "primary"
      ? "text-primary bg-primary/15"
      : tone === "green"
        ? "text-[var(--elevate-green)] bg-[var(--elevate-green)]/15"
        : tone === "destructive"
          ? "text-destructive bg-destructive/15"
          : "text-muted-foreground bg-secondary/60"

  return (
    <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm p-4 flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${iconTone}`}>
          <Icon size={13} />
        </div>
      </div>
      <div className="text-2xl font-bold text-foreground leading-none">{value}</div>
    </div>
  )
}

function SectionHeading({ title }: { title: string }) {
  return (
    <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2.5">
      {title}
    </h2>
  )
}

function QuickActionLink({
  href,
  icon: Icon,
  label,
}: {
  href: string
  icon: typeof UserPlus
  label: string
}) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  return (
    <button
      type="button"
      onClick={() => startTransition(() => router.push(href))}
      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold hover:opacity-90 transition-opacity"
    >
      <Icon size={12} />
      {label}
    </button>
  )
}

function QuickActionDisabled({
  icon: Icon,
  label,
  hint,
}: {
  icon: typeof UserPlus
  label: string
  hint: string
}) {
  return (
    <button
      type="button"
      disabled
      title={hint}
      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border/60 bg-card/30 text-[11px] font-medium text-muted-foreground/70 cursor-not-allowed"
    >
      <Icon size={12} />
      {label}
    </button>
  )
}

function ActivityPanel({
  title,
  actionHref,
  actionLabel,
  disabledAction,
  emptyLabel,
  children,
}: {
  title: string
  actionHref?: string
  actionLabel?: string
  disabledAction?: string
  emptyLabel: string
  children: React.ReactNode
}) {
  return (
    <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm flex flex-col">
      <div className="px-4 py-3 border-b border-border/60 flex items-center justify-between">
        <h3 className="text-xs font-semibold text-foreground">{title}</h3>
        {actionHref && actionLabel ? (
          <Link
            href={actionHref}
            className="text-[11px] font-medium text-primary hover:underline inline-flex items-center gap-1"
          >
            {actionLabel}
            <ArrowRight size={11} />
          </Link>
        ) : disabledAction ? (
          <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground/70 bg-secondary/60 px-1.5 py-0.5 rounded">
            {disabledAction}
          </span>
        ) : null}
      </div>
      <div className="px-4 py-2 min-h-[140px]">
        {children ?? (
          <div className="h-full flex items-center justify-center py-8">
            <p className="text-xs text-muted-foreground">{emptyLabel}</p>
          </div>
        )}
      </div>
    </div>
  )
}

function AlertRow({ alert }: { alert: AdminDashboardAlert }) {
  const toneClass =
    alert.severity === "error"
      ? "border-destructive/40 bg-destructive/10 text-destructive"
      : alert.severity === "warn"
        ? "border-primary/30 bg-primary/10 text-primary"
        : "border-border/60 bg-card/40 text-foreground"
  const Icon =
    alert.severity === "error" ? AlertCircle : alert.severity === "warn" ? AlertTriangle : Info

  const body = (
    <>
      <Icon size={14} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold truncate">{alert.label}</div>
        <div className="text-[11px] opacity-80 mt-0.5">
          {alert.count} {alert.count === 1 ? "item" : "items"}
        </div>
      </div>
      {alert.actionHref && <ArrowRight size={12} className="shrink-0 opacity-70" />}
    </>
  )

  if (alert.actionHref) {
    return (
      <Link
        href={alert.actionHref}
        className={`rounded-xl border px-4 py-3 flex items-center gap-3 hover:opacity-90 transition-opacity ${toneClass}`}
      >
        {body}
      </Link>
    )
  }

  return (
    <div className={`rounded-xl border px-4 py-3 flex items-center gap-3 ${toneClass}`}>
      {body}
    </div>
  )
}

function TierPill({ tier }: { tier: string | null }) {
  // Normalize incoming tier so a legacy `vip` row renders with the same
  // color + short label as a canonical `paid` row. Keeping the raw value
  // here would let the dashboard's tier chip drift from the rest of the
  // admin surfaces.
  const canonical = normalizeTier(tier)
  const label = tier === null ? "—" : formatTierLabelShort(canonical)
  let cls = "text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded "
  if (canonical === "admin") cls += "bg-primary/15 text-primary"
  else if (canonical === "employee") cls += "bg-primary/10 text-primary"
  else if (canonical === "paid")
    cls += "bg-[var(--elevate-green)]/15 text-[var(--elevate-green)]"
  else cls += "bg-secondary text-muted-foreground"
  return <span className={cls}>{label}</span>
}

function PreorderStatusPill({ status }: { status: string }) {
  let cls = "text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded "
  if (status === "paid") cls += "bg-[var(--elevate-green)]/15 text-[var(--elevate-green)]"
  else if (status === "invoiced" || status === "pending") cls += "bg-primary/15 text-primary"
  else if (status === "refunded" || status === "cancelled")
    cls += "bg-destructive/15 text-destructive"
  else cls += "bg-secondary text-muted-foreground"
  return <span className={cls}>{status}</span>
}

function formatCurrency(cents: number): string {
  const dollars = cents / 100
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: dollars >= 1000 ? 0 : 2,
  }).format(dollars)
}

function formatRelative(iso: string | null): string {
  if (!iso) return "—"
  const d = new Date(iso)
  const diffMs = Date.now() - d.getTime()
  const min = Math.floor(diffMs / 60000)
  if (min < 1) return "just now"
  if (min < 60) return `${min}m ago`
  if (min < 60 * 24) return `${Math.floor(min / 60)}h ago`
  return `${Math.floor(min / (60 * 24))}d ago`
}
