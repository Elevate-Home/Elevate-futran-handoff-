"use client"

import { useState, useEffect } from "react"
import { Search, X } from "lucide-react"
import {
  AUDIT_ENTITY_TYPES,
  AUDIT_ENTITY_LABELS,
  type AuditEntityType,
  type AuditFeedFilters,
} from "@/lib/admin/audit-types"

/**
 * Filter bar for /admin/audit. Four dimensions:
 *   - entity_type chip row (single-select)
 *   - actor email (free text, debounced apply)
 *   - date range (since / until, native datetime-local)
 *   - free-text search across action + note (debounced apply)
 *
 * Apply is explicit (button) rather than reactive on every keystroke,
 * because each apply round-trips a list query against the audit feed
 * VIEW. Debouncing UI state alone wouldn't solve the result-set churn.
 */
export function AuditFilterBar({
  filters,
  onApply,
}: {
  filters: AuditFeedFilters
  onApply: (next: AuditFeedFilters) => void
}) {
  const [local, setLocal] = useState<AuditFeedFilters>(filters)

  // Keep local state in sync if parent resets filters externally
  // (e.g. clear-all). Only re-sync the keys we actually own.
  useEffect(() => {
    setLocal({
      entity_type: filters.entity_type ?? null,
      actor_email: filters.actor_email ?? null,
      since: filters.since ?? null,
      until: filters.until ?? null,
      search: filters.search ?? null,
      page: 1,
      page_size: filters.page_size,
    })
  }, [filters])

  const hasActive =
    !!local.entity_type ||
    !!(local.actor_email && local.actor_email.trim()) ||
    !!local.since ||
    !!local.until ||
    !!(local.search && local.search.trim())

  function clearAll() {
    const cleared: AuditFeedFilters = {
      entity_type: null,
      actor_email: null,
      since: null,
      until: null,
      search: null,
      page: 1,
      page_size: filters.page_size,
    }
    setLocal(cleared)
    onApply(cleared)
  }

  return (
    <div className="rounded-xl border border-border/60 bg-card/40 p-3 space-y-3">
      {/* Search row */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="text"
            value={local.search ?? ""}
            onChange={(e) => setLocal({ ...local, search: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") onApply(local)
            }}
            placeholder="Search action or note..."
            className="w-full rounded-md border border-input bg-background py-1.5 pl-8 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <input
          type="text"
          value={local.actor_email ?? ""}
          onChange={(e) => setLocal({ ...local, actor_email: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") onApply(local)
          }}
          placeholder="Actor email contains..."
          className="w-[220px] rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />

        <button
          type="button"
          onClick={() => onApply(local)}
          className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
        >
          Apply
        </button>

        {hasActive && (
          <button
            type="button"
            onClick={clearAll}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-muted"
          >
            <X size={12} />
            Clear
          </button>
        )}
      </div>

      {/* Entity type chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs uppercase tracking-wide text-muted-foreground mr-1">
          Type:
        </span>
        <button
          type="button"
          onClick={() => onApply({ ...local, entity_type: null })}
          className={`rounded-full px-2.5 py-0.5 text-xs transition ${
            !local.entity_type
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground hover:bg-muted/70"
          }`}
        >
          All
        </button>
        {AUDIT_ENTITY_TYPES.map((t) => {
          const active = local.entity_type === t
          return (
            <button
              key={t}
              type="button"
              onClick={() =>
                onApply({ ...local, entity_type: active ? null : (t as AuditEntityType) })
              }
              className={`rounded-full px-2.5 py-0.5 text-xs transition ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/70"
              }`}
            >
              {AUDIT_ENTITY_LABELS[t] ?? t}
            </button>
          )
        })}
      </div>

      {/* Date range */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs uppercase tracking-wide text-muted-foreground">
          Since:
        </span>
        <input
          type="datetime-local"
          value={toLocalInput(local.since)}
          onChange={(e) =>
            setLocal({ ...local, since: fromLocalInput(e.target.value) })
          }
          className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <span className="text-xs uppercase tracking-wide text-muted-foreground">
          Until:
        </span>
        <input
          type="datetime-local"
          value={toLocalInput(local.until)}
          onChange={(e) =>
            setLocal({ ...local, until: fromLocalInput(e.target.value) })
          }
          className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </div>
    </div>
  )
}

// datetime-local <-> ISO conversion helpers. Native input gives us a
// string like "2026-04-20T15:30"; we round-trip through Date to get
// a proper ISO timestamp the server can compare against created_at.
function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fromLocalInput(value: string): string | null {
  if (!value) return null
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return null
  return d.toISOString()
}
