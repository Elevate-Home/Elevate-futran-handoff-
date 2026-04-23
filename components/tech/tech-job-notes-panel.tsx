"use client"

/**
 * Phase 7C — Column 3 of the tech console: active-job summary +
 * "push note to HCP" writeback.
 *
 * Wire:
 *   1. Parent passes `preorderId` + `jobId` + the matching
 *      TechJobSummary (or null).
 *   2. Tech types a note, the textarea counter ticks to 4000, then
 *      the submit button enqueues a job.note writeback.
 *   3. On success we clear the textarea and show an ephemeral
 *      "Queued — admin will sync to HCP." banner. We don't wait for
 *      the worker round-trip; the admin write-back queue surface is
 *      the source of truth for completion.
 *
 * Intentional non-features for v1:
 *   - No voice capture (sandbox had it; we'll ship that once the
 *     Web Speech API integration has an edit-review UX).
 *   - No AI draft (also deferred — the current summary in the
 *     sandbox is a fake template).
 */

import { useState, useTransition } from "react"
import {
  Briefcase,
  Send,
  StickyNote,
  AlertTriangle,
  CheckCircle2,
  Clock,
  DollarSign,
  Sparkles,
  Loader2,
  Check,
  X,
} from "lucide-react"
import { pushTechJobNote } from "@/app/actions/tech-customers"
import { summarizeTechJobNote } from "@/app/actions/tech-ai"
import type { TechJobSummary } from "@/lib/tech/customer-types"
import { cn } from "@/lib/utils"
// Phase 7.5 — on-device voice dictation. Transcript is appended into
// the same free-text note payload that ships through the writeback
// queue. No audio ever leaves the device.
import { VoiceDictateButton } from "./voice-dictate-button"

const MAX_NOTE_LEN = 4000

