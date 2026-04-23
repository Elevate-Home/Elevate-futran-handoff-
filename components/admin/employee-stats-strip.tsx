"use client"

import { Users, UserCheck, UserX, Link2, LinkIcon } from "lucide-react"
import type { EmployeeStats } from "@/lib/admin/employee-types"

/**
 * Compact metrics row for /admin/employees. Mirrors the stats strip
 * pattern used by products, coupons, and content — fixed layout so
 * the header doesn't jump between loading and loaded states.
 */
export function EmployeeStatsStrip({ stats }: { stats: EmployeeStats | null }) {
  const cards = [
    {
      key: "active",
      label: "Active",
      value: stats?.totalActive ?? 0,
      icon: UserCheck,
      tone: "primary" as const,
    },
    {
      key: "suspended",
      label: "Suspended",
      value: stats?.totalSuspended ?? 0,
      icon: UserX,
      tone: "amber" as const,
    },
    {
      key: "terminated",
      label: "Terminated",
      value: stats?.totalTerminated ?? 0,
      icon: Users,
      tone: "muted" as const,
    },
    {
      key: "linked",
      label: "Linked to auth",
      value: stats?.linkedToAuth ?? 0,
      icon: Link2,
      tone: "primary" as const,
    },
    {
      key: "unlinked",
      label: "Unlinked",
      value: stats?.unlinked ?? 0,
      icon: LinkIcon,
      tone: "muted" as const,
    },
  ]

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {cards.map((card) => {
        const Icon = card.icon
        const toneClass =
          card.tone === "primary"
            ? "text-primary"
            : card.tone === "amber"
              ? "text-[var(--elevate-gold,hsl(38_92%_50%))]"
              : "text-muted-foreground"
        return (
          <div
            key={card.key}
            className="flex items-center gap-3 rounded-xl border border-border/60 bg-card/60 p-3"
          >
            <div className={`w-9 h-9 rounded-lg bg-secondary flex items-center justify-center ${toneClass}`}>
              <Icon size={16} />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground truncate">{card.label}</div>
              <div className="text-lg font-semibold text-foreground leading-tight tabular-nums">
                {card.value}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
