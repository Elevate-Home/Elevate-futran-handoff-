"use client"

import { useCallback, useEffect, useMemo, useState, useTransition } from "react"
import { RefreshCw } from "lucide-react"
import {
  getAuditStats,
  listAuditFeed,
  type AuditFeedRowWithActor,
} from "@/app/actions/admin-audit"
import type { AuditFeedStats, AuditFeedFilters } from "@/lib/admin/audit-types"
import { AuditStatsStrip } from "./audit-stats-strip"
import { AuditFilterBar } from "./audit-filter-bar"
import { AuditTable } from "./audit-table"
import { AuditDetailDrawer } from "./audit-detail-drawer"

/**
 * Orchestrator for /admin/audit.
 *
 * State shape:
 *   - stats: 30-day aggregate tile row
 *   - filters: the active filter bar state
 *   - rows/total/page: paginated feed view
 *   - selected: drawer target (one row)
 *
 * Filter changes re-query page 1. Pagination keeps the filter.
 */
export function AuditManagementPage() {
  const [stats, setStats] = useState<AuditFeedStats | null>(null)
  const [rows, setRows] = useState<AuditFeedRowWithActor[]>([])
  const [total, setTotal] = useState(0)
  const [filters, setFilters] = useState<AuditFeedFilters>({ page: 1, page_size: 50 })
  const [selected, setSelected] = useState<AuditFeedRowWithActor | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isLoading, startLoad] = useTransition()

  const pageCount = useMemo(() => {
    const size = filters.page_size ?? 50
    return Math.max(1, Math.ceil(total / size))
  }, [total, filters.page_size])

  const load = useCallback(() => {
    startLoad(async () => {
      setErrorMsg(null)
      const [s, f] = await Promise.all([getAuditStats(), listAuditFeed(filters)])
      if (s.success) setStats(s.data)
      if (f.success) {
        setRows(f.data.rows)
        setTotal(f.data.total)
      } else {
        setErrorMsg(f.error)
      }
    })
  }, [filters])

  useEffect(() => {
    load()
  }, [load])

  function applyFilters(next: AuditFeedFilters) {
    setFilters({ ...next, page: 1, page_size: filters.page_size })
  }

  function goToPage(page: number) {
    setFilters((prev) => ({ ...prev, page }))
  }

  return (
    <div className="flex min-h-screen flex-col gap-6 px-4 py-6 md:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Audit Logs</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Unified history across products, coupons, content, employees,
            preorders, and admin configuration.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
        >
          <RefreshCw size={12} className={isLoading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          {errorMsg}
        </div>
      )}

      <AuditStatsStrip stats={stats} isLoading={isLoading} />

      <AuditFilterBar filters={filters} onApply={applyFilters} />

      <AuditTable
        rows={rows}
        total={total}
        page={filters.page ?? 1}
        pageCount={pageCount}
        onPage={goToPage}
        onSelect={setSelected}
        isLoading={isLoading}
      />

      <AuditDetailDrawer row={selected} onClose={() => setSelected(null)} />
    </div>
  )
}
