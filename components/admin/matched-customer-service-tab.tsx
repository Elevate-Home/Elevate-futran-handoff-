"use client"

import { useState, useTransition } from "react"
import {
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Circle,
  Loader2,
  Send,
  Users,
  Briefcase,
  X,
} from "lucide-react"

import {
  pushMatchedCustomerNote,
  scheduleMatchedCustomerVisit,
} from "@/app/actions/admin-matched-customers"
import type {
  MatchedCustomerDetail,
  MatchedCustomerJob,
} from "@/lib/admin/matched-customer-types"
import { formatRelativeShort } from "./matched-customer-detail-drawer"
// Phase 7.5 — per-job tech assignment block. Rendered inside the
// expanded JobRow so admins can manage assignments next to notes +
// line items, in context.
import { MatchedJobAssignmentsBlock } from "./matched-job-assignments-block"

/**
 * Service tab — chronological list of hcp_jobs for this matched
 * customer. Each row is expandable; the expanded panel shows notes,
 * line items, and a per-job "Push note" composer that queues a
 * `job.note` write-back.
 *
 * The tab also exposes a "Schedule a Visit" button that opens a
 * small dialog for enqueueing a `job.create` writeback. The live
 * writeback worker POSTs to HCP on its next tick and invalidates
 * the mirror, so the new job lands in this list automatically.
 */
