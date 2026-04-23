"use client"

/**
 * Phase 7E — /tech/jobs/[id] page body.
 *
 * One-screen job workflow for a field tech. Layout adapts from a
 * single mobile column to a two-column desktop grid once there's
 * room for the documents panel beside the notes.
 *
 * Composition:
 *   - <JobHeader>       — identity chip + job status + schedule
 *   - <JobMetadata>     — description, money, notes mirror
 *   - <PriorVisits>     — "N prior completed visits" + last 5
 *   - <TechJobNotesPanel> (shared with console, Phase 7C)
 *   - <TechJobDocumentsPanel>
 *
 * Data flow:
 *   - Parent server component pre-fetches the TechJobDetail so the
 *     first render is populated. We re-fetch on mount AND after any
 *     mutation (note push, upload, delete) so the page stays fresh
 *     without a full navigation.
 *   - Server action errors surface in an inline banner; page-level
 *     errors (job vanished, etc.) surface as a full-page empty state.
 */

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  DollarSign,
  History,
  Loader2,
  MapPin,
  Phone,
  Tag,
  User,
} from "lucide-react"

import { getTechJobDetail } from "@/app/actions/tech-jobs"
import type { TechJobDetail } from "@/lib/tech/customer-types"
import { TechJobDocumentsPanel } from "./tech-job-documents-panel"
import { TechJobNotesPanel } from "./tech-job-notes-panel"
// Phase 7F — telemetry shell. Mounted in the right column so techs
// on a specific job see current readings alongside documents. Dormant
// today; wakes up when the hook starts returning real snapshots.
import { TechTelemetryPanel } from "./tech-telemetry-panel"
// Phase 7.5 — AI diagnostic suggestions. Lazy, opt-in, no PHI.
import { TechDiagnosticsCard } from "./tech-diagnostics-card"

