"use client"

/**
 * Phase 7.5 — /tech/my-jobs list page.
 *
 * Personal workspace: shows only the caller's assigned jobs,
 * grouped client-side into:
 *   - Today      (scheduled_start falls on the device's local day)
 *   - Upcoming   (scheduled_start is later than end-of-today)
 *   - Unscheduled (no scheduled_start)
 *   - Recent     (completed OR canceled in the last 14 days)
 *
 * Grouping on the client is intentional — the server doesn't need
 * to know the tech's tz, and the cost of a few Date comparisons
 * over a handful of assignments is negligible.
 */

import Link from "next/link"
import { useCallback, useEffect, useMemo, useState, useTransition } from "react"
import {
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  ClipboardList,
  Clock,
  Heart,
  Inbox,
  Loader2,
  MapPin,
  RefreshCw,
  CalendarClock,
} from "lucide-react"

import { listMyAssignedJobs } from "@/app/actions/tech-jobs"
import type { TechMyJobRow } from "@/lib/tech/customer-types"
import { cn } from "@/lib/utils"

type Bucket = "today" | "upcoming" | "unscheduled" | "recent"

const BUCKET_LABEL: Record<Bucket, string> = {
  today: "Today",
  upcoming: "Upcoming",
  unscheduled: "Unscheduled",
  recent: "Recent",
}

const BUCKET_ICON: Record<Bucket, React.ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean }>> = {
  today: Clock,
  upcoming: CalendarClock,
  unscheduled: Inbox,
  recent: CheckCircle2,
}

/**
 * Classify a row. Recent wins over Today when a job was completed
 * today — "Recent" is the post-visit bucket, and a same-day
 * completion is still post-visit.
 */
function bucketFor(row: TechMyJobRow): Bucket {
  const status = (row.work_status ?? "").toLowerCase()
  const isDone = status === "completed" || status === "canceled"

  if (isDone && row.completed_at) {
    const done = new Date(row.completed_at)
    const ageDays =
      (Date.now() - done.getTime()) / (1000 * 60 * 60 * 24)
    if (ageDays <= 14) return "recent"
    // Older than 14 days: drop from the list entirely. Callers can
    // still reach these via the job detail deep-link.
    return "recent" // still return recent; the page will filter old ones out
  }

  if (!row.scheduled_start) return "unscheduled"

  const start = new Date(row.scheduled_start)
  const now = new Date()
  const sameDay =
    start.getFullYear() === now.getFullYear() &&
    start.getMonth() === now.getMonth() &&
    start.getDate() === now.getDate()
  if (sameDay) return "today"
  if (start.getTime() < now.getTime()) {
    // Past-due open jobs — surface under Today so they don't get
    // lost. A real calendar view would call these "overdue".
    return "today"
  }
  return "upcoming"
}

function formatSchedule(row: TechMyJobRow): string {
  const when = row.scheduled_start
    ? new Date(row.scheduled_start)
    : row.completed_at
      ? new Date(row.completed_at)
      : null
  if (!when) return "No schedule"
  const same =
    when.toDateString() === new Date().toDateString()
  const time = when.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })
  if (same) return `Today ${time}`
  const day = when.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  })
  return `${day} ${time}`
}

function StatusDot({ status }: { status: string | null }) {
  const s = (status ?? "").toLowerCase()
  const color =
    s === "completed"
      ? "bg-success"
      : s === "canceled"
        ? "bg-muted-foreground"
        : s === "in_progress" || s === "in progress"
          ? "bg-accent"
          : s === "scheduled"
            ? "bg-primary"
            : "bg-border"
  return (
    <span
      className={cn("inline-block h-2 w-2 rounded-full", color)}
      aria-hidden="true"
    />
  )
}

