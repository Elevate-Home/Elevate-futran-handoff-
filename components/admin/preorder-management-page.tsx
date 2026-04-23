"use client"

/**
 * Preorder Management — the top-level surface that stitches the stats
 * strip, filter bar, view toggle (table / kanban), detail drawer, and
 * create dialog into one experience.
 *
 * Data flow:
 *   - On mount and after any mutation we call listPreorders() +
 *     listPreorderAssignees() + getPreorderStats() in parallel. The
 *     preorder list already has assignee names joined in so the row
 *     renderers don't need a second query.
 *   - Filtering is done client-side against the full list. Total
 *     preorder volume is small enough that round-tripping on each
 *     chip toggle would feel sluggish without adding correctness.
 *   - Stats always reflect UNFILTERED totals -- admins want "what's my
 *     whole pipeline look like" answered at a glance regardless of
 *     what they've narrowed the table to.
 *
 * Deep-link support: ?focus=<preorder_id> in the URL auto-opens the
 * detail drawer for that row. This is how the Customer Lookup console
 * links into a specific preorder.
 */

import { useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Plus, Download, RefreshCw } from "lucide-react"
import {
  listPreorders,
  listPreorderAssignees,
  getPreorderStats,
} from "@/app/actions/admin-preorders"
import type {
  PreorderRow,
  PreorderAssignee,
  PreorderStats,
} from "@/lib/admin/preorder-types"
import { PreorderStatsStrip } from "./preorder-stats-strip"
import {
  PreorderFilters,
  DEFAULT_PREORDER_FILTERS,
  type PreorderFilterState,
} from "./preorder-filters"
import { PreorderTable } from "./preorder-table"
import { PreorderKanban } from "./preorder-kanban"
import { PreorderDetailDrawer } from "./preorder-detail-drawer"
import { AdminCreatePreorderDialog } from "./admin-create-preorder-dialog"
import { downloadCsv } from "@/lib/admin/csv"