export function TechJobDetailPage({
  hcpJobId,
  initial,
  initialError,
}: {
  hcpJobId: string
  initial: TechJobDetail | null
  initialError: string | null
}) {
  const [detail, setDetail] = useState<TechJobDetail | null>(initial)
  const [error, setError] = useState<string | null>(initialError)
  const [isReloading, setIsReloading] = useState(false)

  const reload = useCallback(async () => {
    setIsReloading(true)
    const res = await getTechJobDetail(hcpJobId)
    setIsReloading(false)
    if (!res.success) {
      setError(res.error)
      return
    }
    setError(null)
    setDetail(res.data)
  }, [hcpJobId])

  // Re-fetch once on client mount so the server-side render can't
  // go stale between dispatcher actions and the tech opening the
  // page. Cheap — the action caches identity at the query layer.
  useEffect(() => {
    if (!initial || initialError) return
    reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!detail) {
    return (
      <EmptyOrErrorState
        message={error ?? "This job could not be found."}
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {error && <InlineError message={error} onRetry={reload} />}

      <JobHeader detail={detail} reloading={isReloading} />

      {/*
        Two-column layout above the sm breakpoint. On phones the
        columns collapse — notes on top (most common field action),
        documents below. The inner panels are self-scrolling where
        needed so the sticky top bar / bottom nav stay visible.
      */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <JobMetadata detail={detail} />
          <div className="min-h-[340px]">
            <TechJobNotesPanel
              preorderId={detail.preorder_id}
              job={detail.job}
            />
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {/*
            Telemetry sits above Documents and Prior Visits — when
            sensors are live it's the highest-freshness block on the
            page (seconds-fresh vs the minutes-fresh mirror), so it
            deserves the eye-first slot. Today it's a skeleton with
            a clear empty-state message.
          */}
          <TechTelemetryPanel preorderId={detail.preorder_id} />
          {/*
            AI diagnostics sit just below telemetry so the tech can
            skim "what to check" next to live sensor context. The
            card lazy-loads on button press, so there's no cost to
            mounting it always.
          */}
          <TechDiagnosticsCard hcpJobId={detail.job.hcp_id} />
          <TechJobDocumentsPanel
            preorderId={detail.preorder_id}
            hcpJobId={detail.job.hcp_id}
            documents={detail.documents}
            onReload={reload}
          />
          <PriorVisits detail={detail} />
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// Header
// ---------------------------------------------------------------------

function JobHeader({
  detail,
  reloading,
}: {
  detail: TechJobDetail
  reloading: boolean
}) {
  const c = detail.customer
  const job = detail.job

  return (
    <header className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start gap-3">
        <Link
          href="/tech/my-jobs"
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition hover:text-foreground"
          aria-label="Back to my jobs"
        >
          <ArrowLeft size={16} aria-hidden="true" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground">
            <span className="truncate">
              {c.full_name ?? "Unknown customer"}
            </span>
            {reloading && (
              <Loader2
                size={14}
                className="flex-shrink-0 animate-spin text-muted-foreground"
                aria-label="Refreshing"
              />
            )}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            {c.address && (
              <span className="inline-flex items-center gap-1">
                <MapPin size={11} aria-hidden="true" />
                <span className="truncate">
                  {c.address}
                  {c.zip ? `, ${c.zip}` : ""}
                </span>
              </span>
            )}
            {(c.mobile_phone || c.phone) && (
              <a
                href={`tel:${c.mobile_phone ?? c.phone}`}
                className="inline-flex items-center gap-1 font-medium text-foreground"
              >
                <Phone size={11} aria-hidden="true" />
                {c.mobile_phone ?? c.phone}
              </a>
            )}
          </div>
        </div>

        <StatusPill status={job.work_status} />
      </div>

      {/* Tags row — wraps on phones, kept tight on desktop so the
          status pill stays prominent. */}
      {(c.hcp_tags.length > 0 || c.has_health_profile) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {c.has_health_profile && (
            <span className="inline-flex items-center gap-1 rounded-full bg-elevate-green/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-elevate-green">
              <CheckCircle2 size={10} aria-hidden="true" />
              {c.health_template_label ?? "Health profile"}
            </span>
          )}
          {c.hcp_tags.map((t) => (
            <span
              key={t}
              className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
            >
              <Tag size={10} aria-hidden="true" />
              {t}
            </span>
          ))}
        </div>
      )}

      {/* Schedule + job type block. Always present — gives the tech
          instant orientation of "which visit is this?". */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        {job.job_type && (
          <span className="inline-flex items-center gap-1">
            <ClipboardList size={11} aria-hidden="true" />
            <span className="font-medium text-foreground">{job.job_type}</span>
          </span>
        )}
        {job.scheduled_start && (
          <span className="inline-flex items-center gap-1">
            <Calendar size={11} aria-hidden="true" />
            <span>{formatSchedule(job.scheduled_start, job.scheduled_end)}</span>
          </span>
        )}
        {job.work_status === "completed" && job.completed_at && (
          <span className="inline-flex items-center gap-1 text-elevate-green">
            <CheckCircle2 size={11} aria-hidden="true" />
            <span>Completed {formatShortDate(job.completed_at)}</span>
          </span>
        )}
      </div>
    </header>
  )
}

// ---------------------------------------------------------------------
// Metadata block
// ---------------------------------------------------------------------

function JobMetadata({ detail }: { detail: TechJobDetail }) {
  const job = detail.job

  const description = job.description?.trim()
  const notes = job.notes?.trim()
  const money =
    typeof job.total_amount_cents === "number"
      ? `$${(job.total_amount_cents / 100).toFixed(2)}`
      : null

  if (!description && !notes && !money) {
    return null
  }

  return (
    <section
      aria-labelledby="tech-job-meta-heading"
      className="rounded-2xl border border-border bg-card"
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <ClipboardList
          size={14}
          className="text-muted-foreground"
          aria-hidden="true"
        />
        <h2
          id="tech-job-meta-heading"
          className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Job details
        </h2>
      </header>

      <div className="flex flex-col gap-3 p-4">
        {description && (
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Description
            </p>
            <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground">
              {description}
            </p>
          </div>
        )}

        {notes && (
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              HCP notes
            </p>
            <p className="mt-1 whitespace-pre-wrap rounded-md border border-border bg-background/60 p-2 text-[12px] leading-relaxed text-muted-foreground">
              {notes}
            </p>
          </div>
        )}

        {money && (
          <div className="flex items-center gap-2 text-[12px]">
            <DollarSign
              size={12}
              className="text-muted-foreground"
              aria-hidden="true"
            />
            <span className="text-muted-foreground">Total:</span>
            <span className="font-semibold tabular-nums text-foreground">
              {money}
            </span>
          </div>
        )}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------
// Prior visits
// ---------------------------------------------------------------------

function PriorVisits({ detail }: { detail: TechJobDetail }) {
  const { completed_count, recent } = detail.prior_visits
  return (
    <section
      aria-labelledby="tech-prior-heading"
      className="rounded-2xl border border-border bg-card"
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <History
          size={14}
          className="text-muted-foreground"
          aria-hidden="true"
        />
        <h2
          id="tech-prior-heading"
          className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Prior visits
        </h2>
        <span className="ml-auto text-[10px] tabular-nums text-muted-foreground">
          {completed_count} total
        </span>
      </header>

      <div className="p-4">
        {recent.length === 0 ? (
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            No prior completed visits on file.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {recent.map((v) => (
              <li
                key={v.hcp_id}
                className="rounded-lg border border-border bg-background/40 px-3 py-2"
              >
                <p className="flex items-center gap-2 text-[12px] font-medium text-foreground">
                  <span className="truncate">
                    {v.job_type ?? "Service visit"}
                  </span>
                </p>
                {v.description && (
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                    {v.description}
                  </p>
                )}
                <p className="mt-1 flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                  <Clock size={10} aria-hidden="true" />
                  {formatShortDate(v.completed_at ?? v.scheduled_start)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------
// Status pill + shared helpers
// ---------------------------------------------------------------------

function StatusPill({ status }: { status: string | null }) {
  const s = (status ?? "").toLowerCase()
  const { label, tone } = (() => {
    if (s === "completed")
      return { label: "Completed", tone: "bg-elevate-green/15 text-elevate-green" }
    if (s === "in_progress" || s === "in progress")
      return { label: "In progress", tone: "bg-primary/15 text-primary" }
    if (s === "canceled" || s === "cancelled")
      return {
        label: "Canceled",
        tone: "bg-destructive/10 text-destructive",
      }
    if (s === "scheduled")
      return { label: "Scheduled", tone: "bg-secondary text-muted-foreground" }
    if (s) return { label: status ?? "Unknown", tone: "bg-secondary text-muted-foreground" }
    return { label: "Unknown", tone: "bg-secondary text-muted-foreground" }
  })()

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider ${tone}`}
    >
      {label}
    </span>
  )
}

function EmptyOrErrorState({ message }: { message: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card/40 px-6 py-10 text-center">
      <User
        size={32}
        className="text-muted-foreground/40"
        aria-hidden="true"
      />
      <div>
        <p className="text-sm font-semibold text-foreground">Job unavailable</p>
        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
          {message}
        </p>
      </div>
      <Link
        href="/tech/my-jobs"
        className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-[12px] font-semibold text-foreground transition hover:bg-muted"
      >
        <ArrowLeft size={14} aria-hidden="true" /> Back to My Jobs
      </Link>
    </div>
  )
}

function InlineError({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-[12px] text-destructive"
    >
      <AlertTriangle
        size={14}
        className="mt-0.5 flex-shrink-0"
        aria-hidden="true"
      />
      <div className="flex-1 leading-relaxed">{message}</div>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-md border border-destructive/40 bg-background px-2 py-0.5 text-[11px] font-semibold text-destructive transition hover:bg-destructive/10"
      >
        Retry
      </button>
    </div>
  )
}

function formatSchedule(start: string, end: string | null): string {
  const s = new Date(start)
  if (Number.isNaN(s.getTime())) return "Scheduled"
  const sDate = s.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  })
  const sTime = s.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })
  if (!end) return `${sDate} · ${sTime}`
  const e = new Date(end)
  if (Number.isNaN(e.getTime())) return `${sDate} · ${sTime}`
  const eTime = e.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })
  return `${sDate} · ${sTime}–${eTime}`
}

function formatShortDate(iso: string | null): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year:
      d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
  })
}
