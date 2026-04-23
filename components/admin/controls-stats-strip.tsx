"use client"

import { Flag, Layers, ShieldAlert, Clock } from "lucide-react"
import type { AdminControlsStats } from "@/lib/admin/config-types"

type Props = {
  stats: AdminControlsStats | null
  isLoading: boolean
}

function formatWhen(iso: string | null): string {
  if (!iso) return "—"
  try {
    const d = new Date(iso)
    const now = Date.now()
    const diff = now - d.getTime()
    const h = Math.floor(diff / 36e5)
    if (h < 1) return "Just now"
    if (h < 24) return `${h}h ago`
    const days = Math.floor(h / 24)
    if (days < 30) return `${days}d ago`
    return d.toLocaleDateString()
  } catch {
    return "—"
  }
}

/**
 * Four-tile stats strip mirroring the pattern used by the other
 * admin pages (product-stats-strip, content-stats-strip). No
 * gradients; flat tiles, right-aligned numbers.
 */
export function ControlsStatsStrip({ stats, isLoading }: Props) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Tile
        icon={<Flag size={14} />}
        label="Flags enabled"
        value={
          stats ? `${stats.feature_flags_enabled} / ${stats.feature_flags_total}` : "—"
        }
        loading={isLoading}
      />
      <Tile
        icon={<Layers size={14} />}
        label="Tier entitlements"
        value={stats ? String(stats.tier_entitlements_total) : "—"}
        loading={isLoading}
      />
      <Tile
        icon={<ShieldAlert size={14} />}
        label="Maintenance"
        value={stats?.maintenance_mode ? "On" : "Off"}
        variant={stats?.maintenance_mode ? "alert" : "default"}
        loading={isLoading}
      />
      <Tile
        icon={<Clock size={14} />}
        label="Last change"
        value={formatWhen(stats?.last_config_change_at ?? null)}
        loading={isLoading}
      />
    </div>
  )
}

function Tile({
  icon,
  label,
  value,
  loading,
  variant = "default",
}: {
  icon: React.ReactNode
  label: string
  value: string
  loading: boolean
  variant?: "default" | "alert"
}) {
  const valueClass =
    variant === "alert"
      ? "text-orange-600 dark:text-orange-400"
      : "text-foreground"
  return (
    <div className="rounded-lg border border-border bg-background/60 px-3 py-3">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="text-muted-foreground">{icon}</span>
        <span>{label}</span>
      </div>
      <div className={`mt-1 text-lg font-semibold tracking-tight ${valueClass}`}>
        {loading ? "…" : value}
      </div>
    </div>
  )
}