export function PreorderManagementPage() {
  const searchParams = useSearchParams()
  const focusParam = searchParams.get("focus")

  const [preorders, setPreorders] = useState<PreorderRow[]>([])
  const [assignees, setAssignees] = useState<PreorderAssignee[]>([])
  const [stats, setStats] = useState<PreorderStats | null>(null)
  const [filters, setFilters] = useState<PreorderFilterState>(
    DEFAULT_PREORDER_FILTERS,
  )
  const [view, setView] = useState<"table" | "kanban">("table")
  const [selectedId, setSelectedId] = useState<string | null>(focusParam)
  const [createOpen, setCreateOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    setError(null)
    try {
      const [poRes, asRes, stRes] = await Promise.all([
        listPreorders(),
        listPreorderAssignees(),
        getPreorderStats(),
      ])
      if (!poRes.success) throw new Error(poRes.error)
      if (!asRes.success) throw new Error(asRes.error)
      if (!stRes.success) throw new Error(stRes.error)
      setPreorders(poRes.data)
      setAssignees(asRes.data)
      setStats(stRes.data)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load preorders")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // After a mutation, reload AND keep the same row selected so the
  // drawer rebinds to the updated record.
  const handleMutated = useCallback(async () => {
    await load(true)
  }, [load])

  // Re-honor ?focus= whenever the search param changes (e.g. the user
  // navigates here from Customer Lookup with a different preorder id).
  useEffect(() => {
    if (focusParam) setSelectedId(focusParam)
  }, [focusParam])

  // Client-side filter engine. Matches the shape of
  // PreorderFilterState exported from preorder-filters.tsx.
  const filtered = useMemo(() => {
    const q = filters.search.trim().toLowerCase()
    const hasStatus = filters.statuses.length > 0
    const hasAssignees = filters.assignees.length > 0
    const fromMs = filters.createdFrom
      ? new Date(filters.createdFrom).getTime()
      : null
    const toMs = filters.createdTo
      ? // Interpret as end-of-day so "to" is inclusive.
        new Date(filters.createdTo).getTime() + 24 * 60 * 60 * 1000 - 1
      : null

    return preorders.filter((p) => {
      if (q) {
        const hay = [
          p.full_name,
          p.email,
          p.phone,
          p.address,
          p.city,
          p.zip,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (hasStatus && !filters.statuses.includes(p.status)) return false
      if (hasAssignees) {
        const matchesUnassigned =
          filters.assignees.includes("unassigned") && p.assigned_to === null
        const matchesUser =
          p.assigned_to !== null && filters.assignees.includes(p.assigned_to)
        if (!matchesUnassigned && !matchesUser) return false
      }
      if (filters.source !== "any" && p.source !== filters.source) return false
      if (fromMs !== null) {
        const t = p.created_at ? new Date(p.created_at).getTime() : 0
        if (t < fromMs) return false
      }
      if (toMs !== null) {
        const t = p.created_at ? new Date(p.created_at).getTime() : 0
        if (t > toMs) return false
      }
      return true
    })
  }, [preorders, filters])

  const hasActiveFilters = useMemo(() => {
    return (
      filters.search.trim().length > 0 ||
      filters.statuses.length > 0 ||
      filters.assignees.length > 0 ||
      filters.source !== "any" ||
      filters.createdFrom !== "" ||
      filters.createdTo !== ""
    )
  }, [filters])

  const selected = useMemo(
    () => (selectedId ? preorders.find((p) => p.id === selectedId) ?? null : null),
    [selectedId, preorders],
  )

  // Export current filtered view as CSV.
  //
  // The column schema is declared inline instead of hoisted because
  // each column's `value` closes over the row type (PreorderRow) in a
  // way that's more readable co-located with the handler. This exports
  // exactly what the admin is currently seeing -- filtered, not the
  // full list -- so "Export" matches "what's on screen."
  const handleExport = useCallback(() => {
    downloadCsv(
      filtered,
      [
        { label: "ID", value: (p) => p.id },
        { label: "Created At", value: (p) => p.created_at },
        { label: "Status", value: (p) => p.status },
        { label: "Full Name", value: (p) => p.full_name },
        { label: "Email", value: (p) => p.email },
        { label: "Phone", value: (p) => p.phone ?? "" },
        {
          label: "Amount (USD)",
          value: (p) => (p.amount_cents / 100).toFixed(2),
        },
        {
          label: "Address",
          value: (p) =>
            [p.address, p.city, p.state, p.zip].filter(Boolean).join(", "),
        },
        { label: "Source", value: (p) => p.source ?? "" },
        { label: "Assigned To", value: (p) => p.assigned_to_name ?? "" },
        {
          label: "Install Target Start",
          value: (p) => p.install_target_start ?? "",
        },
        {
          label: "Install Target End",
          value: (p) => p.install_target_end ?? "",
        },
        { label: "Internal Notes", value: (p) => p.internal_notes ?? "" },
      ],
      `preorders-${new Date().toISOString().slice(0, 10)}.csv`,
    )
  }, [filtered])

  return (
    <div className="flex flex-col gap-6">
      <PreorderStatsStrip stats={stats} />

      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Preorder pipeline
            </h2>
            <p className="text-xs text-muted-foreground">
              {filtered.length} of {preorders.length} shown
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => load(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
            >
              <RefreshCw
                size={13}
                className={refreshing ? "animate-spin" : undefined}
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
            >
              <Download size={13} />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--elevate-yellow,#fbbf24)] px-3 py-1.5 text-xs font-bold text-background hover:opacity-90"
            >
              <Plus size={13} />
              New Preorder
            </button>
          </div>
        </div>

        <PreorderFilters
          value={filters}
          onChange={setFilters}
          assignees={assignees}
          view={view}
          onViewChange={setView}
          hasActiveFilters={hasActiveFilters}
        />

        {error && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center rounded-xl border border-border bg-background/50 p-12 text-xs text-muted-foreground">
            Loading preorders...
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background/50 p-12 text-center">
            <p className="text-sm font-semibold text-foreground">No preorders match</p>
            <p className="max-w-sm text-xs text-muted-foreground">
              {preorders.length === 0
                ? "Nothing in the pipeline yet. Create one manually or wait for the next signup."
                : "Try loosening a filter or clearing the search."}
            </p>
          </div>
        ) : view === "table" ? (
          <PreorderTable rows={filtered} onRowClick={(r) => setSelectedId(r.id)} />
        ) : (
          <PreorderKanban rows={filtered} onCardClick={(r) => setSelectedId(r.id)} />
        )}
      </div>

      <PreorderDetailDrawer
        open={selected !== null}
        row={selected}
        assignees={assignees}
        onClose={() => setSelectedId(null)}
        onMutated={handleMutated}
      />

      <AdminCreatePreorderDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        assignees={assignees}
        onCreated={() => {
          setCreateOpen(false)
          void handleMutated()
        }}
      />
    </div>
  )
}
