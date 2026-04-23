"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Plus, Download, RefreshCw } from "lucide-react"
import {
  listProducts,
  getProductStats,
} from "@/app/actions/admin-products"
import type {
  ProductRow,
  ProductStats,
} from "@/lib/admin/product-types"
import { ProductStatsStrip } from "./product-stats-strip"
import {
  ProductFilters,
  DEFAULT_PRODUCT_FILTERS,
  type ProductFilterState,
} from "./product-filters"
import { ProductTable } from "./product-table"
import { ProductDetailDrawer } from "./product-detail-drawer"
import { AdminCreateProductDialog } from "./admin-create-product-dialog"
import { downloadCsv } from "@/lib/admin/csv"

/**
 * Client orchestrator for /admin/store.
 *
 * Layout follows the Phase 2 preorder page: top stats strip, filter
 * row, table, detail drawer, create dialog. Filtering happens in-memory
 * after a single listProducts() fetch because the catalog size is
 * expected to stay small (<500 rows) -- same tradeoff as <AdminFilters>
 * in Phase 1.
 *
 * Deep-linking: `?focus=<slug>` auto-opens the detail drawer on the
 * matching product. Used by Dashboard / Audit links back to a specific
 * product.
 */
export function StoreManagementPage() {
  const searchParams = useSearchParams()
  const focusSlug = searchParams.get("focus")

  const [rows, setRows] = useState<ProductRow[]>([])
  const [stats, setStats] = useState<ProductStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [filters, setFilters] = useState<ProductFilterState>(
    DEFAULT_PRODUCT_FILTERS,
  )
  const [selected, setSelected] = useState<ProductRow | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    const [rowsRes, statsRes] = await Promise.all([
      listProducts(),
      getProductStats(),
    ])
    // AdminActionResult uses `.success` (not `.ok`). Previously this
    // page silently showed an empty table on success because
    // `rowsRes.ok` was always `undefined` → the `!...` branch ran.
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

  // Honor ?focus=<slug> once rows are loaded.
  useEffect(() => {
    if (!focusSlug || rows.length === 0) return
    const hit = rows.find((r) => r.slug === focusSlug)
    if (hit) setSelected(hit)
  }, [focusSlug, rows])

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filters.categories.length > 0 && !filters.categories.includes(r.category))
        return false
      if (filters.status === "active" && !r.is_active) return false
      if (filters.status === "inactive" && r.is_active) return false
      if (filters.premium === "premium" && !r.is_premium) return false
      if (filters.premium === "standard" && r.is_premium) return false
      if (filters.stockFilter !== "any") {
        if (!r.track_inventory) return false
        if (filters.stockFilter === "out_of_stock" && r.inventory_count !== 0)
          return false
        if (
          filters.stockFilter === "low_stock" &&
          !(r.inventory_count > 0 && r.inventory_count <= r.low_stock_threshold)
        )
          return false
        if (
          filters.stockFilter === "in_stock" &&
          !(r.inventory_count > r.low_stock_threshold)
        )
          return false
      }
      const q = filters.search.trim().toLowerCase()
      if (q) {
        const hay = [r.name, r.slug, r.sku, r.short_description, r.long_description]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [rows, filters])

  const hasActiveFilters =
    filters.categories.length > 0 ||
    filters.status !== "any" ||
    filters.stockFilter !== "any" ||
    filters.premium !== "any" ||
    filters.search.trim() !== ""

  function onExport() {
    downloadCsv(
      filtered,
      [
        { label: "Name", value: (p) => p.name },
        { label: "Slug", value: (p) => p.slug },
        { label: "SKU", value: (p) => p.sku ?? "" },
        { label: "Category", value: (p) => p.category },
        { label: "Price (USD)", value: (p) => (p.price_cents / 100).toFixed(2) },
        {
          label: "Compare-at (USD)",
          value: (p) =>
            p.compare_at_price_cents == null
              ? ""
              : (p.compare_at_price_cents / 100).toFixed(2),
        },
        { label: "Active", value: (p) => (p.is_active ? "yes" : "no") },
        { label: "Premium", value: (p) => (p.is_premium ? "yes" : "no") },
        {
          label: "Tracks inventory",
          value: (p) => (p.track_inventory ? "yes" : "no"),
        },
        { label: "On hand", value: (p) => String(p.inventory_count) },
        {
          label: "Low stock threshold",
          value: (p) => String(p.low_stock_threshold),
        },
        { label: "Display order", value: (p) => String(p.display_order) },
        { label: "Featured", value: (p) => (p.is_featured ? "yes" : "no") },
        { label: "Badge", value: (p) => p.badge_text ?? "" },
      ],
      `products-${new Date().toISOString().slice(0, 10)}.csv`,
    )
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-foreground">IAQ Store</h1>
          <p className="text-xs text-muted-foreground">
            Manage products, inventory, pricing, and merchandising for the
            customer-facing store.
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
            Add product
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          {errorMsg}
        </div>
      )}

      <ProductStatsStrip stats={stats} />

      <ProductFilters
        value={filters}
        onChange={setFilters}
        hasActiveFilters={hasActiveFilters}
      />

      {loading && rows.length === 0 ? (
        <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm p-10 text-center text-xs text-muted-foreground">
          Loading products…
        </div>
      ) : (
        <ProductTable rows={filtered} onRowClick={setSelected} />
      )}

      <ProductDetailDrawer
        open={selected != null}
        row={selected}
        onClose={() => setSelected(null)}
        onMutated={load}
      />

      <AdminCreateProductDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={load}
      />
    </div>
  )
}
