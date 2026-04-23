"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Plus, Download, RefreshCw } from "lucide-react"
import {
  listContentBlocks,
  getContentBlockStats,
} from "@/app/actions/admin-content"
import {
  effectiveContentStatus,
  formatContentBlockType,
  type ContentBlockRow,
  type ContentBlockStats,
} from "@/lib/admin/content-types"
import { ContentStatsStrip } from "./content-stats-strip"
import {
  ContentFilters,
  DEFAULT_CONTENT_FILTERS,
  type ContentFilterState,
} from "./content-filters"
import { ContentTable } from "./content-table"
import { ContentDetailDrawer } from "./content-detail-drawer"
import { AdminCreateContentDialog } from "./admin-create-content-dialog"
import { downloadCsv } from "@/lib/admin/csv"

/**
 * Orchestrator for /admin/content.
 *
 * Layout mirrors <StoreManagementPage>: header actions, stats strip,
 * filter row, table, detail drawer, create dialog. Filters are
 * applied in-memory after a single listContentBlocks() fetch because
 * content volume stays small (<200 rows forecast).
 *
 * Deep-linking: `?focus=<type>:<slug>` auto-opens the detail drawer.
 */
export function ContentManagementPage() {
  const searchParams = useSearchParams()
  const focus = searchParams.get("focus")

  const [rows, setRows] = useState<ContentBlockRow[]>([])
  const [stats, setStats] = useState<ContentBlockStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [filters, setFilters] = useState<ContentFilterState>(
    DEFAULT_CONTENT_FILTERS,
  )
  const [selected, setSelected] = useState<ContentBlockRow | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    const [rowsRes, statsRes] = await Promise.all([
      listContentBlocks(),
      getContentBlockStats(),
    ])
    if (!rowsRes.success) {
      setErrorMsg(rowsRes.error)
      setRows([])
    } else {
      setRows(rowsRes.data)
    }
    if (statsRes.success) setStats(statsRes.data)
    else setStats(null)
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Re-select the currently-selected row after a mutation so the
  // drawer shows the freshly-saved state instead of closing.
  useEffect(() => {
    if (!selected) return
    const refreshed = rows.find((r) => r.id === selected.id) ?? null
    if (refreshed !== selected) setSelected(refreshed)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows])

  useEffect(() => {
    if (!focus || rows.length === 0) return
    // Accept either `<slug>` or `<type>:<slug>`.
    const [maybeType, maybeSlug] = focus.includes(":")
      ? focus.split(":")
      : [null, focus]
    const hit = rows.find((r) =>
      maybeType
        ? r.type === maybeType && r.slug === maybeSlug
        : r.slug === maybeSlug,
    )
    if (hit) setSelected(hit)
  }, [focus, rows])

  const filtered = useMemo(() => {
    const now = new Date()
    return rows.filter((r) => {
      if (filters.types.length > 0 && !filters.types.includes(r.type)) {
        return false
      }
      if (filters.statuses.length > 0) {
        const eff = effectiveContentStatus(r, now)
        if (!filters.statuses.includes(eff)) return false
      }
      if (filters.tier !== "any" && r.target_tier !== filters.tier) return false
      const q = filters.search.trim().toLowerCase()
      if (q) {
        const hay = [r.title, r.slug, r.internal_notes]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [rows, filters])

  const hasActiveFilters =
    filters.types.length > 0 ||
    filters.statuses.length > 0 ||
    filters.tier !== "any" ||
    filters.search.trim() !== ""

  function onExport() {
    downloadCsv(
      filtered,
      [
        { label: "Title", value: (r) => r.title },
        { label: "Slug", value: (r) => r.slug },
        { label: "Type", value: (r) => formatContentBlockType(r.type) },
        { label: "Status", value: (r) => r.status },
        {
          label: "Effective",
          value: (r) => effectiveContentStatus(r, new Date()),
        },
        { label: "Tier", value: (r) => r.target_tier },
        { label: "Publish at", value: (r) => r.publish_at ?? "" },
        { label: "Unpublish at", value: (r) => r.unpublish_at ?? "" },
        { label: "Display order", value: (r) => String(r.display_order) },
        { label: "Updated", value: (r) => r.updated_at },
      ],
      `content-blocks-${new Date().toISOString().slice(0, 10)}.csv`,
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-foreground">Content Manager</h1>
          <p className="text-xs text-muted-foreground">
            Promo cards, banners, FAQs, AI snippets, and testimonials. Schedule
            publishing with publish / unpublish windows.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border/60 text-xs font-semibold text-foreground hover:bg-secondary transition-colors disabled:opacity-50"
          >
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
          <button
            type="button"
            onClick={onExport}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border/60 text-xs font-semibold text-foreground hover:bg-secondary transition-colors disabled:opacity-50"
          >
            <Download size={12} />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors"
          >
            <Plus size={12} />
            New block
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          {errorMsg}
        </div>
      )}

      <ContentStatsStrip stats={stats} />

      <ContentFilters
        value={filters}
        onChange={setFilters}
        hasActiveFilters={hasActiveFilters}
      />

      {loading && rows.length === 0 ? (
        <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm p-10 text-center text-xs text-muted-foreground">
          Loading content…
        </div>
      ) : (
        <ContentTable rows={filtered} onRowClick={setSelected} />
      )}

      <ContentDetailDrawer
        open={selected != null}
        row={selected}
        onClose={() => setSelected(null)}
        onMutated={load}
      />

      <AdminCreateContentDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={load}
      />
    </div>
  )
}
