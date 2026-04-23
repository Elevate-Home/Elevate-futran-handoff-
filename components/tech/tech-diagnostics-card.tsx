"use client"

/**
 * Phase 7.5 — AI diagnostic insights card.
 *
 * Purpose
 * -------
 * Give a field tech a short, model-generated list of "things to
 * verify on-site" for the current job. The output is explicitly
 * framed as starting points, not a diagnosis. Tech retains final
 * judgment.
 *
 * PHI policy (see also tech-ai.ts)
 * --------------------------------
 * The server action only sees the hcp_job's anonymized brief
 * (job_type + description + work_status). Health profile data is
 * NEVER sent to the model. The UI also includes a visible reminder
 * that these suggestions are not informed by customer health data.
 *
 * UX notes
 * --------
 * - Lazy load: we do NOT auto-fire on page mount. AI calls cost
 *   money and the tech may not need them. The card renders an
 *   empty "Generate suggestions" state until explicitly requested.
 * - One-shot per session: after a successful fetch we show the
 *   results. Re-running is available via the "Regenerate" action.
 * - Errors surface inline, not as toast — the tech may be on
 *   poor signal and need to see the failure context.
 */

import { useState, useTransition } from "react"
import {
  Sparkles,
  AlertTriangle,
  Loader2,
  Lightbulb,
  Info,
  RefreshCw,
} from "lucide-react"
import { suggestTechJobDiagnostics } from "@/app/actions/tech-ai"
import { cn } from "@/lib/utils"

type Item = { title: string; rationale: string }

export function TechDiagnosticsCard({ hcpJobId }: { hcpJobId: string }) {
  const [items, setItems] = useState<Item[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const onGenerate = () => {
    startTransition(async () => {
      setErr(null)
      const res = await suggestTechJobDiagnostics({ hcpJobId })
      if (res.success) {
        setItems(res.data.items)
      } else {
        setErr(res.error)
      }
    })
  }

  return (
    <section
      aria-label="AI diagnostic suggestions"
      className="flex flex-col gap-3 rounded-xl border border-border bg-card/60 p-4"
    >
      <header className="flex items-center gap-2">
        <Lightbulb
          size={14}
          className="text-primary"
          aria-hidden="true"
        />
        <h3 className="text-sm font-semibold text-foreground">
          Suggested checks
        </h3>
        <span className="ml-auto rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
          AI
        </span>
      </header>

      {/*
        Always-visible reminder. Kept compact so it doesn't crowd
        the results when they arrive.
      */}
      <div className="flex items-start gap-2 rounded-md border border-border bg-background/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
        <Info
          size={11}
          className="mt-0.5 flex-shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <span>
          Suggestions only. Verify each check on-site. Model does not
          see customer health data.
        </span>
      </div>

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

      {items === null && !err ? (
        // Initial state — the CTA.
        <button
          type="button"
          onClick={onGenerate}
          disabled={pending}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-4 py-2.5 text-sm font-semibold text-primary transition hover:bg-primary/15",
            pending && "opacity-60",
          )}
        >
          {pending ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles size={14} aria-hidden="true" />
          )}
          <span>
            {pending ? "Generating suggestions…" : "Generate suggestions"}
          </span>
        </button>
      ) : items && items.length === 0 ? (
        // Model returned nothing useful (brief too thin, e.g. no
        // job_type + no description). Tell the tech why.
        <div className="flex items-start gap-2 rounded-lg border border-border bg-background/40 px-3 py-2 text-[11px] text-muted-foreground">
          <Info size={11} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
          <span>
            Not enough context on this job to generate useful suggestions.
            Add a description in HCP and try again.
          </span>
        </div>
      ) : items ? (
        // Results.
        <ul className="flex flex-col gap-2">
          {items.map((item, idx) => (
            <li
              key={`${item.title}-${idx}`}
              className="flex flex-col gap-1 rounded-lg border border-border bg-background/40 p-3"
            >
              <p className="text-xs font-semibold text-foreground">
                {item.title}
              </p>
              <p className="text-[12px] leading-relaxed text-muted-foreground">
                {item.rationale}
              </p>
            </li>
          ))}
        </ul>
      ) : null}

      {/* Regenerate affordance — only shown once we have results. */}
      {items && items.length > 0 && (
        <button
          type="button"
          onClick={onGenerate}
          disabled={pending}
          className={cn(
            "mt-1 inline-flex min-h-[36px] items-center justify-center gap-1.5 self-start rounded-md border border-border bg-background px-3 py-1.5 text-[11px] font-semibold text-foreground transition hover:bg-muted",
            pending && "opacity-60",
          )}
        >
          {pending ? (
            <Loader2 size={11} className="animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw size={11} aria-hidden="true" />
          )}
          <span>{pending ? "Regenerating…" : "Regenerate"}</span>
        </button>
      )}
    </section>
  )
}
