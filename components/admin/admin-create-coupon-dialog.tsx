"use client"

import { useState, useTransition } from "react"
import { X, Plus } from "lucide-react"
import { createCoupon } from "@/app/actions/admin-coupons"
import {
  COUPON_DISCOUNT_TYPE_LABEL,
  type CouponDiscountType,
} from "@/lib/admin/coupon-types"

type Props = {
  open: boolean
  onClose: () => void
  onCreated: () => void
}

/**
 * Minimal new-coupon dialog. Code + title + discount math + active.
 * Targeting and rules live in the detail drawer (which opens from the
 * table after create) because most coupons start as "apply to all" and
 * only specialize later.
 */
export function AdminCreateCouponDialog({ open, onClose, onCreated }: Props) {
  const [code, setCode] = useState("")
  const [title, setTitle] = useState("")
  const [discountType, setDiscountType] = useState<CouponDiscountType>("percent")
  const [amount, setAmount] = useState("")
  const [description, setDescription] = useState("")
  const [isActive, setIsActive] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  if (!open) return null

  function reset() {
    setCode("")
    setTitle("")
    setDiscountType("percent")
    setAmount("")
    setDescription("")
    setIsActive(true)
    setErr(null)
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErr(null)
    const normalizedCode = code.trim().toUpperCase()
    if (!normalizedCode) {
      setErr("Code is required.")
      return
    }
    if (!title.trim()) {
      setErr("Title is required.")
      return
    }

    let discount_value = 0
    if (discountType !== "free_service") {
      const n = Number(amount)
      if (!Number.isFinite(n) || n < 0) {
        setErr("Amount must be a non-negative number.")
        return
      }
      // Both percent (basis points) and flat (cents) are stored as
      // Math.round(n * 100) because the UI field is already in the
      // human-readable unit (percent or dollars).
      discount_value = Math.round(n * 100)
    }

    startTransition(async () => {
      const res = await createCoupon({
        code: normalizedCode,
        title: title.trim(),
        description: description.trim(),
        discount_type: discountType,
        discount_value,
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

  const isFreeService = discountType === "free_service"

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
            New coupon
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                Code
              </span>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                required
                autoFocus
                placeholder="SAVE15"
                className={`${inputCls} font-mono`}
              />
            </label>

            <label className="block">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                Title
              </span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="Early Access Savings"
                className={inputCls}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                Type
              </span>
              <select
                value={discountType}
                onChange={(e) =>
                  setDiscountType(e.target.value as CouponDiscountType)
                }
                className={inputCls}
              >
                {Object.entries(COUPON_DISCOUNT_TYPE_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>

            {!isFreeService && (
              <label className="block">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                  {discountType === "percent" ? "Percent (0–100)" : "Amount (USD)"}
                </span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required={!isFreeService}
                  placeholder={discountType === "percent" ? "15" : "25.00"}
                  className={inputCls}
                />
              </label>
            )}
          </div>

          <label className="block">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
              Description
            </span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Short copy shown on the customer coupon card"
              className={`${inputCls} resize-y min-h-[60px]`}
            />
          </label>

          <label className="flex items-center gap-2 rounded-lg border border-border/40 bg-background/40 p-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="accent-primary"
            />
            <span className="text-xs font-semibold text-foreground">
              Active on create
            </span>
          </label>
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
            {isPending ? "Creating…" : "Create coupon"}
          </button>
        </div>
      </form>
    </div>
  )
}

const inputCls =
  "w-full px-3 py-1.5 rounded-lg border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none transition-colors"
