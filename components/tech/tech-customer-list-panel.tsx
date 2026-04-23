"use client"

/**
 * Phase 7C — Column 1 of the tech console: customer search + list.
 *
 * Own its own state on purpose:
 *   - Debounced search query (250ms) → refetches the full list.
 *   - Controlled `selectedPreorderId` lives in the parent; this
 *     component only emits select events.
 *
 * The "active job" heuristic is simple: a customer has an active job
 * chip iff active_job_count > 0. We don't distinguish "scheduled for
 * today" from "next week" here — the briefing column does that with
 * the full job list once a customer is selected.
 */

import { useCallback, useEffect, useMemo, useState, useTransition } from "react"
import {
  Search,
  User,
  Heart,
  Briefcase,
  Loader2,
  AlertTriangle,
} from "lucide-react"
import { listTechCustomers } from "@/app/actions/tech-customers"
import type { TechCustomerRow } from "@/lib/tech/customer-types"
import { cn } from "@/lib/utils"

export function TechCustomerListPanel({
  selectedPreorderId,
  onSelect,
}: {
  selectedPreorderId: string | null
  onSelect: (row: TechCustomerRow) => void
}) {
  const [rows, setRows] = useState<TechCustomerRow[]>([])
  const [query, setQuery] = useState("")
  const [debouncedQuery, setDebouncedQuery] = useState("")
  const [err, setErr] = useState<string | null>(null)
  const [isLoading, startLoad] = useTransition()

  // Debounce the query. 250ms is the right amount of jitter for a
  // field-tech phone — fast enough that scrubbing feels live, slow
  // enough that we don't slam the action on every keystroke.
  useEffect(() => {
    const id = setTimeout(() => setDebouncedQuery(query.trim()), 250)
    return () => clearTimeout(id)
  }, [query])

  const load = useCallback(() => {
    startLoad(async () => {
      setErr(null)
      const res = await listTechCustomers({
        query: debouncedQuery || null,
      })
      if (res.success) setRows(res.data)
      else setErr(res.error)
    })
  }, [debouncedQuery])

  useEffect(() => {
    load()
  }, [load])

  const count = useMemo(() => rows.length, [rows])

  return (
    <section
      aria-label="Customer list"
      className="flex h-full min-h-0 flex-col rounded-xl border border-border bg-card/60"
    >
      <div className="border-b border-border px-4 py-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Customers
          </h3>
          <span className="text-[10px] tabular-nums text-muted-foreground">
            {isLoading ? "…" : `${count}`}
          </span>
        </div>
        <div className="relative mt-2.5">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            inputMode="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name, email, address, phone…"
            aria-label="Search customers"
            className="min-h-[44px] w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {err && (
          <div className="m-3 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-foreground">
            <AlertTriangle
              size={12}
              className="mt-0.5 flex-shrink-0 text-destructive"
              aria-hidden="true"
            />
            <span>{err}</span>
          </div>
        )}

        {!err && !isLoading && rows.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <User
              size={22}
              className="text-muted-foreground/30"
              aria-hidden="true"
            />
            <p className="text-xs font-medium text-foreground">
              No matched customers
            </p>
            <p className="max-w-[220px] text-[11px] leading-relaxed text-muted-foreground">
              {debouncedQuery
                ? "No matches for that search. Try a different name or address."
                : "Paid preorders matched to HCP will appear here as they sync."}
            </p>
          </div>
        )}

        {isLoading && rows.length === 0 && (
          <div className="flex items-center justify-center gap-2 px-4 py-10 text-xs text-muted-foreground">
            <Loader2
              size={14}
              className="animate-spin"
              aria-hidden="true"
            />
            Loading…
          </div>
        )}

        <ul className="flex flex-col gap-1 px-2 pb-2 pt-1">
          {rows.map((r) => {
            const isSelected = r.preorder_id === selectedPreorderId
            return (
              <li key={r.preorder_id}>
                <button
                  type="button"
                  onClick={() => onSelect(r)}
                  className={cn(
                    "flex w-full min-h-[68px] flex-col gap-1 rounded-lg border px-3 py-2 text-left transition",
                    isSelected
                      ? "border-primary/40 bg-primary/10"
                      : "border-transparent bg-background/40 hover:border-border hover:bg-background",
                  )}
                  aria-pressed={isSelected}
                >
                  <div className="flex items-center gap-2">
                    <User
                      size={12}
                      className={cn(
                        "flex-shrink-0",
                        isSelected ? "text-primary" : "text-muted-foreground",
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate text-sm font-medium text-foreground">
                      {r.full_name ?? "Unnamed"}
                    </span>
                  </div>
                  {r.address && (
                    <p className="truncate text-[11px] text-muted-foreground">
                      {r.address}
                      {r.zip ? `  ·  ${r.zip}` : ""}
                    </p>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {r.active_job_count > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
                        <Briefcase size={9} aria-hidden="true" />
                        {r.active_job_count} active
                      </span>
                    )}
                    {r.has_health_profile && (
                      <span
                        className="inline-flex items-center gap-1 rounded-full bg-elevate-green/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-elevate-green"
                        title="Health profile on file (EHA-private)"
                      >
                        <Heart size={9} aria-hidden="true" />
                        Health
                      </span>
                    )}
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
