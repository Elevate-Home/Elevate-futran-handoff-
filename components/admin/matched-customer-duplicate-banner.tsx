"use client"

import { useState } from "react"
import { AlertTriangle, ChevronDown, ChevronUp, User } from "lucide-react"

import type { MatchedCustomerDuplicateProfile } from "@/lib/admin/matched-customer-types"
import { formatRelativeShort } from "./matched-customer-detail-drawer"

/**
 * Duplicate-email banner.
 *
 * Renders when one or more OTHER HCP profiles share this matched
 * customer's email. HCP permits duplicate customers; when a CSR is
 * deciding which profile to act on, they need to see the alternates
 * without leaving EHA.
 *
 * The banner is deliberately not an action surface — merging profiles
 * is an HCP-side operation. It's an informational header + expand.
 */
export function MatchedCustomerDuplicateBanner({
  preorderId,
  duplicates,
}: {
  // preorderId is accepted for parity with future "run live HCP
  // lookup" affordance; intentionally unused today.
  preorderId: string
  duplicates: MatchedCustomerDuplicateProfile[]
}) {
  const [expanded, setExpanded] = useState(false)

  if (duplicates.length === 0) return null
  // Silence the unused-var lint without mangling the prop name.
  void preorderId

  return (
    <div className="rounded-xl border border-yellow-500/40 bg-yellow-500/10 p-3 text-xs">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full items-center gap-2 text-left font-semibold text-yellow-400"
      >
        <AlertTriangle size={12} />
        <span>
          {duplicates.length === 1
            ? "Another HCP profile shares this email."
            : `${duplicates.length} other HCP profiles share this email.`}
        </span>
        <span className="ml-auto inline-flex items-center gap-1 text-[10px] font-normal text-yellow-400/80">
          {expanded ? "Hide" : "Show"}
          {expanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
        </span>
      </button>

      {expanded && (
        <ul className="mt-3 flex flex-col gap-2">
          {duplicates.map((d) => (
            <li
              key={d.hcp_id}
              className="flex items-start justify-between gap-3 rounded-lg border border-yellow-500/30 bg-background/40 p-2.5"
            >
              <div className="flex min-w-0 items-start gap-2">
                <div className="mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-full bg-background text-muted-foreground">
                  <User size={12} />
                </div>
                <div className="flex min-w-0 flex-col">
                  <p className="truncate text-xs font-semibold text-foreground">
                    {d.full_name ?? "(no name)"}
                  </p>
                  <p className="truncate text-[10px] text-muted-foreground">
                    {d.email ?? "no email"}
                    {d.phone ? ` · ${d.phone}` : ""}
                  </p>
                  {d.tags.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {d.tags.slice(0, 4).map((t) => (
                        <span
                          key={t}
                          className="rounded border border-border bg-background px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground"
                        >
                          {t}
                        </span>
                      ))}
                      {d.tags.length > 4 && (
                        <span className="text-[9px] text-muted-foreground">
                          +{d.tags.length - 4}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-none flex-col items-end gap-1 text-[10px] text-muted-foreground">
                <code className="rounded bg-background/80 px-1 text-[10px]">
                  {d.hcp_id}
                </code>
                {d.hcp_updated_at && (
                  <span>updated {formatRelativeShort(d.hcp_updated_at)}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-2 text-[10px] text-yellow-400/70">
        Merge decisions happen in HCP. EHA does not alter or delete HCP
        profiles.
      </p>
    </div>
  )
}
