"use client"

import { useMemo, useState } from "react"
import type { AdminUserRow } from "@/app/actions/admin"
import { Search } from "lucide-react"
import { normalizeTier, formatTierLabelShort } from "@/lib/tier-label"

type Props = {
  users: AdminUserRow[]
  onRowClick: (user: AdminUserRow) => void
  /**
   * Optional: enables a leading checkbox column with select-all in the
   * header. When enabled, `selectedIds` is controlled and selection
   * changes flow up via `onSelectionChange`. Keeping this opt-in avoids
   * disturbing any other caller of this component.
   */
  selectable?: boolean
  selectedIds?: Set<string>
  onSelectionChange?: (ids: Set<string>) => void
}

/**
 * Scrollable, filterable table of every user. Filter matches email,
 * name, phone, and tier (so the admin can quickly slice the list by
 * "admin", "vip", etc.).
 *
 * When `selectable` is true a checkbox column is prepended, row clicks
 * outside the checkbox still trigger onRowClick (so the drawer opens on
 * row click while selection stays isolated to the checkbox).
 */
export function AdminUserTable({
  users,
  onRowClick,
  selectable = false,
  selectedIds,
  onSelectionChange,
}: Props) {
  const [query, setQuery] = useState("")

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return users
    return users.filter((u) => {
      // Include both the raw DB value and the canonical short label in
      // the search haystack so typing "vip" matches rows whose tier is
      // stored as `paid`, and vice versa.
      const canonical = normalizeTier(u.tier)
      const labelShort = formatTierLabelShort(canonical).toLowerCase()
      const hay =
        `${u.email ?? ""} ${u.full_name ?? ""} ${u.phone ?? ""} ${u.tier ?? ""} ${labelShort}`.toLowerCase()
      return hay.includes(q)
    })
  }, [users, query])

  const selected = selectedIds ?? new Set<string>()
  const allVisibleSelected =
    filtered.length > 0 && filtered.every((u) => selected.has(u.id))
  const someVisibleSelected =
    filtered.some((u) => selected.has(u.id)) && !allVisibleSelected

  function toggleOne(id: string) {
    if (!onSelectionChange) return
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    onSelectionChange(next)
  }

  function toggleAllVisible() {
    if (!onSelectionChange) return
    const next = new Set(selected)
    if (allVisibleSelected) {
      for (const u of filtered) next.delete(u.id)
    } else {
      for (const u of filtered) next.add(u.id)
    }
    onSelectionChange(next)
  }

  const colCount = selectable ? 7 : 6

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by email, name, phone, or tier..."
          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
        />
      </div>

      <div className="rounded-xl border border-border/60 overflow-hidden bg-card/40 backdrop-blur-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/40 text-[10px] uppercase tracking-wider text-muted-foreground">
              <tr>
                {selectable && (
                  <th className="w-10 px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      ref={(el) => {
                        if (el) el.indeterminate = someVisibleSelected
                      }}
                      onChange={toggleAllVisible}
                      aria-label="Select all visible users"
                      className="w-3.5 h-3.5 rounded border-border accent-primary cursor-pointer"
                    />
                  </th>
                )}
                <Th>User</Th>
                <Th>Tier</Th>
                <Th>Credits</Th>
                <Th>Phone</Th>
                <Th>Last sign-in</Th>
                <Th>Created</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={colCount}
                    className="py-10 text-center text-xs text-muted-foreground"
                  >
                    {users.length === 0
                      ? "No users yet."
                      : "No users match that search."}
                  </td>
                </tr>
              ) : (
                filtered.map((u) => {
                  const isSelected = selected.has(u.id)
                  return (
                    <tr
                      key={u.id}
                      onClick={() => onRowClick(u)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? "bg-primary/10" : "hover:bg-secondary/30"
                      }`}
                    >
                      {selectable && (
                        <td
                          className="w-10 px-3 py-3 align-middle"
                          // Clicking the checkbox cell must not trigger the
                          // row's onClick, otherwise selecting also opens the
                          // drawer, which is disorienting.
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleOne(u.id)
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleOne(u.id)}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`Select ${u.email ?? u.id}`}
                            className="w-3.5 h-3.5 rounded border-border accent-primary cursor-pointer"
                          />
                        </td>
                      )}
                      <Td>
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <span className="text-foreground font-medium truncate">
                            {u.full_name || "—"}
                          </span>
                          <span className="text-[11px] text-muted-foreground truncate">
                            {u.email || "—"}
                          </span>
                        </div>
                      </Td>
                      <Td>
                        <TierBadge tier={u.tier} />
                      </Td>
                      <Td>
                        <span className="text-foreground">
                          {u.credits ?? 0}
                        </span>
                      </Td>
                      <Td>
                        <span className="text-muted-foreground text-xs">
                          {u.phone || "—"}
                        </span>
                      </Td>
                      <Td>
                        <TimeCell iso={u.last_sign_in_at} />
                      </Td>
                      <Td>
                        <TimeCell iso={u.created_at} />
                      </Td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-[11px] text-muted-foreground">
        Showing {filtered.length} of {users.length} users.
        {selectable && selected.size > 0 && ` — ${selected.size} selected.`}
      </p>
    </div>
  )
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="text-left font-semibold px-4 py-2.5 whitespace-nowrap">
      {children}
    </th>
  )
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-4 py-3 align-middle">{children}</td>
}

function TierBadge({ tier }: { tier: string | null }) {
  // Normalize first so a legacy `vip` row renders with the same colors
  // and short label ("VIP") as a canonical `paid` row. Without this the
  // admin table would split paying customers into two visual buckets.
  const canonical = normalizeTier(tier)
  const label = formatTierLabelShort(canonical)
  // Keep the palette tight (3 colors) per design guidelines: primary for
  // admin/employee, elevate-green for paid, muted for everything else.
  let cls =
    "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider "
  if (canonical === "admin") cls += "bg-primary/15 text-primary"
  else if (canonical === "employee") cls += "bg-primary/10 text-primary"
  else if (canonical === "paid")
    cls += "bg-[var(--elevate-green)]/15 text-[var(--elevate-green)]"
  else cls += "bg-secondary text-muted-foreground"
  return <span className={cls}>{label}</span>
}

function TimeCell({ iso }: { iso: string | null }) {
  if (!iso) return <span className="text-muted-foreground text-xs">—</span>
  const d = new Date(iso)
  const now = Date.now()
  const diffMs = now - d.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  let rel: string
  if (diffMin < 1) rel = "just now"
  else if (diffMin < 60) rel = `${diffMin}m ago`
  else if (diffMin < 60 * 24) rel = `${Math.floor(diffMin / 60)}h ago`
  else rel = `${Math.floor(diffMin / (60 * 24))}d ago`
  return (
    <span
      className="text-muted-foreground text-xs whitespace-nowrap"
      title={d.toLocaleString()}
    >
      {rel}
    </span>
  )
}
