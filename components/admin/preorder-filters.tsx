"use client"

import { Search, X, LayoutList, LayoutGrid } from "lucide-react"
import type { PreorderAssignee } from "@/lib/admin/preorder-types"

/**
 * Filter state shape owned by <PreorderManagementPage>. Like
 * <AdminFilters>, this keeps the reducer logic in the parent and the
 * filter row stateless so the whole thing re-renders cleanly.
 */
export type PreorderFilterState = {
  statuses: string[]
  assignees: string[] // user ids; "unassigned" sentinel supported
  createdFrom: string
  createdTo: string
  search: string
  source: "any" | "preorder_funnel" | "in_app_upgrade"
}

export const DEFAULT_PREORDER_FILTERS: PreorderFilterState = {
  statuses: [],
  assignees: [],
  createdFrom: "",
  createdTo: "",
  search: "",
  source: "any",
}

/**
 * Canonical status order for both filter chips and the kanban columns
 * (see <PreorderKanban>). Declared here so the two views never drift.
 *
 * `pending` is omitted because it only applies to legacy pre-Stripe
 * rows; surfacing a whole kanban column for a frozen state would just
 * be noise for anyone using the admin console today.
 */
export const PREORDER_STATUS_ORDER = [
  "pending_payment",
  "payment_failed",
  "paid",
  "invoiced",
  "fulfilled",
  "refunded",
  "cancelled",
] as const

export const PREORDER_STATUS_LABEL: Record<string, string> = {
  pending: "Pending (legacy)",
  pending_payment: "Pending payment",
  payment_failed: "Payment failed",
  paid: "Paid",
  invoiced: "Invoiced",
  fulfilled: "Fulfilled",
  refunded: "Refunded",
  cancelled: "Cancelled",
}

type Props = {
  value: PreorderFilterState
  onChange: (next: PreorderFilterState) => void
  assignees: PreorderAssignee[]
  view: "table" | "kanban"
  onViewChange: (v: "table" | "kanban") => void
  hasActiveFilters: boolean
}

export function PreorderFilters({
  value,
  onChange,
  assignees,
  view,
  onViewChange,
  hasActiveFilters,
}: Props) {
  function toggleStatus(s: string) {
    const next = value.statuses.includes(s)
      ? value.statuses.filter((x) => x !== s)
      : [...value.statuses, s]
    onChange({ ...value, statuses: next })
  }
  function toggleAssignee(id: string) {
    const next = value.assignees.includes(id)
      ? value.assignees.filter((x) => x !== id)
      : [...value.assignees, id]
    onChange({ ...value, assignees: next })
  }

  return (
    <div className="space-y-3">
      {/* Row 1: search + view toggle */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search
            size={13}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            value={value.search}
            onChange={(e) => onChange({ ...value, search: e.target.value })}
            placeholder="Search email, name, phone, address…"
            aria-label="Search preorders"
            className="w-full pl-8 pr-3 py-2 rounded-lg border border-border/60 bg-background text-xs text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
          />
        </div>

        <div
          className="inline-flex items-center rounded-lg border border-border/60 bg-card/40 p-0.5"
          role="tablist"
          aria-label="Preorder view mode"
        >
          <button
            type="button"
            onClick={() => onViewChange("table")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
              view === "table"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
            aria-pressed={view === "table"}
            role="tab"
          >
            <LayoutList size={12} />
            Table
          </button>
          <button
            type="button"
            onClick={() => onViewChange("kanban")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
              view === "kanban"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
            aria-pressed={view === "kanban"}
            role="tab"
          >
            <LayoutGrid size={12} />
            Board
          </button>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => onChange(DEFAULT_PREORDER_FILTERS)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <X size={11} />
            Clear filters
          </button>
        )}
      </div>

      {/* Row 2: filter chips (status + assignee + date + source) */}
      <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm px-4 py-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
            Status
          </span>
          {PREORDER_STATUS_ORDER.map((s) => {
            const active = value.statuses.includes(s)
            return (
              <button
                key={s}
                type="button"
                onClick={() => toggleStatus(s)}
                className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-1 rounded transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary/60 text-muted-foreground hover:text-foreground"
                }`}
                aria-pressed={active}
              >
                {shortStatus(s)}
              </button>
            )
          })}
        </div>

        <Divider />

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
            Assignee
          </span>
          <AssigneeChip
            active={value.assignees.includes("unassigned")}
            label="Unassigned"
            onClick={() => toggleAssignee("unassigned")}
          />
          {assignees.map((a) => (
            <AssigneeChip
              key={a.id}
              active={value.assignees.includes(a.id)}
              label={a.full_name ?? a.email ?? "—"}
              onClick={() => toggleAssignee(a.id)}
            />
          ))}
          {assignees.length === 0 && (
            <span className="text-[10px] text-muted-foreground italic">
              No employees configured yet
            </span>
          )}
        </div>

        <Divider />

        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Created
          </span>
          <input
            type="date"
            value={value.createdFrom}
            onChange={(e) => onChange({ ...value, createdFrom: e.target.value })}
            aria-label="Created from"
            className="px-2 py-1 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
          />
          <span className="text-muted-foreground text-xs">–</span>
          <input
            type="date"
            value={value.createdTo}
            onChange={(e) => onChange({ ...value, createdTo: e.target.value })}
            aria-label="Created to"
            className="px-2 py-1 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
          />
        </div>

        <Divider />

        <div className="flex items-center gap-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
            Source
          </span>
          {(
            [
              { v: "any", l: "Any" },
              { v: "preorder_funnel", l: "Funnel" },
              { v: "in_app_upgrade", l: "Upgrade" },
            ] as const
          ).map((opt) => {
            const active = value.source === opt.v
            return (
              <button
                key={opt.v}
                type="button"
                onClick={() => onChange({ ...value, source: opt.v })}
                className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-1 rounded transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary/60 text-muted-foreground hover:text-foreground"
                }`}
                aria-pressed={active}
              >
                {opt.l}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function Divider() {
  return <span className="h-5 w-px bg-border/60 hidden md:inline-block" aria-hidden="true" />
}

function AssigneeChip({
  active,
  label,
  onClick,
}: {
  active: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-1 rounded transition-colors max-w-[160px] truncate ${
        active
          ? "bg-primary text-primary-foreground"
          : "bg-secondary/60 text-muted-foreground hover:text-foreground"
      }`}
      aria-pressed={active}
      title={label}
    >
      {label}
    </button>
  )
}

function shortStatus(s: string): string {
  // Compact labels for the chip row so the whole row stays on one line
  // on most laptop screens.
  switch (s) {
    case "pending_payment":
      return "Pending"
    case "payment_failed":
      return "Failed"
    default:
      return s
  }
}
