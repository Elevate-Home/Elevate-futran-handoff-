"use client"

import { Card, CardContent } from "@/components/ui/card"
import { Activity, Clock, Users, FileEdit } from "lucide-react"
import type { AuditFeedStats } from "@/lib/admin/audit-types"

interface AuditStatsStripProps {
  stats: AuditFeedStats | null
  isLoading: boolean
}

/**
 * Top-of-page stats for the Audit Logs section. Mirrors the four-tile
 * pattern used by every other Phase 3+ admin section so the visual
 * rhythm of /admin stays consistent.
 *
 * Tiles:
 *  - 24h events
 *  - 7d events
 *  - 30d events
 *  - Top actor by count (over the 30d window)
 */
export function AuditStatsStrip({ stats, isLoading }: AuditStatsStripProps) {
  const tiles: Array<{
    label: string
    value: string | number
    icon: typeof Activity
    hint: string
    isText?: boolean
  }> = [
    {
      label: "Last 24h",
      value: stats?.total_24h ?? 0,
      icon: Activity,
      hint: "events recorded",
    },
    {
      label: "Last 7d",
      value: stats?.total_7d ?? 0,
      icon: Clock,
      hint: "events recorded",
    },
    {
      label: "Last 30d",
      value: stats?.total_30d ?? 0,
      icon: FileEdit,
      hint: "events recorded",
    },
    {
      label: "Top actor",
      value: stats?.top_actor_email ?? "—",
      icon: Users,
      hint:
        stats?.top_actor_count != null && stats.top_actor_count > 0
          ? `${stats.top_actor_count} events`
          : "by event count",
      isText: true,
    },
  ]

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
      {tiles.map((tile) => {
        const Icon = tile.icon
        return (
          <Card key={tile.label}>
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">
                    {tile.label}
                  </p>
                  <p
                    className={
                      tile.isText
                        ? "mt-1 truncate text-sm font-medium text-foreground"
                        : "mt-1 text-2xl font-semibold text-foreground"
                    }
                    title={tile.isText ? String(tile.value) : undefined}
                  >
                    {isLoading ? "—" : tile.value}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{tile.hint}</p>
                </div>
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              </div>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
