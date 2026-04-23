"use client"

import { Search, X } from "lucide-react"
import {
  PRODUCT_CATEGORY_ORDER,
  PRODUCT_CATEGORY_LABEL,
  type ProductCategory,
} from "@/lib/admin/product-types"

/**
 * Filter state shape owned by <StoreManagementPage>. Parent owns the
 * reducer so this row stays stateless (matches the Phase 2 pattern).
 */
export type ProductFilterState = {
  categories: ProductCategory[]
  status: "any" | "active" | "inactive"
  stockFilter: "any" | "in_stock" | "low_stock" | "out_of_stock"
  premium: "any" | "premium" | "standard"
  search: string
}

export const DEFAULT_PRODUCT_FILTERS: ProductFilterState = {
  categories: [],
  status: "any",
  stockFilter: "any",
  premium: "any",
  search: "",
}

type Props = {
  value: ProductFilterState
  onChange: (next: ProductFilterState) => void
  hasActiveFilters: boolean
}

export function ProductFilters({ value, onChange, hasActiveFilters }: Props) {
  function toggleCategory(c: ProductCategory) {
    const next = value.categories.includes(c)
      ? value.categories.filter((x) => x !== c)
      : [...value.categories, c]
    onChange({ ...value, categories: next })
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
            placeholder="Search name, SKU, slug, description…"
            aria-label="Search products"
            className="w-full pl-8 pr-3 py-2 rounded-lg border border-border/60 bg-background text-xs text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
          />
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => onChange(DEFAULT_PRODUCT_FILTERS)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <X size={11} />
            Clear filters
          </button>
        )}
      </div>

      <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm px-4 py-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
            Category
          </span>
          {PRODUCT_CATEGORY_ORDER.map((c) => {
            const active = value.categories.includes(c)
            return (
              <button
                key={c}
                type="button"
                onClick={() => toggleCategory(c)}
                className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-1 rounded transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary/60 text-muted-foreground hover:text-foreground"
                }`}
                aria-pressed={active}
              >
                {PRODUCT_CATEGORY_LABEL[c]}
              </button>
            )
          })}
        </div>

        <Divider />

        <ChipGroup
          label="Status"
          options={[
            { v: "any", l: "Any" },
            { v: "active", l: "Active" },
            { v: "inactive", l: "Inactive" },
          ]}
          selected={value.status}
          onSelect={(v) =>
            onChange({ ...value, status: v as ProductFilterState["status"] })
          }
        />

        <Divider />

        <ChipGroup
          label="Stock"
          options={[
            { v: "any", l: "Any" },
            { v: "in_stock", l: "In stock" },
            { v: "low_stock", l: "Low" },
            { v: "out_of_stock", l: "Out" },
          ]}
          selected={value.stockFilter}
          onSelect={(v) =>
            onChange({
              ...value,
              stockFilter: v as ProductFilterState["stockFilter"],
            })
          }
        />

        <Divider />

        <ChipGroup
          label="Tier"
          options={[
            { v: "any", l: "Any" },
            { v: "standard", l: "Standard" },
            { v: "premium", l: "Premium" },
          ]}
          selected={value.premium}
          onSelect={(v) =>
            onChange({ ...value, premium: v as ProductFilterState["premium"] })
          }
        />
      </div>
    </div>
  )
}

function Divider() {
  return <span className="h-5 w-px bg-border/60 hidden md:inline-block" aria-hidden="true" />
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
