"use client"

import { useState, useTransition } from "react"
import { X, Plus } from "lucide-react"
import { createProduct } from "@/app/actions/admin-products"
import {
  PRODUCT_CATEGORY_ORDER,
  PRODUCT_CATEGORY_LABEL,
  type ProductCategory,
} from "@/lib/admin/product-types"

type Props = {
  open: boolean
  onClose: () => void
  onCreated: () => void
}

/**
 * Minimal new-product dialog. Keeps the initial form deliberately
 * short (name, price, category, active) so the most common case --
 * "I want to add a product to the catalog and I'll fine-tune the
 * details later" -- is two clicks away from a saved row.
 *
 * Everything else (SEO, merchandising, images, inventory) lives in
 * the detail drawer which opens automatically after create.
 */
export function AdminCreateProductDialog({
  open,
  onClose,
  onCreated,
}: Props) {
  const [name, setName] = useState("")
  const [priceUsd, setPriceUsd] = useState("")
  const [category, setCategory] = useState<ProductCategory>("filter")
  const [shortDesc, setShortDesc] = useState("")
  const [isPremium, setIsPremium] = useState(false)
  const [isActive, setIsActive] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  if (!open) return null

  function reset() {
    setName("")
    setPriceUsd("")
    setCategory("filter")
    setShortDesc("")
    setIsPremium(false)
    setIsActive(true)
    setErr(null)
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErr(null)
    const trimmedName = name.trim()
    if (!trimmedName) {
      setErr("Name is required.")
      return
    }
    const priceCents = Math.round(Number(priceUsd) * 100)
    if (!Number.isFinite(priceCents) || priceCents < 0) {
      setErr("Price must be a non-negative number.")
      return
    }
    startTransition(async () => {
      const res = await createProduct({
        name: trimmedName,
        price_cents: priceCents,
        category,
        short_description: shortDesc.trim(),
        is_premium: isPremium,
        is_active: isActive,
      })
      if (!res.success) {
        setErr(res.error)
        return
      }
      reset()
      onCreated()
      onClose()
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-background/70 backdrop-blur-sm"
      />
      <form
        onSubmit={onSubmit}
        className="relative w-full max-w-lg rounded-xl border border-border/60 bg-card shadow-xl"
      >
        <div className="flex items-center justify-between p-4 border-b border-border/60">
          <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Plus size={14} />
            Add product
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
          >
            <X size={14} />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {err && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              {err}
            </div>
          )}

          <label className="block">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
              Name
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoFocus
              className={inputCls}
            />
          </label>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                Price (USD)
              </span>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
                  $
                </span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={priceUsd}
                  onChange={(e) => setPriceUsd(e.target.value)}
                  required
                  className={`${inputCls} pl-6`}
                />
              </div>
            </label>

            <label className="block">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                Category
              </span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ProductCategory)}
                className={inputCls}
              >
                {PRODUCT_CATEGORY_ORDER.map((c) => (
                  <option key={c} value={c}>
                    {PRODUCT_CATEGORY_LABEL[c]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
              Short description
            </span>
            <textarea
              value={shortDesc}
              onChange={(e) => setShortDesc(e.target.value)}
              rows={2}
              placeholder="One-line pitch shown on the product card"
              className={`${inputCls} resize-y min-h-[60px]`}
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center gap-2 rounded-lg border border-border/40 bg-background/40 p-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="accent-primary"
              />
              <span className="text-xs font-semibold text-foreground">
                Active
              </span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-border/40 bg-background/40 p-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isPremium}
                onChange={(e) => setIsPremium(e.target.checked)}
                className="accent-primary"
              />
              <span className="text-xs font-semibold text-foreground">
                Premium-only
              </span>
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 p-4 border-t border-border/60 bg-background/30">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-border/60 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            <Plus size={12} />
            {isPending ? "Creating…" : "Create product"}
          </button>
        </div>
      </form>
    </div>
  )
}

const inputCls =
  "w-full px-3 py-1.5 rounded-lg border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none transition-colors"
