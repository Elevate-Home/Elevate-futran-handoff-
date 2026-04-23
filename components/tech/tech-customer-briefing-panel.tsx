"use client"

/**
 * Phase 7C — Column 2 of the tech console: selected-customer briefing.
 *
 * Renders identity, address, contact chips, EHA-private health
 * profile (read-only), a short service-history summary, and the list
 * of recent/active jobs with a radio-like selection affordance that
 * drives the notes panel (column 3).
 *
 * Empty state renders when no customer is selected. Loading state
 * renders a lightweight skeleton rather than a spinner — on mobile
 * the tech sees it more often than the spinner pattern would feel
 * tolerable.
 */

import { useCallback, useEffect, useState, useTransition } from "react"
import Link from "next/link"
import {
  User,
  MapPin,
  Phone,
  Mail,
  Heart,
  Briefcase,
  ClipboardList,
  AlertTriangle,
  Tag,
  Clock,
  History,
  CheckCircle2,
  Loader2,
  ArrowUpRight,
} from "lucide-react"
import { getTechCustomerBriefing } from "@/app/actions/tech-customers"
import type {
  TechCustomerBriefing,
  TechJobSummary,
} from "@/lib/tech/customer-types"
import { HEALTH_TEMPLATES } from "@/lib/health-profile-templates"
import { cn } from "@/lib/utils"
// Phase 7F — telemetry shell. Mounted below the jobs block so the
// console doubles as a site-health dashboard once sensors are live.
// Dormant today (see lib/tech/use-customer-telemetry.ts).
import { TechTelemetryPanel } from "./tech-telemetry-panel"

