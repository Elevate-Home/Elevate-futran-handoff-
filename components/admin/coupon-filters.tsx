"use client"

import { Search, X } from "lucide-react"
import {
  COUPON_DISCOUNT_TYPE_LABEL,
  type CouponDiscountType,
} from "@/lib/admin/coupon-types"

export type CouponFilterState = {
  status: "any" | "active" | "inactive" | "expired"
  discountTypes: CouponDiscountType[]
  exclusive: "any" | "exclusive" | "stackable"
  search: string
}

export const DEFAULT_COUPON_FILTERS: CouponFilterState = {
  status: "any",
  discountTypes: [],
  exclusive: "any",
  search: "",
}

const DISCOUNT_TYPES: CouponDiscountType[] = ["percent", "flat", "free_service"]

type Props = {
  value: CouponFilterState
  onChange: (next: CouponFilterState) => void
  hasActiveFilters: boolean
}

export function CouponFilters({ value, onChange, hasActiveFilters }: Props) {
  function toggleType(t: CouponDiscountType) {
    const next = value.discountTypes.includes(t)
      ? value.discountTypes.filter((x) => x !== t)
      : [...value.discountTypes, t]
    onChange({ ...value, discountTypes: next })
  }

  return (
    <div className="space-y-3">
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
            placeholder="Search code, title, description…"
            aria-label="Search coupons"
            className="w-full pl-8 pr-3 py-2 rounded-lg border border-border/60 bg-background text-xs text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
          />
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => onChange(DEFAULT_COUPON_FILTERS)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <X size={11} />
            Clear filters
          </button>
        )}
      </div>

      <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm px-4 py-3 flex flex-wrap items-center gap-3">
        <ChipGroup
          label="Status"
          options={[
            { v: "any", l: "Any" },
            { v: "active", l: "Active" },
            { v: "inactive", l: "Inactive" },
            { v: "expired", l: "Expired" },
          ]}
          selected={value.status}
          onSelect={(v) =>
            onChange({ ...value, status: v as CouponFilterState["status"] })
          }
        />

        <Divider />

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
            Discount type
          </span>
          {DISCOUNT_TYPES.map((t) => {
            const active = value.discountTypes.includes(t)
            return (
              <button
                key={t}
                type="button"
                onClick={() => toggleType(t)}
                className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-1 rounded transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary/60 text-muted-foreground hover:text-foreground"
                }`}
                aria-pressed={active}
              >
                {COUPON_DISCOUNT_TYPE_LABEL[t]}
              </button>
            )
          })}
        </div>

        <Divider />

        <ChipGroup
          label="Rules"
          options={[
            { v: "any", l: "Any" },
            { v: "stackable", l: "Stackable" },
            { v: "exclusive", l: "Exclusive" },
          ]}
          selected={value.exclusive}
          onSelect={(v) =>
            onChange({
              ...value,
              exclusive: v as CouponFilterState["exclusive"],
            })
          }
        />
      </div>
    </div>
  )
}

function Divider() {
  return (
    <span
      className="h-5 w-px bg-border/60 hidden md:inline-block"
      aria-hidden="true"
    />
  )
}

function ChipGroup<T extends string>({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string
  options: Array<{ v: T; l: string }>
  selected: T
  onSelect: (v: T) => void
}) {
  return (
    <div className="flex items-center gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
        {label}
      </span>
      {options.map((opt) => {
        const active = selected === opt.v
        return (
          <button
            key={opt.v}
            type="button"
            onClick={() => onSelect(opt.v)}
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
  )
}
