"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Plus, Download, RefreshCw } from "lucide-react"
import {
  listEmployees,
  getEmployeeStats,
} from "@/app/actions/admin-employees"
import {
  DEFAULT_EMPLOYEE_FILTER,
  ROLE_TEMPLATES,
  type EmployeeListFilter,
  type EmployeeRow,
  type EmployeeStats,
} from "@/lib/admin/employee-types"
import { EmployeeStatsStrip } from "./employee-stats-strip"
import { EmployeeFilters, applyEmployeeFilter } from "./employee-filters"
import { EmployeeTable } from "./employee-table"
import { EmployeeDetailDrawer } from "./employee-detail-drawer"
import { AdminCreateEmployeeDialog } from "./admin-create-employee-dialog"
import { downloadCsv } from "@/lib/admin/csv"

/**
 * Orchestrator for /admin/employees.
 *
 * Layout mirrors <ContentManagementPage>: header actions, stats strip,
 * filter row, table, detail drawer, create dialog. Filters are
 * applied in-memory because an org rarely exceeds a few hundred seats.
 *
 * Deep-linking: `?focus=<employee_id>` auto-opens the detail drawer.
 */
export function EmployeeManagementPage() {
  const searchParams = useSearchParams()
  const focus = searchParams.get("focus")

  const [rows, setRows] = useState<EmployeeRow[]>([])
  const [stats, setStats] = useState<EmployeeStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [filter, setFilter] = useState<EmployeeListFilter>(DEFAULT_EMPLOYEE_FILTER)
  const [selected, setSelected] = useState<EmployeeRow | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    const [rowsRes, statsRes] = await Promise.all([
      listEmployees(),
      getEmployeeStats(),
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

  // Re-hydrate the drawer after a mutation rather than closing it.
  useEffect(() => {
    if (!selected) return
    const refreshed = rows.find((r) => r.id === selected.id) ?? null
    if (refreshed !== selected) setSelected(refreshed)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows])

  useEffect(() => {
    if (!focus || rows.length === 0) return
    const hit = rows.find((r) => r.id === focus)
    if (hit) setSelected(hit)
  }, [focus, rows])

  const filtered = useMemo(() => applyEmployeeFilter(rows, filter), [rows, filter])

  function onExport() {
    downloadCsv(
      filtered,
      [
        { label: "Name", value: (r) => r.full_name },
        { label: "Email", value: (r) => r.email },
        { label: "Phone", value: (r) => r.phone ?? "" },
        { label: "Title", value: (r) => r.title ?? "" },
        {
          label: "Role",
          value: (r) => ROLE_TEMPLATES[r.role_template]?.label ?? r.role_template,
        },
        { label: "Status", value: (r) => r.status },
        {
          label: "Auth",
          value: (r) => (r.linked_user_id ? (r.linked_user_email ?? "linked") : "unlinked"),
        },
        { label: "Updated", value: (r) => r.updated_at },
      ],
      `employees-${new Date().toISOString().slice(0, 10)}.csv`,
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-foreground">Employee Access</h1>
          <p className="text-xs text-muted-foreground">
            Invite teammates, assign role templates, and shape per-section
            permissions. Permissions are recorded now and enforced in Phase 5.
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
            New employee
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          {errorMsg}
        </div>
      )}

      <EmployeeStatsStrip stats={stats} />

      <EmployeeFilters filter={filter} onChange={setFilter} />

      <EmployeeTable
        rows={filtered}
        onSelect={setSelected}
        isLoading={loading && rows.length === 0}
      />

      <EmployeeDetailDrawer
        open={selected != null}
        row={selected}
        onClose={() => setSelected(null)}
        onMutated={load}
      />

      <AdminCreateEmployeeDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={load}
      />
    </div>
  )
}