export function TechJobNotesPanel({
  preorderId,
  job,
}: {
  preorderId: string | null
  job: TechJobSummary | null
}) {
  const [note, setNote] = useState("")
  const [err, setErr] = useState<string | null>(null)
  const [lastQueuedId, setLastQueuedId] = useState<string | null>(null)
  const [isSubmitting, startSubmit] = useTransition()
  // Phase 7.5 — AI "clean up" state. When `aiPreview` is non-null we
  // render a compare-and-accept panel in place of the textarea; the
  // tech can accept (swaps into `note`) or reject (keeps original).
  const [isSummarizing, startSummarize] = useTransition()
  const [aiPreview, setAiPreview] = useState<{
    original: string
    summary: string
    charactersSaved: number
  } | null>(null)
  const [aiError, setAiError] = useState<string | null>(null)

  if (!preorderId) {
    return (
      <section
        aria-label="Job notes"
        className="flex h-full min-h-0 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card/40 px-6 py-10 text-center"
      >
        <StickyNote
          size={26}
          className="text-muted-foreground/30"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-foreground">
          No customer selected
        </p>
        <p className="max-w-[240px] text-xs leading-relaxed text-muted-foreground">
          Notes you push from here append to the HCP job. Select a customer
          to begin.
        </p>
      </section>
    )
  }

  if (!job) {
    return (
      <section
        aria-label="Job notes"
        className="flex h-full min-h-0 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card/40 px-6 py-10 text-center"
      >
        <Briefcase
          size={26}
          className="text-muted-foreground/30"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-foreground">
          Pick a job to attach notes
        </p>
        <p className="max-w-[240px] text-xs leading-relaxed text-muted-foreground">
          This customer has no jobs, or none is selected. Choose one from
          the briefing.
        </p>
      </section>
    )
  }

  const trimmedLen = note.trim().length
  const canSubmit = trimmedLen > 0 && trimmedLen <= MAX_NOTE_LEN && !isSubmitting
  // Floor of 20 chars matches the server-side guard in summarizeTechJobNote.
  const canSummarize =
    trimmedLen >= 20 && !isSummarizing && !isSubmitting && !aiPreview

  const onSummarize = () => {
    if (!canSummarize) return
    startSummarize(async () => {
      setAiError(null)
      const res = await summarizeTechJobNote({
        preorderId,
        hcpJobId: job.hcp_id,
        text: note,
      })
      if (res.success) {
        setAiPreview({
          original: note,
          summary: res.data.summary,
          charactersSaved: res.data.charactersSaved,
        })
      } else {
        setAiError(res.error)
      }
    })
  }

  const acceptAiSummary = () => {
    if (!aiPreview) return
    setNote(aiPreview.summary)
    setAiPreview(null)
  }

  const rejectAiSummary = () => {
    setAiPreview(null)
  }

  const onSubmit = () => {
    if (!canSubmit) return
    startSubmit(async () => {
      setErr(null)
      setLastQueuedId(null)
      const res = await pushTechJobNote({
        preorderId,
        hcpJobId: job.hcp_id,
        text: note,
      })
      if (res.success) {
        setNote("")
        setLastQueuedId(res.data.queuedId)
      } else {
        setErr(res.error)
      }
    })
  }

  return (
    <section
      aria-label="Job notes"
      className="flex h-full min-h-0 flex-col gap-3 rounded-xl border border-border bg-card/60 p-4"
    >
      <header>
        <div className="flex items-center gap-2">
          <Briefcase size={14} className="text-primary" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-foreground">
            {job.job_type ?? "Service call"}
          </h3>
          {job.work_status && <StatusPill status={job.work_status} />}
        </div>
        {job.description && (
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            {job.description}
          </p>
        )}
        <dl className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
          {job.scheduled_start && (
            <MetaCell
              icon={Clock}
              label="Scheduled"
              value={formatDateTime(job.scheduled_start)}
            />
          )}
          {job.completed_at && (
            <MetaCell
              icon={CheckCircle2}
              label="Completed"
              value={formatDateTime(job.completed_at)}
            />
          )}
          {typeof job.total_amount_cents === "number" && (
            <MetaCell
              icon={DollarSign}
              label="Total"
              value={formatMoney(job.total_amount_cents)}
            />
          )}
        </dl>
        {job.notes && (
          <div className="mt-2.5 rounded-md border border-border bg-background/40 px-2 py-1.5">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Existing HCP notes
            </p>
            <p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-foreground">
              {job.notes}
            </p>
          </div>
        )}
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-2">
        <label
          htmlFor="tech-job-note"
          className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
        >
          New note
        </label>
        {aiPreview ? (
          // AI preview mode: side-by-side compare with accept/reject.
          // On narrow viewports the two blocks stack. Tech must make
          // an explicit choice — we don't silently auto-accept.
          <div className="flex min-h-[140px] flex-1 flex-col gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
            <div className="flex items-center gap-1.5">
              <Sparkles
                size={12}
                className="text-primary"
                aria-hidden="true"
              />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                AI cleaned-up version
              </span>
              {aiPreview.charactersSaved > 0 && (
                <span className="ml-auto text-[10px] text-muted-foreground">
                  -{aiPreview.charactersSaved} chars
                </span>
              )}
            </div>
            <p className="whitespace-pre-wrap rounded-md border border-border bg-background px-3 py-2 text-sm leading-relaxed text-foreground">
              {aiPreview.summary}
            </p>
            <details className="text-[11px] text-muted-foreground">
              <summary className="cursor-pointer select-none">
                Show original
              </summary>
              <p className="mt-1 whitespace-pre-wrap rounded-md border border-border bg-background/40 px-3 py-2 text-[12px] leading-relaxed text-muted-foreground">
                {aiPreview.original}
              </p>
            </details>
            <div className="mt-auto flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={acceptAiSummary}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90"
              >
                <Check size={14} aria-hidden="true" />
                Use this
              </button>
              <button
                type="button"
                onClick={rejectAiSummary}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
              >
                <X size={14} aria-hidden="true" />
                Keep original
              </button>
            </div>
          </div>
        ) : (
          <textarea
            id="tech-job-note"
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, MAX_NOTE_LEN))}
            placeholder="Findings, recommendations, next steps…"
            className="min-h-[140px] flex-1 resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
            maxLength={MAX_NOTE_LEN}
            disabled={isSubmitting || isSummarizing}
          />
        )}
        {/*
          Voice dictation lives here — directly under the textarea,
          above the character counter. Pressing "stop" appends the
          final transcript into the current note value, respecting
          the 4000-char cap. Unsupported browsers render nothing; the
          textarea still works unchanged.
        */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <VoiceDictateButton
              onTranscript={(text) => {
                setNote((prev) => {
                  if (prev.length >= MAX_NOTE_LEN) return prev
                  const sep =
                    prev.length === 0 || /\s$/.test(prev) ? "" : " "
                  return (prev + sep + text).slice(0, MAX_NOTE_LEN)
                })
              }}
              disabled={isSubmitting || isSummarizing || aiPreview !== null}
            />
            {/*
              "Clean up with AI" — Claude Opus 4.6 via the AI Gateway,
              gated behind the server action. Disabled while the
              preview panel is open so the tech has to resolve it
              before regenerating.
            */}
            <button
              type="button"
              onClick={onSummarize}
              disabled={!canSummarize}
              className={cn(
                "inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition",
                canSummarize
                  ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15"
                  : "border-border bg-muted text-muted-foreground",
              )}
              aria-label="Clean up note with AI"
            >
              {isSummarizing ? (
                <Loader2
                  size={12}
                  className="animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Sparkles size={12} aria-hidden="true" />
              )}
              <span>{isSummarizing ? "Cleaning…" : "Clean up"}</span>
            </button>
          </div>
          <span
            className={cn(
              "tabular-nums text-[10px] text-muted-foreground",
              trimmedLen > MAX_NOTE_LEN - 200 && "text-accent",
            )}
          >
            {trimmedLen}/{MAX_NOTE_LEN}
          </span>
        </div>
        {aiError && (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-[11px] text-foreground">
            <AlertTriangle
              size={12}
              className="mt-0.5 flex-shrink-0 text-destructive"
              aria-hidden="true"
            />
            <span>{aiError}</span>
          </div>
        )}
        <p className="text-[10px] text-muted-foreground">
          Pushes to the HCP job — customer may see this.
        </p>

        {err && (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-[11px] text-foreground">
            <AlertTriangle
              size={12}
              className="mt-0.5 flex-shrink-0 text-destructive"
              aria-hidden="true"
            />
            <span>{err}</span>
          </div>
        )}
        {lastQueuedId && !err && (
          <div className="flex items-start gap-2 rounded-lg border border-elevate-green/30 bg-elevate-green/5 px-3 py-2 text-[11px] text-foreground">
            <CheckCircle2
              size={12}
              className="mt-0.5 flex-shrink-0 text-elevate-green"
              aria-hidden="true"
            />
            <span>
              Queued. The admin writeback worker will sync this to HCP.
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={onSubmit}
          disabled={!canSubmit}
          className={cn(
            "mt-1 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition",
            canSubmit
              ? "bg-primary text-primary-foreground hover:bg-primary/90"
              : "bg-muted text-muted-foreground",
          )}
        >
          <Send size={14} aria-hidden="true" />
          {isSubmitting ? "Pushing…" : "Push note to HCP"}
        </button>
      </div>
    </section>
  )
}

function MetaCell({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Clock
  label: string
  value: string
}) {
  return (
    <div className="flex items-center gap-1.5 rounded-md border border-border bg-background/40 px-2 py-1">
      <Icon
        size={11}
        className="flex-shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <div className="flex min-w-0 flex-col">
        <span className="text-[9px] uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        <span className="truncate text-[11px] font-medium text-foreground">
          {value}
        </span>
      </div>
    </div>
  )
}

function StatusPill({ status }: { status: string }) {
  const s = status.toLowerCase()
  const tone =
    s === "completed"
      ? "bg-elevate-green/15 text-elevate-green"
      : s === "in progress"
        ? "bg-primary/15 text-primary"
        : s === "canceled"
          ? "bg-muted text-muted-foreground"
          : "bg-secondary text-muted-foreground"
  return (
    <span
      className={cn(
        "ml-auto rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
        tone,
      )}
    >
      {status}
    </span>
  )
}

function formatDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
}

function formatMoney(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`
}
