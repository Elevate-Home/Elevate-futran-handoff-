"use client"

import { Mail, Phone, Link2, AlertCircle } from "lucide-react"
import {
  ROLE_TEMPLATES,
  type EmployeeRow,
} from "@/lib/admin/employee-types"
import { cn } from "@/lib/utils"

/**
 * Tabular list of employees. Clicking a row opens the detail drawer.
 * Mobile renders a stacked card layout; md+ uses the table grid.
 */
export function EmployeeTable({
  rows,
  onSelect,
  isLoading,
}: {
  rows: EmployeeRow[]
  onSelect: (row: EmployeeRow) => void
  isLoading: boolean
}) {
  if (isLoading) {
    return (
      <div className="rounded-xl border border-border/60 bg-card/40 p-8 text-center text-xs text-muted-foreground">
        Loading employees…
      </div>
    )
  }
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border/60 bg-card/40 p-8 text-center">
        <AlertCircle size={20} className="mx-auto mb-2 text-muted-foreground" />
        <p className="text-sm font-medium text-foreground">No employees match</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Adjust filters or invite a new teammate.
        </p>
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border/60 bg-card/40">
      {/* Header (md+) */}
      <div className="hidden md:grid grid-cols-[2fr_1.5fr_1fr_110px_100px] gap-4 border-b border-border/60 bg-secondary/30 px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        <div>Employee</div>
        <div>Contact</div>
        <div>Role</div>
        <div>Auth link</div>
        <div className="text-right">Status</div>
      </div>

      <ul className="divide-y divide-border/60">
        {rows.map((row) => {
          const tpl = ROLE_TEMPLATES[row.role_template]
          const initials = (row.full_name || row.email)
            .split(/\s+/)
            .map((s) => s[0])
            .filter(Boolean)
            .slice(0, 2)
            .join("")
            .toUpperCase()

          return (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => onSelect(row)}
                className="grid w-full grid-cols-1 md:grid-cols-[2fr_1.5fr_1fr_110px_100px] items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-secondary/30"
              >
                {/* Name + title */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                    {initials || "?"}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">
                      {row.full_name || row.email}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {row.title || "—"}
                    </div>
                  </div>
                </div>

                {/* Contact */}
                <div className="min-w-0 text-xs text-muted-foreground">
                  <div className="flex items-center gap-1.5 truncate">
                    <Mail size={12} className="shrink-0" />
                    <span className="truncate">{row.email}</span>
                  </div>
                  {row.phone && (
                    <div className="mt-0.5 flex items-center gap-1.5 truncate">
                      <Phone size={12} className="shrink-0" />
                      <span className="truncate">{row.phone}</span>
                    </div>
                  )}
                </div>

                {/* Role */}
                <div className="text-xs">
                  <div className="font-medium text-foreground">{tpl.label}</div>
                  <div className="text-muted-foreground">
                    {Object.values(tpl.permissions).filter((p) => p !== "none").length}{" "}
                    sections
                  </div>
                </div>

                {/* Auth link */}
                <div className="flex items-center gap-1.5 text-xs">
                  {row.linked_user_id ? (
                    <>
                      <Link2 size={12} className="text-primary shrink-0" />
                      <span className="truncate text-foreground">
                        {row.linked_user_email ?? "Linked"}
                      </span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">Unlinked</span>
                  )}
                </div>

                {/* Status */}
                <div className="md:text-right">
                  <StatusPill status={row.status} />
                </div>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function StatusPill({ status }: { status: EmployeeRow["status"] }) {
  const cls = cn(
    "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium capitalize",
    status === "active" && "bg-primary/15 text-primary",
    status === "suspended" &&
      "bg-[var(--elevate-gold,hsl(38_92%_50%))]/15 text-[var(--elevate-gold,hsl(38_92%_50%))]",
    status === "terminated" && "bg-muted text-muted-foreground",
  )
  return <span className={cls}>{status}</span>
}
