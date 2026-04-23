"use client"

import { Search, X } from "lucide-react"
import {
  CONTENT_BLOCK_TYPES,
  CONTENT_BLOCK_STATUSES,
  CONTENT_BLOCK_TIERS,
  formatContentBlockType,
  type ContentBlockType,
  type ContentBlockStatus,
  type ContentBlockTier,
} from "@/lib/admin/content-types"

export type ContentFilterState = {
  types: ContentBlockType[]
  statuses: ContentBlockStatus[]
  tier: ContentBlockTier | "any"
  search: string
}

export const DEFAULT_CONTENT_FILTERS: ContentFilterState = {
  types: [],
  statuses: [],
  tier: "any",
  search: "",
}

/**
 * Filter row for /admin/content. Four dimensions (type, status,
 * tier, search) keep the surface scannable on mobile. Visual style
 * mirrors <ProductFilters> so the admin suite reads consistently.
 */
export function ContentFilters({
  value,
  onChange,
  hasActiveFilters,
}: {
  value: ContentFilterState
  onChange: (next: ContentFilterState) => void
  hasActiveFilters: boolean
}) {
  const toggleType = (t: ContentBlockType) => {
    const next = value.types.includes(t)
      ? value.types.filter((x) => x !== t)
      : [...value.types, t]
    onChange({ ...value, types: next })
  }

  const toggleStatus = (s: ContentBlockStatus) => {
    const next = value.statuses.includes(s)
      ? value.statuses.filter((x) => x !== s)
      : [...value.statuses, s]
    onChange({ ...value, statuses: next })
  }

  return (
    <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm p-3 space-y-3">
      {/* Search */}
      <div className="relative">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          type="search"
          placeholder="Search title, slug, or internal notes…"
          value={value.search}
          onChange={(e) => onChange({ ...value, search: e.target.value })}
          className="w-full pl-9 pr-9 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        {value.search && (
          <button
            type="button"
            onClick={() => onChange({ ...value, search: "" })}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-secondary"
          >
            <X size={12} />
          </button>
        )}
      </div>

      {/* Type pills */}
      <div className="flex flex-wrap gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground self-center pr-1">
          Type:
        </span>
        {CONTENT_BLOCK_TYPES.map((t) => {
          const on = value.types.includes(t)
          return (
            <button
              key={t}
              type="button"
              onClick={() => toggleType(t)}
              className={
                "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors " +
                (on
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background border-border/60 text-foreground hover:border-primary/40")
              }
            >
              {formatContentBlockType(t)}
            </button>
          )
        })}
      </div>

      {/* Status pills */}
      <div className="flex flex-wrap gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground self-center pr-1">
          Status:
        </span>
        {CONTENT_BLOCK_STATUSES.map((s) => {
          const on = value.statuses.includes(s)
          return (
            <button
              key={s}
              type="button"
              onClick={() => toggleStatus(s)}
              className={
                "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors capitalize " +
                (on
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background border-border/60 text-foreground hover:border-primary/40")
              }
            >
              {s}
            </button>
          )
        })}
      </div>

      {/* Tier radios (mutually exclusive) */}
      <div className="flex flex-wrap gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground self-center pr-1">
          Tier:
        </span>
        {(["any", ...CONTENT_BLOCK_TIERS] as const).map((t) => {
          const on = value.tier === t
          return (
            <button
              key={t}
              type="button"
              onClick={() => onChange({ ...value, tier: t })}
              className={
                "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors capitalize " +
                (on
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background border-border/60 text-foreground hover:border-primary/40")
              }
            >
              {t === "any" ? "Any" : t}
            </button>
          )
        })}

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => onChange(DEFAULT_CONTENT_FILTERS)}
            className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          >
            <X size={11} />
            Clear filters
          </button>
        )}
      </div>
    </div>
  )
}