export function TechCustomerBriefingPanel({
  preorderId,
  selectedJobId,
  onSelectJob,
}: {
  preorderId: string | null
  selectedJobId: string | null
  /**
   * Emitted whenever the selected job changes. Callers receive the
   * full summary alongside the id so they can render job metadata
   * without a second fetch. `job` is null when selection clears or
   * when the customer has no jobs.
   */
  onSelectJob: (jobId: string | null, job: TechJobSummary | null) => void
}) {
  const [briefing, setBriefing] = useState<TechCustomerBriefing | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [isLoading, startLoad] = useTransition()

  const load = useCallback(() => {
    if (!preorderId) {
      setBriefing(null)
      return
    }
    startLoad(async () => {
      setErr(null)
      const res = await getTechCustomerBriefing(preorderId)
      if (res.success) {
        setBriefing(res.data)
        // Auto-select the first non-completed job as the active one.
        // If there isn't one, fall back to the newest job so the
        // notes panel has something to attach to. A tech can always
        // override by tapping a different row.
        const active =
          res.data.jobs.find(
            (j) =>
              j.work_status &&
              !["completed", "canceled"].includes(
                j.work_status.toLowerCase(),
              ),
          ) ?? res.data.jobs[0]
        onSelectJob(active?.hcp_id ?? null, active ?? null)
      } else {
        setBriefing(null)
        setErr(res.error)
      }
    })
    // onSelectJob is stable by contract from the parent (useCallback);
    // listing it would retrigger on every keystroke once the parent
    // ever changes unrelated state. Intentional omit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preorderId])

  useEffect(() => {
    load()
  }, [load])

  if (!preorderId) {
    return (
      <section
        aria-label="Customer briefing"
        className="flex h-full min-h-0 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card/40 px-6 py-10 text-center"
      >
        <User
          size={28}
          className="text-muted-foreground/30"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-foreground">
          Select a customer
        </p>
        <p className="max-w-[280px] text-xs leading-relaxed text-muted-foreground">
          Pick a row from the list to load their briefing, health profile,
          and active jobs.
        </p>
      </section>
    )
  }

  if (isLoading && !briefing) {
    return <BriefingSkeleton />
  }

  if (err) {
    return (
      <section
        aria-label="Customer briefing"
        className="flex h-full min-h-0 flex-col items-center justify-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 px-6 py-10 text-center"
      >
        <AlertTriangle
          size={22}
          className="text-destructive"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-foreground">
          Couldn&apos;t load briefing
        </p>
        <p className="max-w-[280px] text-xs leading-relaxed text-muted-foreground">
          {err}
        </p>
      </section>
    )
  }

  if (!briefing) return null

  return (
    <section
      aria-label="Customer briefing"
      className="flex h-full min-h-0 flex-col overflow-y-auto rounded-xl border border-border bg-card/60"
    >
      <IdentityBlock b={briefing} />
      <HealthBlock b={briefing} />
      <HistoryBlock b={briefing} />
      <JobsBlock
        jobs={briefing.jobs}
        selectedJobId={selectedJobId}
        onSelectJob={(id) => {
          const match = briefing.jobs.find((j) => j.hcp_id === id) ?? null
          onSelectJob(id, match)
        }}
      />
      {/*
        Telemetry shell — dormant until an integration lights up the
        hook. We render the block unconditionally so the panel's
        layout is stable; the "sensors not yet connected" empty
        state explains itself.
      */}
      <div className="border-t border-border p-4">
        <TechTelemetryPanel preorderId={preorderId} />
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------
// Sub-blocks
// ---------------------------------------------------------------------

function IdentityBlock({ b }: { b: TechCustomerBriefing }) {
  return (
    <header className="border-b border-border px-4 py-3.5">
      <h2 className="text-base font-semibold text-foreground">
        {b.full_name ?? "Unnamed customer"}
      </h2>
      {b.mirror_stale && (
        <p className="mt-1 inline-flex items-center gap-1 text-[10px] text-accent">
          <AlertTriangle size={10} aria-hidden="true" />
          Mirror may be stale — ask admin to refresh
        </p>
      )}
      <dl className="mt-2.5 flex flex-col gap-1.5 text-[11px] text-muted-foreground">
        {b.address && (
          <div className="flex items-start gap-2">
            <MapPin
              size={11}
              className="mt-0.5 flex-shrink-0"
              aria-hidden="true"
            />
            <dd className="break-words">
              {b.address}
              {b.zip ? `  ·  ${b.zip}` : ""}
            </dd>
          </div>
        )}
        {(b.phone || b.mobile_phone) && (
          <div className="flex items-center gap-2">
            <Phone size={11} className="flex-shrink-0" aria-hidden="true" />
            <dd className="flex flex-wrap items-center gap-2">
              {b.phone && (
                <a
                  href={`tel:${b.phone}`}
                  className="text-foreground underline-offset-2 hover:underline"
                >
                  {b.phone}
                </a>
              )}
              {b.mobile_phone && b.mobile_phone !== b.phone && (
                <a
                  href={`tel:${b.mobile_phone}`}
                  className="text-foreground underline-offset-2 hover:underline"
                >
                  {b.mobile_phone} (mobile)
                </a>
              )}
            </dd>
          </div>
        )}
        {b.email && (
          <div className="flex items-center gap-2">
            <Mail size={11} className="flex-shrink-0" aria-hidden="true" />
            <dd>
              <a
                href={`mailto:${b.email}`}
                className="text-foreground underline-offset-2 hover:underline"
              >
                {b.email}
              </a>
            </dd>
          </div>
        )}
      </dl>
      {b.hcp_tags.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1">
          <Tag
            size={10}
            className="text-muted-foreground"
            aria-hidden="true"
          />
          {b.hcp_tags.map((t) => (
            <span
              key={t}
              className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
            >
              {t}
            </span>
          ))}
        </div>
      )}
    </header>
  )
}

function HealthBlock({ b }: { b: TechCustomerBriefing }) {
  const h = b.health_profile
  // The template_key column is free TEXT in the DB; guard both the
  // null case and the "unknown key" case so a stale row doesn't
  // crash the render.
  const templateLabel = (() => {
    const key = h?.template_key
    if (!key) return null
    const template = (
      HEALTH_TEMPLATES as Record<string, { label?: string } | undefined>
    )[key]
    return template?.label ?? null
  })()
  return (
    <section
      aria-labelledby="tech-health-heading"
      className="border-b border-border px-4 py-3"
    >
      <div className="flex items-center gap-2">
        <Heart size={12} className="text-elevate-green" aria-hidden="true" />
        <h3
          id="tech-health-heading"
          className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Health profile
        </h3>
        <span className="ml-auto text-[10px] uppercase tracking-wider text-muted-foreground">
          EHA-private
        </span>
      </div>
      {!h ? (
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          No profile on file. Admin can create one from the customer drawer.
        </p>
      ) : (
        <div className="mt-2 flex flex-col gap-2">
          {templateLabel && (
            <div className="inline-flex w-fit items-center gap-1 rounded-full bg-elevate-green/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-elevate-green">
              {templateLabel}
            </div>
          )}
          {h.conditions.length > 0 && (
            <ul className="flex flex-wrap gap-1">
              {h.conditions.map((c, i) => (
                <li
                  key={i}
                  className="rounded-md border border-border bg-background/60 px-2 py-0.5 text-[11px] text-foreground"
                >
                  {c.label ?? "Condition"}
                  {c.severity ? (
                    <span className="ml-1 text-[10px] text-muted-foreground">
                      · {c.severity}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {h.sensitivities.length > 0 && (
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">Sensitivities:</span>{" "}
              {h.sensitivities.join(", ")}
            </p>
          )}
          {hasAnyThreshold(h) && (
            <dl className="grid grid-cols-3 gap-2 pt-1 text-[10px]">
              {hasHumidity(h) && (
                <ThresholdCell
                  label="Humidity"
                  value={`${h.preferred_humidity_min ?? "—"}–${h.preferred_humidity_max ?? "—"}%`}
                />
              )}
              {hasTemp(h) && (
                <ThresholdCell
                  label="Temp"
                  value={`${h.preferred_temp_min ?? "—"}–${h.preferred_temp_max ?? "—"} °F`}
                />
              )}
              {h.air_quality_threshold != null && (
                <ThresholdCell
                  label="AQI max"
                  value={`${h.air_quality_threshold}`}
                />
              )}
            </dl>
          )}
          {h.notes && (
            <p className="rounded-md border border-border bg-background/40 px-2 py-1.5 text-[11px] leading-relaxed text-muted-foreground">
              {h.notes}
            </p>
          )}
        </div>
      )}
    </section>
  )
}

function ThresholdCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col rounded-md border border-border bg-background/40 px-2 py-1.5">
      <span className="text-[9px] uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <span className="text-[11px] font-semibold tabular-nums text-foreground">
        {value}
      </span>
    </div>
  )
}

function hasAnyThreshold(h: NonNullable<TechCustomerBriefing["health_profile"]>) {
  return hasHumidity(h) || hasTemp(h) || h.air_quality_threshold != null
}
function hasHumidity(h: NonNullable<TechCustomerBriefing["health_profile"]>) {
  return h.preferred_humidity_min != null || h.preferred_humidity_max != null
}
function hasTemp(h: NonNullable<TechCustomerBriefing["health_profile"]>) {
  return h.preferred_temp_min != null || h.preferred_temp_max != null
}

function HistoryBlock({ b }: { b: TechCustomerBriefing }) {
  return (
    <section className="border-b border-border px-4 py-3">
      <div className="flex items-center gap-2">
        <History
          size={12}
          className="text-muted-foreground"
          aria-hidden="true"
        />
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Service history
        </h3>
      </div>
      <p className="mt-1.5 text-[11px] text-muted-foreground">
        <span className="font-semibold text-foreground">
          {b.completed_job_count}
        </span>{" "}
        prior completed visits
      </p>
    </section>
  )
}

function JobsBlock({
  jobs,
  selectedJobId,
  onSelectJob,
}: {
  jobs: TechJobSummary[]
  selectedJobId: string | null
  onSelectJob: (id: string | null) => void
}) {
  if (jobs.length === 0) {
    return (
      <section className="px-4 py-4">
        <div className="flex items-center gap-2">
          <Briefcase
            size={12}
            className="text-muted-foreground"
            aria-hidden="true"
          />
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Jobs
          </h3>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          No jobs on this customer yet.
        </p>
      </section>
    )
  }

  return (
    <section className="px-4 py-3" role="radiogroup" aria-label="Jobs">
      <div className="flex items-center gap-2">
        <Briefcase
          size={12}
          className="text-muted-foreground"
          aria-hidden="true"
        />
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Jobs
        </h3>
      </div>
      <ul className="mt-2 flex flex-col gap-1.5">
        {jobs.map((j) => {
          const selected = j.hcp_id === selectedJobId
          return (
            <li key={j.hcp_id} className="relative">
              {/* The chip is the primary selection control (drives
                  the notes panel on the right). The corner link is
                  the escape hatch to the full 7E detail page. Both
                  targets are large enough to hit on gloved hands. */}
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onSelectJob(j.hcp_id)}
                className={cn(
                  "flex w-full flex-col gap-1 rounded-lg border px-3 py-2 pr-10 text-left transition min-h-[56px]",
                  selected
                    ? "border-primary/50 bg-primary/10"
                    : "border-border bg-background/40 hover:bg-background",
                )}
              >
                <div className="flex items-center gap-2">
                  <StatusDot status={j.work_status} />
                  <span className="truncate text-xs font-medium text-foreground">
                    {j.job_type ?? "Service call"}
                  </span>
                  <span className="ml-auto text-[10px] text-muted-foreground">
                    {formatWhen(j)}
                  </span>
                </div>
                {j.description && (
                  <p className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                    {j.description}
                  </p>
                )}
              </button>
              <Link
                href={`/tech/jobs/${j.hcp_id}`}
                className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
                aria-label={`Open full page for ${j.job_type ?? "job"}`}
              >
                <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function StatusDot({ status }: { status: string | null }) {
  const s = (status ?? "").toLowerCase()
  if (s === "completed") {
    return (
      <CheckCircle2
        size={11}
        className="flex-shrink-0 text-elevate-green"
        aria-label="Completed"
      />
    )
  }
  if (s === "canceled") {
    return (
      <ClipboardList
        size={11}
        className="flex-shrink-0 text-muted-foreground"
        aria-label="Canceled"
      />
    )
  }
  if (s === "in progress") {
    return (
      <Clock
        size={11}
        className="flex-shrink-0 text-primary"
        aria-label="In progress"
      />
    )
  }
  return (
    <Clock
      size={11}
      className="flex-shrink-0 text-muted-foreground"
      aria-label={s || "Scheduled"}
    />
  )
}

/** Relative "in 2d" / "3m ago" label for the job chip. Purposefully
 *  terse — the row is tight and the tech mostly needs a temporal
 *  cue, not a formatted calendar string. */
function formatWhen(j: TechJobSummary): string {
  const iso = j.completed_at ?? j.scheduled_start
  if (!iso) return ""
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ""
  const delta = then - Date.now()
  const abs = Math.abs(delta)
  const MIN = 60_000
  const HR = 60 * MIN
  const DAY = 24 * HR
  let body: string
  if (abs < HR) body = `${Math.round(abs / MIN)}m`
  else if (abs < DAY) body = `${Math.round(abs / HR)}h`
  else body = `${Math.round(abs / DAY)}d`
  return delta >= 0 ? `in ${body}` : `${body} ago`
}

function BriefingSkeleton() {
  return (
    <section
      aria-label="Loading briefing"
      className="flex h-full min-h-0 flex-col gap-3 rounded-xl border border-border bg-card/60 p-4"
    >
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
        Loading briefing…
      </div>
      <div className="h-4 w-1/2 rounded bg-muted/40" />
      <div className="h-3 w-3/4 rounded bg-muted/30" />
      <div className="h-3 w-2/3 rounded bg-muted/30" />
      <div className="mt-3 h-14 rounded-lg bg-muted/20" />
      <div className="h-14 rounded-lg bg-muted/20" />
    </section>
  )
}
