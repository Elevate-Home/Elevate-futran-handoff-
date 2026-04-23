"use client"

import { X } from "lucide-react"
import { TIER_OPTIONS, formatTierOptionLabel } from "@/lib/tier-label"

/**
 * Filter state shape owned by <UserManagementPage>. Lives here alongside
 * the component so both can import it without creating a circular
 * dependency with the parent.
 */
export type UserFilterState = {
  tiers: string[]
  creditsMin: string // keep as strings so empty inputs don't coerce to 0
  creditsMax: string
  createdFrom: string // YYYY-MM-DD
  createdTo: string
  hasPreorder: "any" | "yes" | "no"
}

export const DEFAULT_USER_FILTERS: UserFilterState = {
  tiers: [],
  creditsMin: "",
  creditsMax: "",
  createdFrom: "",
  createdTo: "",
  hasPreorder: "any",
}

// Filter chips mirror the canonical tier set from lib/tier-label.
// Legacy `vip` rows are folded into the `paid` bucket at filter time
// inside user-management-page, so dropping the chip here does NOT hide
// those rows — they still match when the admin clicks "VIP (Paid)".

type Props = {
  value: UserFilterState
  onChange: (next: UserFilterState) => void
  /** True when at least one filter is non-default. Controls the "Clear" button visibility. */
  hasActiveFilters: boolean
}

/**
 * Horizontally-scrolling filter row that sits above the user table.
 *
 * All filtering is client-side on the full user list because the list is
 * already fully in memory (listUsers returns everyone). This avoids a
 * round-trip per filter change — the UI feels instant.
 */
export function AdminFilters({ value, onChange, hasActiveFilters }: Props) {
  function toggleTier(tier: string) {
    const next = value.tiers.includes(tier)
      ? value.tiers.filter((t) => t !== tier)
      : [...value.tiers, tier]
    onChange({ ...value, tiers: next })
  }

  return (
    <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm px-4 py-3 flex flex-wrap items-center gap-3">
      {/* Tier chips */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
          Tier
        </span>
        {TIER_OPTIONS.map((t) => {
          const active = value.tiers.includes(t)
          return (
            <button
              key={t}
              type="button"
              onClick={() => toggleTier(t)}
              className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-1 rounded transition-colors ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary/60 text-muted-foreground hover:text-foreground"
              }`}
              aria-pressed={active}
            >
              {formatTierOptionLabel(t)}
            </button>
          )
        })}
      </div>

      <Divider />

      {/* Credits range */}
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Credits
        </span>
        <NumberInput
          value={value.creditsMin}
          onChange={(v) => onChange({ ...value, creditsMin: v })}
          placeholder="min"
          ariaLabel="Credits minimum"
        />
        <span className="text-muted-foreground text-xs">–</span>
        <NumberInput
          value={value.creditsMax}
          onChange={(v) => onChange({ ...value, creditsMax: v })}
          placeholder="max"
          ariaLabel="Credits maximum"
        />
      </div>

      <Divider />

      {/* Created date range */}
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Created
        </span>
        <DateInput
          value={value.createdFrom}
          onChange={(v) => onChange({ ...value, createdFrom: v })}
          ariaLabel="Created from date"
        />
        <span className="text-muted-foreground text-xs">–</span>
        <DateInput
          value={value.createdTo}
          onChange={(v) => onChange({ ...value, createdTo: v })}
          ariaLabel="Created to date"
        />
      </div>

      <Divider />

      {/* Has preorder */}
      <div className="flex items-center gap-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
          Preorder
        </span>
        {(["any", "yes", "no"] as const).map((opt) => {
          const active = value.hasPreorder === opt
          return (
            <button
              key={opt}
              type="button"
              onClick={() => onChange({ ...value, hasPreorder: opt })}
              className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-1 rounded transition-colors ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary/60 text-muted-foreground hover:text-foreground"
              }`}
              aria-pressed={active}
            >
              {opt}
            </button>
          )
        })}
      </div>

      {/* Clear */}
      {hasActiveFilters && (
        <button
          type="button"
          onClick={() => onChange(DEFAULT_USER_FILTERS)}
          className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <X size={11} />
          Clear filters
        </button>
      )}
    </div>
  )
}

function Divider() {
  return <span className="h-5 w-px bg-border/60 hidden md:inline-block" aria-hidden="true" />
}

function NumberInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  ariaLabel: string
}) {
  return (
    <input
      type="number"
      inputMode="numeric"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className="w-16 px-2 py-1 rounded-md border border-border/60 bg-background text-xs text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
    />
  )
}

function DateInput({
  value,
  onChange,
  ariaLabel,
}: {
  value: string
  onChange: (v: string) => void
  ariaLabel: string
}) {
  return (
    <input
      type="date"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={ariaLabel}
      className="px-2 py-1 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none transition-colors"
    />
  )
}
