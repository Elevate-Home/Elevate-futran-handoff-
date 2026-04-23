"use client"

/**
 * Phase 7C — Tech console top-level client component.
 *
 * IA (desktop, lg and up):
 *   ┌─────────────────┬─────────────────────┬──────────────────────┐
 *   │ Customer list   │ Customer briefing   │ Job notes + quick    │
 *   │ + search        │ + health + jobs     │ reference            │
 *   └─────────────────┴─────────────────────┴──────────────────────┘
 *
 * IA (mobile / below lg):
 *   Stacks into a single column. Tapping a customer scrolls to
 *   briefing; a sticky "Back to list" control stays pinned to the
 *   top of the selection so the tech can always get home. The notes
 *   panel sits below the briefing so the tech reads, then writes,
 *   without fighting tabbed navigation.
 *
 * State owned here:
 *   - selectedPreorderId: which list row is chosen.
 *   - selectedHcpJobId: which job row in the briefing is selected.
 *   - activeJob: the in-memory copy of the selected job summary,
 *     lifted so the notes panel can render it without a second
 *     round trip.
 *
 * The briefing panel is the source of truth for job metadata — it
 * reports the *currently-selected* job back up via onSelectJob,
 * passing along the full summary shape so this parent can feed it
 * straight into the notes panel.
 */

import { useCallback, useState } from "react"
import { Wrench, ChevronLeft } from "lucide-react"

import { TechCustomerListPanel } from "./tech-customer-list-panel"
import { TechCustomerBriefingPanel } from "./tech-customer-briefing-panel"
import { TechJobNotesPanel } from "./tech-job-notes-panel"
import { TechQuickReferenceCard } from "./tech-quick-reference-card"
import type {
  TechCustomerRow,
  TechJobSummary,
} from "@/lib/tech/customer-types"

export function TechConsolePage() {
  const [selectedPreorderId, setSelectedPreorderId] = useState<string | null>(
    null,
  )
  const [selectedRow, setSelectedRow] = useState<TechCustomerRow | null>(null)
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null)
  const [activeJob, setActiveJob] = useState<TechJobSummary | null>(null)

  const onSelectCustomer = useCallback((row: TechCustomerRow) => {
    setSelectedPreorderId(row.preorder_id)
    setSelectedRow(row)
    // Reset job selection; the briefing panel will pick a sensible
    // default after it fetches.
    setSelectedJobId(null)
    setActiveJob(null)
  }, [])

  // Briefing emits the job id AND the summary so the notes panel
  // doesn't need to re-fetch or re-derive anything.
  const onSelectJob = useCallback(
    (jobId: string | null, job?: TechJobSummary | null) => {
      setSelectedJobId(jobId)
      setActiveJob(job ?? null)
    },
    [],
  )

  const onBackToList = useCallback(() => {
    setSelectedPreorderId(null)
    setSelectedRow(null)
    setSelectedJobId(null)
    setActiveJob(null)
  }, [])

  return (
    <div className="flex flex-col gap-3 px-4 py-4 md:px-6 md:py-5">
      <Header />

      {/* Mobile: back-to-list chip above the content stack. Only
          renders while a customer is selected. */}
      {selectedPreorderId && (
        <button
          type="button"
          onClick={onBackToList}
          className="inline-flex w-fit items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-medium text-muted-foreground transition hover:text-foreground lg:hidden"
        >
          <ChevronLeft size={12} aria-hidden="true" />
          Back to list
        </button>
      )}

      {/* Mobile stacks column-wise, desktop uses a 12-col grid. Heights
          are constrained on lg+ so each column scrolls independently
          and the fixed shell header + bottom nav stays visible. */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-4">
        {/* Column 1: list. On mobile we hide it once a customer is
            selected so the briefing has the full viewport. */}
        <div
          className={`${
            selectedPreorderId ? "hidden lg:block" : "block"
          } lg:col-span-3 lg:max-h-[calc(100dvh-11rem)]`}
        >
          <TechCustomerListPanel
            selectedPreorderId={selectedPreorderId}
            onSelect={onSelectCustomer}
          />
        </div>

        {/* Column 2: briefing. */}
        <div className="lg:col-span-5 lg:max-h-[calc(100dvh-11rem)]">
          <TechCustomerBriefingPanel
            preorderId={selectedPreorderId}
            selectedJobId={selectedJobId}
            onSelectJob={onSelectJob}
          />
        </div>

        {/* Column 3: notes + quick reference. */}
        <div className="flex flex-col gap-3 lg:col-span-4 lg:max-h-[calc(100dvh-11rem)] lg:overflow-y-auto">
          <TechJobNotesPanel
            preorderId={selectedPreorderId}
            job={activeJob}
          />
          <TechQuickReferenceCard />
        </div>
      </div>

      {selectedRow && (
        <SelectedCustomerFooter row={selectedRow} />
      )}
    </div>
  )
}

function Header() {
  return (
    <header className="flex items-center gap-3">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10">
        <Wrench
          size={16}
          className="text-primary"
          aria-hidden="true"
        />
      </div>
      <div>
        <h1 className="text-base font-semibold text-foreground">
          Tech Console
        </h1>
        <p className="text-[11px] text-muted-foreground">
          Customer briefings, active jobs, and field-note writebacks.
        </p>
      </div>
    </header>
  )
}

/**
 * Subtle sticky footer on mobile that echoes who's selected — helps
 * orient techs who've scrolled deep into the briefing. Desktop
 * doesn't need it; the list column makes selection obvious.
 */
function SelectedCustomerFooter({ row }: { row: TechCustomerRow }) {
  return (
    <footer className="sticky bottom-0 z-10 -mx-4 border-t border-border bg-card/90 px-4 py-2 text-[11px] text-muted-foreground backdrop-blur lg:hidden">
      <span className="font-medium text-foreground">{row.full_name}</span>
      {row.address ? ` · ${row.address}` : ""}
    </footer>
  )
}
