import type { ContentBlockStats } from "@/lib/admin/content-types"
import {
  Layers,
  Eye,
  Clock,
  FileText,
  Archive,
  CalendarClock,
} from "lucide-react"

/**
 * 6-tile KPI strip for /admin/content. Same visual language as
 * <ProductStatsStrip> / <PreorderStatsStrip> so all admin sections
 * read as one surface.
 */
export function ContentStatsStrip({ stats }: { stats: ContentBlockStats | null }) {
  if (!stats) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
        Could not load content stats. Try the Refresh button.
      </div>
    )
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      <Tile
        icon={<Layers size={16} />}
        label="Total"
        value={stats.total}
        footer={`${stats.archived} archived`}
        tone="neutral"
      />
      <Tile
        icon={<Eye size={16} />}
        label="Live"
        value={stats.live}
        footer={stats.live === 0 ? "Nothing published" : "Rendering now"}
        tone="success"
      />
      <Tile
        icon={<Clock size={16} />}
        label="Scheduled"
        value={stats.scheduled}
        footer={stats.scheduled === 0 ? "—" : "Awaiting window"}
        tone="primary"
      />
      <Tile
        icon={<FileText size={16} />}
        label="Drafts"
        value={stats.draft}
        footer={stats.draft === 0 ? "—" : "Not yet live"}
        tone="neutral"
      />
      <Tile
        icon={<CalendarClock size={16} />}
        label="Upcoming"
        value={stats.upcoming}
        footer="Publishes in 30d"
        tone={stats.upcoming > 0 ? "primary" : "neutral"}
      />
      <Tile
        icon={<Archive size={16} />}
        label="Expiring"
        value={stats.expiring}
        footer="Unpublishes in 30d"
        tone={stats.expiring > 0 ? "warn" : "neutral"}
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