export function TechMyJobsPage() {
  const [rows, setRows] = useState<TechMyJobRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, startLoad] = useTransition()

  const reload = useCallback(() => {
    startLoad(async () => {
      setError(null)
      const res = await listMyAssignedJobs()
      if (res.success) {
        setRows(res.data)
      } else {
        setError(res.error)
        setRows([])
      }
    })
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  const grouped = useMemo(() => {
    const base: Record<Bucket, TechMyJobRow[]> = {
      today: [],
      upcoming: [],
      unscheduled: [],
      recent: [],
    }
    if (!rows) return base
    for (const r of rows) {
      const b = bucketFor(r)
      // Gate "recent" to ≤14 days old.
      if (b === "recent") {
        if (!r.completed_at) continue
        const age =
          (Date.now() - new Date(r.completed_at).getTime()) /
          (1000 * 60 * 60 * 24)
        if (age > 14) continue
      }
      base[b].push(r)
    }
    // Sort each bucket. Today/upcoming: earliest first.
    // Recent: most recently completed first.
    // Unscheduled: most recently assigned first.
    base.today.sort(
      (a, b) =>
        new Date(a.scheduled_start ?? 0).getTime() -
        new Date(b.scheduled_start ?? 0).getTime(),
    )
    base.upcoming.sort(
      (a, b) =>
        new Date(a.scheduled_start ?? 0).getTime() -
        new Date(b.scheduled_start ?? 0).getTime(),
    )
    base.recent.sort(
      (a, b) =>
        new Date(b.completed_at ?? 0).getTime() -
        new Date(a.completed_at ?? 0).getTime(),
    )
    base.unscheduled.sort(
      (a, b) =>
        new Date(b.assigned_at).getTime() -
        new Date(a.assigned_at).getTime(),
    )
    return base
  }, [rows])

  const totalCount = rows?.length ?? 0

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">
            My assigned jobs
          </h2>
          <p className="text-xs text-muted-foreground">
            {totalCount === 0
              ? "Nothing yet — a dispatcher will assign work here."
              : `${totalCount} job${totalCount === 1 ? "" : "s"} assigned to you`}
          </p>
        </div>
        <button
          type="button"
          onClick={reload}
          disabled={isLoading}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
          aria-label="Refresh jobs"
        >
          {isLoading ? (
            <Loader2 size={13} className="animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw size={13} aria-hidden="true" />
          )}
          Refresh
        </button>
      </header>

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive"
        >
          {error}
        </div>
      ) : null}

      {rows === null && isLoading ? (
        <SkeletonList />
      ) : rows && rows.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="flex flex-col gap-5">
          {(["today", "upcoming", "unscheduled", "recent"] as Bucket[])
            .filter((k) => grouped[k].length > 0)
            .map((k) => (
              <BucketSection
                key={k}
                bucket={k}
                rows={grouped[k]}
              />
            ))}
        </div>
      )}
    </div>
  )
}

function BucketSection({
  bucket,
  rows,
}: {
  bucket: Bucket
  rows: TechMyJobRow[]
}) {
  const Icon = BUCKET_ICON[bucket]
  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <Icon
          size={13}
          className="text-muted-foreground"
          aria-hidden="true"
        />
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {BUCKET_LABEL[bucket]}
        </h3>
        <span className="text-[10px] text-muted-foreground">
          · {rows.length}
        </span>
      </div>
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.hcp_id}>
            <JobRow row={r} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function JobRow({ row }: { row: TechMyJobRow }) {
  return (
    <Link
      href={`/tech/jobs/${row.hcp_id}`}
      className="group flex gap-3 rounded-lg border border-border bg-background/40 px-3 py-3 transition hover:border-primary/40 hover:bg-background"
    >
      <div className="mt-0.5 flex flex-col items-center gap-0.5">
        <StatusDot status={row.work_status} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground">
            {row.customer_full_name ?? "Unknown customer"}
          </span>
          {row.has_health_profile && (
            <Heart
              size={11}
              className="flex-shrink-0 text-destructive"
              aria-label="Has health profile on file"
            />
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
          {row.job_type && (
            <span className="inline-flex items-center gap-1">
              <Briefcase size={10} aria-hidden="true" />
              {row.job_type}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <ClipboardList size={10} aria-hidden="true" />
            {formatSchedule(row)}
          </span>
          {row.customer_address && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <MapPin size={10} aria-hidden="true" />
              <span className="truncate">
                {row.customer_address}
                {row.customer_zip ? ` · ${row.customer_zip}` : ""}
              </span>
            </span>
          )}
        </div>
        {row.description && (
          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
            {row.description}
          </p>
        )}
      </div>
      <ArrowUpRight
        size={14}
        className="mt-0.5 flex-shrink-0 text-muted-foreground transition group-hover:text-foreground"
        aria-hidden="true"
      />
    </Link>
  )
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-background/40 px-6 py-10 text-center">
      <Inbox
        size={24}
        className="text-muted-foreground"
        aria-hidden="true"
      />
      <p className="text-sm font-medium text-foreground">No assigned jobs</p>
      <p className="max-w-xs text-xs text-muted-foreground">
        When dispatch assigns work to you, it will show up here. You can
        still view any customer from the Console tab.
      </p>
    </div>
  )
}

function SkeletonList() {
  return (
    <div className="flex flex-col gap-2">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="h-[72px] animate-pulse rounded-lg border border-border bg-muted/20"
        />
      ))}
    </div>
  )
}
