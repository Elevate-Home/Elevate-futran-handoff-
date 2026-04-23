"use client"

/**
 * Dry-run panel — sibling of HcpBackfillPanel on the Mirror Sync page.
 *
 * Walks up to N of the oldest pending writeback rows, validates each
 * payload against its kind-specific shape, and shows WHAT WOULD have
 * been sent to Housecall Pro if the Phase 7 worker were live. No
 * queue state is mutated and no HCP calls are made.
 *
 * Purpose: Phase 7 will flip the worker on; any malformed row already
 * sitting in the queue would immediately error against the real API.
 * This surface lets ops find and cancel those rows first.
 */

import { useState, useTransition } from "react"
import { FlaskConical, Play, AlertTriangle, CheckCircle2 } from "lucide-react"
import { dryRunWritebackBatchAction } from "@/app/actions/admin-hcp-writebacks"
import type { DryRunReport } from "@/lib/hcp/writeback"

const DEFAULT_LIMIT = 10

export function HcpWritebackDryRunPanel() {
  const [report, setReport] = useState<DryRunReport | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [isRunning, startRun] = useTransition()

  const run = () => {
    startRun(async () => {
      setErr(null)
      const res = await dryRunWritebackBatchAction(DEFAULT_LIMIT)
      if (!res.success) {
        setErr(res.error)
        setReport(null)
        return
      }
      setReport(res.data)
    })
  }

  return (
    <section className="rounded-lg border border-border bg-background/40 p-4">
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="rounded-md bg-info/10 p-2 text-info">
            <FlaskConical size={14} aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Writeback Dry-run
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Validate the next {DEFAULT_LIMIT} pending rows against their
              per-kind shape and simulate the HCP request that WOULD fire.
              Nothing is sent and no queue state changes.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={isRunning}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
        >
          <Play size={11} />
          {isRunning
            ? "Running…"
            : `Dry-run next ${DEFAULT_LIMIT}`}
        </button>
      </header>

      {err && (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">
          <AlertTriangle size={12} className="mt-0.5 flex-none" />
          <span>{err}</span>
        </div>
      )}

      {report && (
        <div className="mt-4 space-y-3">
          <DryRunSummary report={report} />
          {report.rows.length > 0 && <DryRunTable report={report} />}
          {report.rows.length === 0 && (
            <p className="rounded-md border border-dashed border-border bg-background/60 px-3 py-6 text-center text-xs text-muted-foreground">
              No pending writebacks to dry-run.
            </p>
          )}
        </div>
      )}
    </section>
  )
}

function DryRunSummary({ report }: { report: DryRunReport }) {
  const allClean = report.invalid === 0 && report.attempted > 0
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="rounded-md border border-border bg-background/60 px-2 py-1 font-medium text-foreground">
        {report.attempted} checked
      </span>
      <span className="inline-flex items-center gap-1 rounded-md border border-success/30 bg-success/10 px-2 py-1 font-medium text-success">
        <CheckCircle2 size={10} />
        {report.valid} valid
      </span>
      {report.invalid > 0 && (
        <span className="inline-flex items-center gap-1 rounded-md border border-destructive/30 bg-destructive/10 px-2 py-1 font-medium text-destructive">
          <AlertTriangle size={10} />
          {report.invalid} invalid
        </span>
      )}
      {allClean && (
        <span className="text-muted-foreground">
          All rows ready for the Phase 7 worker.
        </span>
      )}
    </div>
  )
}

function DryRunTable({ report }: { report: DryRunReport }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[11px]">
          <thead className="bg-muted/40 text-[10px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Kind</th>
              <th className="px-3 py-2">Target</th>
              <th className="px-3 py-2">Simulated request</th>
              <th className="px-3 py-2">Payload</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {report.rows.map((r) => (
              <tr key={r.id} className="border-t border-border align-top">
                <td className="px-3 py-2 font-mono text-foreground">{r.kind}</td>
                <td className="px-3 py-2 font-mono text-muted-foreground">
                  {r.target_hcp_customer_id ?? "—"}
                  {r.target_hcp_job_id && (
                    <>
                      <br />
                      <span className="text-[10px]">
                        job {r.target_hcp_job_id}
                      </span>
                    </>
                  )}
                </td>
                <td className="px-3 py-2 font-mono text-foreground">
                  {r.simulated_endpoint}
                </td>
                <td className="px-3 py-2 font-mono text-muted-foreground">
                  <code className="block max-w-xs truncate">
                    {r.payload_preview}
                  </code>
                </td>
                <td className="px-3 py-2">
                  {r.valid ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success">
                      <CheckCircle2 size={9} />
                      valid
                    </span>
                  ) : (
                    <div className="flex flex-col gap-0.5">
                      <span className="inline-flex w-fit items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive">
                        <AlertTriangle size={9} />
                        invalid
                      </span>
                      <ul className="list-disc pl-4 text-[10px] text-destructive">
                        {r.issues.map((i) => (
                          <li key={i}>{i}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