export function MatchedCustomerServiceTab({
  detail,
  onReload,
}: {
  detail: MatchedCustomerDetail
  onReload: () => void
}) {
  const [scheduleOpen, setScheduleOpen] = useState(false)

  return (
    <div className="flex flex-col gap-3">
      {/*
        Action bar: Schedule a Visit lives at the top of the tab so
        dispatchers have a stable location to reach it regardless of
        how many jobs the customer has. On an empty tab this also
        gives them something to DO — otherwise the empty state is
        just "nothing's happened, come back later."
      */}
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Jobs
        </h3>
        <button
          type="button"
          onClick={() => setScheduleOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-[var(--elevate-yellow,#fbbf24)]/10 px-2.5 py-1 text-[11px] font-semibold text-[var(--elevate-yellow,#fbbf24)] transition hover:bg-[var(--elevate-yellow,#fbbf24)]/20"
        >
          <CalendarPlus size={12} />
          Schedule a Visit
        </button>
      </div>

      {detail.jobs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-background/40 p-8 text-center">
          <Briefcase
            size={18}
            className="mx-auto mb-2 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="text-sm font-semibold text-foreground">No jobs yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            When HCP schedules a job for this customer it will mirror here
            via the webhook. Use Schedule a Visit to queue a new one, or
            Refresh if you just created one in HCP directly.
          </p>
        </div>
      ) : (
        detail.jobs.map((job) => (
          <JobRow
            key={job.hcp_id}
            job={job}
            preorderId={detail.preorder_id}
            onQueued={onReload}
          />
        ))
      )}

      {scheduleOpen && (
        <ScheduleVisitDialog
          preorderId={detail.preorder_id}
          onClose={() => setScheduleOpen(false)}
          onQueued={() => {
            setScheduleOpen(false)
            onReload()
          }}
        />
      )}
    </div>
  )
}

function JobRow({
  job,
  preorderId,
  onQueued,
}: {
  job: MatchedCustomerJob
  preorderId: string
  onQueued: () => void
}) {
  const [expanded, setExpanded] = useState(false)

  const done = Boolean(job.completed_at) || job.work_status === "completed"
  const money =
    job.total_amount_cents !== null
      ? `$${(job.total_amount_cents / 100).toFixed(2)}`
      : null

  return (
    <div className="rounded-xl border border-border bg-background/40">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left transition hover:bg-background/70"
      >
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 text-muted-foreground">
            {done ? (
              <CheckCircle2 size={14} className="text-green-400" />
            ) : (
              <Circle size={14} />
            )}
          </div>
          <div className="flex min-w-0 flex-col">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-foreground">
                {job.job_type ?? "Job"}
              </p>
              {job.work_status && (
                <span className="rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {job.work_status.replace(/_/g, " ")}
                </span>
              )}
            </div>
            {job.description && (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {job.description}
              </p>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
              {job.scheduled_start && (
                <span className="inline-flex items-center gap-1">
                  <Calendar size={11} />
                  {new Date(job.scheduled_start).toLocaleDateString(
                    undefined,
                    {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    },
                  )}
                </span>
              )}
              {job.completed_at && (
                <span className="text-green-400">
                  completed {formatRelativeShort(job.completed_at)}
                </span>
              )}
              <code className="rounded bg-background/80 px-1 text-[10px]">
                {job.hcp_id}
              </code>
            </div>
          </div>
        </div>
        <div className="flex flex-none flex-col items-end gap-1">
          {money && (
            <span className="text-sm font-semibold text-foreground">
              {money}
            </span>
          )}
          {job.line_items.length > 0 && (
            <span className="text-[10px] text-muted-foreground">
              {job.line_items.length} line item
              {job.line_items.length === 1 ? "" : "s"}
            </span>
          )}
        </div>
      </button>

      {expanded && (
        <div className="flex flex-col gap-3 border-t border-border px-4 py-3">
          {/*
            Phase 7.5: per-tech assignment surface. Lives above
            notes/line-items because "who is going" is the first
            question a dispatcher has when opening a job.
          */}
          <MatchedJobAssignmentsBlock hcpJobId={job.hcp_id} />
          {job.assigned_employees?.length ? null : null}
          {job.notes && (
            <div>
              <h4 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                HCP notes
              </h4>
              <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                {job.notes}
              </p>
            </div>
          )}

          {job.line_items.length > 0 && (
            <div>
              <h4 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Line items
              </h4>
              <ul className="flex flex-col gap-1">
                {job.line_items.map((li, i) => (
                  <li
                    key={i}
                    className="flex items-start justify-between gap-3 rounded border border-border bg-background/60 px-2 py-1.5 text-xs"
                  >
                    <span className="min-w-0 truncate text-foreground">
                      {li.name ?? li.description ?? "(unnamed)"}
                      {li.quantity && li.quantity !== 1 ? (
                        <span className="text-muted-foreground">
                          {" "}
                          × {li.quantity}
                        </span>
                      ) : null}
                    </span>
                    {li.total !== null && li.total !== undefined && (
                      <span className="flex-none text-muted-foreground">
                        ${Number(li.total).toFixed(2)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <JobNoteComposer
            preorderId={preorderId}
            hcpJobId={job.hcp_id}
            onQueued={onQueued}
          />
        </div>
      )}
    </div>
  )
}

function JobNoteComposer({
  preorderId,
  hcpJobId,
  onQueued,
}: {
  preorderId: string
  hcpJobId: string
  onQueued: () => void
}) {
  const [text, setText] = useState("")
  const [pending, startTransition] = useTransition()
  const [msg, setMsg] = useState<string | null>(null)

  const disabled = pending || text.trim().length === 0

  const submit = () => {
    if (disabled) return
    startTransition(async () => {
      setMsg(null)
      const res = await pushMatchedCustomerNote({
        preorderId,
        scope: "job",
        hcpJobId,
        text,
      })
      if (!res.success) {
        setMsg(res.error)
        return
      }
      setText("")
      setMsg("Queued for HCP write-back.")
      onQueued()
      window.setTimeout(() => setMsg(null), 3000)
    })
  }

  return (
    <div className="rounded-lg border border-border bg-background/60 p-2.5">
      <div className="mb-1 flex items-center justify-between">
        <h4 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Add job note
        </h4>
        <span className="text-[10px] text-muted-foreground">
          {text.length}/4000
        </span>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, 4000))}
        rows={2}
        placeholder="Append a note to this HCP job…"
        aria-label="HCP job note"
        className="w-full rounded border border-border bg-background px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-[var(--elevate-yellow,#fbbf24)] focus:outline-none focus:ring-1 focus:ring-[var(--elevate-yellow,#fbbf24)]/40"
      />
      <div className="mt-2 flex items-center justify-between">
        {msg ? (
          <span className="text-[10px] text-muted-foreground">{msg}</span>
        ) : (
          <span className="text-[10px] text-muted-foreground">
            Queued for the next HCP writeback tick.
          </span>
        )}
        <button
          type="button"
          onClick={submit}
          disabled={disabled}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-[var(--elevate-yellow,#fbbf24)]/10 px-2.5 py-1 text-[11px] font-semibold text-[var(--elevate-yellow,#fbbf24)] transition hover:bg-[var(--elevate-yellow,#fbbf24)]/20 disabled:opacity-50"
        >
          {pending ? (
            <Loader2 size={11} className="animate-spin" />
          ) : (
            <Send size={11} />
          )}
          Queue
        </button>
      </div>
    </div>
  )
}

// Icon exported inline only so TS doesn't flag it unused — we keep
// the import alive for future assignee rendering without noise.
void Users

/**
 * Schedule-a-Visit dialog. A small modal over the drawer that
 * captures job type, description, and an optional schedule window,
 * then enqueues a `job.create` writeback. The live worker picks it
 * up on the next tick.
 *
 * Intentionally minimal: no calendar widget, no duration presets,
 * no technician assignment. Those belong on a full-fat scheduling
 * surface; this is the "I need an HCP shell for this customer in
 * the queue right now" action a dispatcher needs mid-conversation.
 */
function ScheduleVisitDialog({
  preorderId,
  onClose,
  onQueued,
}: {
  preorderId: string
  onClose: () => void
  onQueued: () => void
}) {
  const [jobType, setJobType] = useState("")
  const [description, setDescription] = useState("")
  const [scheduledStart, setScheduledStart] = useState("")
  const [scheduledEnd, setScheduledEnd] = useState("")
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const canSubmit =
    !pending && (jobType.trim().length > 0 || description.trim().length > 0)

  // Convert a <input type="datetime-local"> value to ISO. The input
  // gives us "YYYY-MM-DDTHH:mm" in the user's local time zone; new
  // Date(str) parses that as local time and .toISOString() produces
  // a correct UTC wire value. Empty string → null so the server
  // treats the field as absent rather than "1970".
  const toIso = (v: string): string | null => {
    if (!v) return null
    const t = Date.parse(v)
    return Number.isNaN(t) ? null : new Date(t).toISOString()
  }

  const submit = () => {
    if (!canSubmit) return
    startTransition(async () => {
      setError(null)
      const res = await scheduleMatchedCustomerVisit({
        preorderId,
        jobType: jobType.trim() || null,
        description: description.trim() || null,
        scheduledStartIso: toIso(scheduledStart),
        scheduledEndIso: toIso(scheduledEnd),
      })
      if (!res.success) {
        setError(res.error)
        return
      }
      onQueued()
    })
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-visit-title"
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-border bg-background shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <div className="flex items-center gap-2">
            <CalendarPlus size={14} className="text-[var(--elevate-yellow,#fbbf24)]" />
            <h2
              id="schedule-visit-title"
              className="text-sm font-semibold text-foreground"
            >
              Schedule a Visit
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1 text-muted-foreground transition hover:bg-background/70 hover:text-foreground"
          >
            <X size={14} />
          </button>
        </div>

        <div className="flex flex-col gap-3 px-5 py-4">
          <p className="text-[11px] text-muted-foreground">
            Queues a <code className="rounded bg-background/80 px-1">job.create</code>{" "}
            writeback. The HCP worker picks it up on the next tick and
            creates the job in Housecall Pro; the mirror refreshes so the
            new job appears in this list.
          </p>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Job type
            </span>
            <input
              type="text"
              value={jobType}
              onChange={(e) => setJobType(e.target.value.slice(0, 120))}
              placeholder="e.g. Maintenance visit, IAQ install"
              className="rounded border border-border bg-background px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-[var(--elevate-yellow,#fbbf24)] focus:outline-none focus:ring-1 focus:ring-[var(--elevate-yellow,#fbbf24)]/40"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span>Description</span>
              <span className="font-normal normal-case tracking-normal text-muted-foreground/70">
                {description.length}/4000
              </span>
            </span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, 4000))}
              rows={3}
              placeholder="What is this visit for? Any access notes?"
              className="rounded border border-border bg-background px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-[var(--elevate-yellow,#fbbf24)] focus:outline-none focus:ring-1 focus:ring-[var(--elevate-yellow,#fbbf24)]/40"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Start (optional)
              </span>
              <input
                type="datetime-local"
                value={scheduledStart}
                onChange={(e) => setScheduledStart(e.target.value)}
                className="rounded border border-border bg-background px-2 py-1.5 text-xs text-foreground focus:border-[var(--elevate-yellow,#fbbf24)] focus:outline-none focus:ring-1 focus:ring-[var(--elevate-yellow,#fbbf24)]/40"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                End (optional)
              </span>
              <input
                type="datetime-local"
                value={scheduledEnd}
                onChange={(e) => setScheduledEnd(e.target.value)}
                className="rounded border border-border bg-background px-2 py-1.5 text-xs text-foreground focus:border-[var(--elevate-yellow,#fbbf24)] focus:outline-none focus:ring-1 focus:ring-[var(--elevate-yellow,#fbbf24)]/40"
              />
            </label>
          </div>
          <p className="text-[10px] text-muted-foreground">
            Leave schedule blank to create the job in &quot;needs
            scheduling&quot; state — dispatch can book it later.
          </p>

          {error && (
            <div className="rounded border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-[11px] text-destructive">
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border bg-background/40 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="rounded-md border border-border bg-background px-3 py-1.5 text-[11px] font-semibold text-muted-foreground transition hover:bg-background/70 hover:text-foreground disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!canSubmit}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-[var(--elevate-yellow,#fbbf24)]/10 px-3 py-1.5 text-[11px] font-semibold text-[var(--elevate-yellow,#fbbf24)] transition hover:bg-[var(--elevate-yellow,#fbbf24)]/20 disabled:opacity-50"
          >
            {pending ? (
              <Loader2 size={11} className="animate-spin" />
            ) : (
              <CalendarPlus size={11} />
            )}
            Queue visit
          </button>
        </div>
      </div>
    </div>
  )
}
