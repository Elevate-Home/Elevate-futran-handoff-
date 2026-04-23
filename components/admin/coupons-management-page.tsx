"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Plus, Download, RefreshCw } from "lucide-react"
import { listCoupons, getCouponStats } from "@/app/actions/admin-coupons"
import { listProducts } from "@/app/actions/admin-products"
import type { CouponRow, CouponStats } from "@/lib/admin/coupon-types"
import type { ProductRow } from "@/lib/admin/product-types"
import { CouponStatsStrip } from "./coupon-stats-strip"
import {
  CouponFilters,
  DEFAULT_COUPON_FILTERS,
  type CouponFilterState,
} from "./coupon-filters"
import { CouponTable } from "./coupon-table"
import { CouponDetailDrawer } from "./coupon-detail-drawer"
import { AdminCreateCouponDialog } from "./admin-create-coupon-dialog"
import { downloadCsv } from "@/lib/admin/csv"

/**
 * Orchestrator for /admin/coupons.
 *
 * Also loads the product list up-front (once per mount) so the
 * Targeting tab in the drawer doesn't need its own async roundtrip
 * -- the catalog is small and both surfaces need the same data.
 *
 * ?focus=<code> deep-links to a specific coupon, matching the Store
 * page pattern.
 */
export function CouponsManagementPage() {
  const searchParams = useSearchParams()
  const focusCode = searchParams.get("focus")

  const [rows, setRows] = useState<CouponRow[]>([])
  const [stats, setStats] = useState<CouponStats | null>(null)
  const [products, setProducts] = useState<ProductRow[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [filters, setFilters] = useState<CouponFilterState>(
    DEFAULT_COUPON_FILTERS,
  )
  const [selected, setSelected] = useState<CouponRow | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    const [rowsRes, statsRes, productsRes] = await Promise.all([
      listCoupons(),
      getCouponStats(),
      listProducts(),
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
    if (productsRes.success) setProducts(productsRes.data)
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // ?focus=<code> once rows arrive.
  useEffect(() => {
    if (!focusCode || rows.length === 0) return
    const hit = rows.find(
      (r) => r.code.toLowerCase() === focusCode.toLowerCase(),
    )
    if (hit) setSelected(hit)
  }, [focusCode, rows])

  const now = Date.now()
  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filters.status !== "any") {
        const expired =
          r.expires_at != null && new Date(r.expires_at).getTime() < now
        if (filters.status === "expired" && !expired) return false
        if (filters.status === "active" && (!r.is_active || expired))
          return false
        if (filters.status === "inactive" && r.is_active && !expired)
          return false
      }
      if (
        filters.discountTypes.length > 0 &&
        !filters.discountTypes.includes(r.discount_type)
      )
        return false
      if (filters.exclusive === "exclusive" && !r.is_exclusive) return false
      if (filters.exclusive === "stackable" && r.is_exclusive) return false
      const q = filters.search.trim().toLowerCase()
      if (q) {
        const hay = [r.code, r.title, r.description, r.discount_display_text]
          .join(" ")
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [rows, filters, now])

  const hasActiveFilters =
    filters.status !== "any" ||
    filters.discountTypes.length > 0 ||
    filters.exclusive !== "any" ||
    filters.search.trim() !== ""

  function onExport() {
    downloadCsv(
      filtered,
      [
        { label: "Code", value: (c) => c.code },
        { label: "Title", value: (c) => c.title },
        { label: "Type", value: (c) => c.discount_type },
        {
          label: "Value",
          value: (c) =>
            c.discount_type === "percent"
              ? `${(c.discount_value / 100).toFixed(2)}%`
              : c.discount_type === "flat"
                ? `$${(c.discount_value / 100).toFixed(2)}`
                : "free service",
        },
        {
          label: "Starts",
          value: (c) => (c.starts_at ? c.starts_at.slice(0, 10) : ""),
        },
        {
          label: "Expires",
          value: (c) => (c.expires_at ? c.expires_at.slice(0, 10) : ""),
        },
        { label: "Active", value: (c) => (c.is_active ? "yes" : "no") },
        { label: "Exclusive", value: (c) => (c.is_exclusive ? "yes" : "no") },
        { label: "Stackable", value: (c) => (c.stackable ? "yes" : "no") },
        { label: "Applies to", value: (c) => c.applies_to },
        {
          label: "Min subtotal",
          value: (c) => (c.min_subtotal_cents / 100).toFixed(2),
        },
        {
          label: "Max total uses",
          value: (c) => (c.max_uses_total ?? "") + "",
        },
        {
          label: "Max per customer",
          value: (c) => (c.max_uses_per_user ?? "") + "",
        },
        { label: "Redemptions", value: (c) => String(c.redemption_count) },
        {
          label: "Discount given",
          value: (c) => (c.total_discount_applied_cents / 100).toFixed(2),
        },
      ],
      `coupons-${new Date().toISOString().slice(0, 10)}.csv`,
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-foreground">Coupons &amp; Promotions</h1>
          <p className="text-xs text-muted-foreground">
            Manage discount codes, time windows, targeting, and usage limits.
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
            New coupon
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          {errorMsg}
        </div>
      )}

      <CouponStatsStrip stats={stats} />

      <CouponFilters
        value={filters}
        onChange={setFilters}
        hasActiveFilters={hasActiveFilters}
      />

      {loading && rows.length === 0 ? (
        <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm p-10 text-center text-xs text-muted-foreground">
          Loading coupons…
        </div>
      ) : (
        <CouponTable rows={filtered} onRowClick={setSelected} />
      )}

      <CouponDetailDrawer
        open={selected != null}
        row={selected}
        products={products}
        onClose={() => setSelected(null)}
        onMutated={load}
      />

      <AdminCreateCouponDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={load}
      />
    </div>
  )
}
