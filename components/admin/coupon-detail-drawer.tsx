"use client"

import { useEffect, useState, useTransition } from "react"
import {
  X,
  Save,
  Trash2,
  History,
  FileText,
  Percent,
  Target,
  Activity,
  Flame,
  Lock,
  Layers,
} from "lucide-react"
import {
  updateCoupon,
  deleteCoupon,
  listCouponAudit,
  listCouponRedemptions,
} from "@/app/actions/admin-coupons"
import {
  COUPON_DISCOUNT_TYPE_LABEL,
  type CouponRow,
  type CouponAuditRow,
  type CouponRedemptionRow,
  type CouponDiscountType,
  type CouponAppliesTo,
} from "@/lib/admin/coupon-types"
import {
  PRODUCT_CATEGORY_ORDER,
  PRODUCT_CATEGORY_LABEL,
  type ProductCategory,
  type ProductRow,
} from "@/lib/admin/product-types"

type Tab = "overview" | "rules" | "targeting" | "usage"

type Props = {
  open: boolean
  row: CouponRow | null
  products: ProductRow[]
  onClose: () => void
  onMutated: () => void
}

const TABS: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
  { id: "overview", label: "Overview", icon: <FileText size={12} /> },
  { id: "rules", label: "Discount Rules", icon: <Percent size={12} /> },
  { id: "targeting", label: "Targeting & Limits", icon: <Target size={12} /> },
  { id: "usage", label: "Usage & History", icon: <Activity size={12} /> },
]

/**
 * 4-tab coupon editor. Same visual language as the product drawer but
 * fewer tabs because coupons have a narrower surface (no merchandising,
 * no SEO, no images).
 *
 * "Discount Rules" vs "Targeting & Limits" are split deliberately: rules
 * (percent/flat/free, amount, display text) live together because they
 * are read-right-to-left as "what the customer saves"; targeting (which
 * products, caps, per-user limits) is "how we prevent abuse" and is a
 * different mental model even though some fields are short.
 */
export function CouponDetailDrawer({
  open,
  row,
  products,
  onClose,
  onMutated,
}: Props) {
  const [draft, setDraft] = useState<CouponRow | null>(row)
  const [tab, setTab] = useState<Tab>("overview")
  const [history, setHistory] = useState<CouponAuditRow[]>([])
  const [redemptions, setRedemptions] = useState<CouponRedemptionRow[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [isDeleting, startDelete] = useTransition()

  useEffect(() => {
    setDraft(row)
    setErr(null)
    setConfirmDelete(false)
    setTab("overview")
    setHistory([])
    setRedemptions([])
  }, [row])

  useEffect(() => {
    if (!row) return
    if (tab !== "usage") return
    let cancelled = false
    ;(async () => {
      const [h, r] = await Promise.all([
        listCouponAudit(row.id),
        listCouponRedemptions(row.id, 50),
      ])
      if (cancelled) return
      if (h.success) setHistory(h.data)
      if (r.success) setRedemptions(r.data)
    })()
    return () => {
      cancelled = true
    }
  }, [tab, row])

  if (!open || !draft || !row) return null

  function onSave() {
    if (!draft || !row) return
    setErr(null)
    const patch: Record<string, unknown> = { id: draft.id }
    const keys: Array<keyof CouponRow> = [
      "code",
      "title",
      "description",
      "discount_type",
      "discount_value",
      "discount_display_text",
      "starts_at",
      "expires_at",
      "is_active",
      "is_exclusive",
      "applies_to",
      "product_ids",
      "category_filters",
      "min_subtotal_cents",
      "max_uses_total",
      "max_uses_per_user",
      "stackable",
      "internal_notes",
    ]
    for (const k of keys) {
      if (JSON.stringify(draft[k]) !== JSON.stringify(row[k])) {
        patch[k] = draft[k]
      }
    }
    if (Object.keys(patch).length === 1) {
      onClose()
      return
    }
    startTransition(async () => {
      const res = await updateCoupon(
        patch as Parameters<typeof updateCoupon>[0],
      )
      if (!res.success) {
        setErr(res.error)
        return
      }
      onMutated()
      onClose()
    })
  }

  function onDelete(hard: boolean) {
    if (!draft) return
    startDelete(async () => {
      const res = await deleteCoupon({ id: draft.id, hard })
      if (!res.success) {
        setErr(res.error)
        return
      }
      onMutated()
      onClose()
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex">
      <button
        type="button"
        aria-label="Close drawer"
        onClick={onClose}
        className="flex-1 bg-background/60 backdrop-blur-sm"
      />
      <aside className="w-full max-w-2xl h-full bg-card border-l border-border/60 shadow-xl flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between p-5 border-b border-border/60">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-foreground font-mono truncate">
                {draft.code}
              </h2>
              {!draft.is_active && (
                <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wider bg-secondary text-muted-foreground">
                  Inactive
                </span>
              )}
              {draft.is_exclusive && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wider bg-[var(--elevate-gold)]/15 text-[var(--elevate-gold)]">
                  <Lock size={9} />
                  Exclusive
                </span>
              )}
              {draft.stackable && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wider bg-primary/15 text-primary">
                  <Layers size={9} />
                  Stackable
                </span>
              )}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground truncate">
              {draft.title || "Untitled coupon"}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
          >
            <X size={14} />
          </button>
        </div>

        {/* Tabs */}
        <div
          className="flex flex-wrap gap-1 px-4 pt-3 border-b border-border/60"
          role="tablist"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-t-md text-[11px] font-semibold transition-colors ${
                tab === t.id
                  ? "bg-background text-foreground border-t border-x border-border/60"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {err && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              {err}
            </div>
          )}

          {tab === "overview" && (
            <OverviewTab draft={draft} setDraft={setDraft} />
          )}
          {tab === "rules" && (
            <RulesTab draft={draft} setDraft={setDraft} />
          )}
          {tab === "targeting" && (
            <TargetingTab
              draft={draft}
              setDraft={setDraft}
              products={products}
            />
          )}
          {tab === "usage" && (
            <UsageTab
              redemptions={redemptions}
              history={history}
              coupon={draft}
            />
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-4 border-t border-border/60 bg-background/30">
          <div className="flex items-center gap-2">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-destructive/40 text-destructive text-xs font-semibold hover:bg-destructive/10 transition-colors"
              >
                <Trash2 size={12} />
                Delete
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground">
                  Confirm?
                </span>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => onDelete(false)}
                  className="px-2 py-1 rounded-md border border-border/60 text-[11px] font-semibold hover:bg-secondary transition-colors"
                >
                  Deactivate
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => onDelete(true)}
                  className="px-2 py-1 rounded-md bg-destructive text-destructive-foreground text-[11px] font-semibold hover:bg-destructive/90 transition-colors"
                >
                  Delete forever
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onSave}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            <Save size={12} />
            {isPending ? "Saving…" : "Save changes"}
          </button>
        </div>
      </aside>
    </div>
  )
}

// -----------------------------------------------------------------------------

type DraftProps = {
  draft: CouponRow
  setDraft: (r: CouponRow) => void
}

function OverviewTab({ draft, setDraft }: DraftProps) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Field label="Code">
          <input
            type="text"
            value={draft.code}
            onChange={(e) =>
              setDraft({ ...draft, code: e.target.value.toUpperCase() })
            }
            className={`${inputCls} font-mono`}
          />
        </Field>
        <Field label="Title">
          <input
            type="text"
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            className={inputCls}
          />
        </Field>
      </div>
      <Field label="Description (shown on customer coupon card)">
        <textarea
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          rows={3}
          className={`${inputCls} resize-y min-h-[80px]`}
        />
      </Field>
      <ToggleRow
        label="Active"
        hint="Inactive coupons cannot be redeemed but stay visible to admins for audit."
        checked={draft.is_active}
        onChange={(v) => setDraft({ ...draft, is_active: v })}
      />
      <Field label="Internal notes (admin only)">
        <textarea
          value={draft.internal_notes}
          onChange={(e) =>
            setDraft({ ...draft, internal_notes: e.target.value })
          }
          rows={3}
          className={`${inputCls} resize-y min-h-[80px]`}
          placeholder="Promo purpose, launch campaign, owner, etc."
        />
      </Field>
    </div>
  )
}

function RulesTab({ draft, setDraft }: DraftProps) {
  const isPercent = draft.discount_type === "percent"
  const isFlat = draft.discount_type === "flat"
  return (
    <div className="space-y-3">
      <Field label="Discount type">
        <select
          value={draft.discount_type}
          onChange={(e) =>
            setDraft({
              ...draft,
              discount_type: e.target.value as CouponDiscountType,
            })
          }
          className={inputCls}
        >
          {Object.entries(COUPON_DISCOUNT_TYPE_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Field>

      {(isPercent || isFlat) && (
        <Field
          label={
            isPercent
              ? "Percent off (e.g. 15 = 15%)"
              : "Flat amount off (USD)"
          }
        >
          <input
            type="number"
            min={0}
            step={isPercent ? "0.01" : "0.01"}
            value={
              isPercent
                ? (draft.discount_value / 100).toString()
                : (draft.discount_value / 100).toFixed(2)
            }
            onChange={(e) => {
              const n = Number(e.target.value)
              setDraft({
                ...draft,
                discount_value: isPercent
                  ? Math.round(n * 100) // basis points
                  : Math.round(n * 100), // cents
              })
            }}
            className={inputCls}
          />
        </Field>
      )}

      <Field label="Display text (shown on card; defaults to auto-formatted)">
        <input
          type="text"
          value={draft.discount_display_text}
          onChange={(e) =>
            setDraft({ ...draft, discount_display_text: e.target.value })
          }
          placeholder="e.g. 15% OFF YOUR NEXT SERVICE"
          className={inputCls}
        />
      </Field>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Field label="Starts at (optional)">
          <input
            type="datetime-local"
            value={toLocalInput(draft.starts_at)}
            onChange={(e) =>
              setDraft({ ...draft, starts_at: fromLocalInput(e.target.value) })
            }
            className={inputCls}
          />
        </Field>
        <Field label="Expires at (optional)">
          <input
            type="datetime-local"
            value={toLocalInput(draft.expires_at)}
            onChange={(e) =>
              setDraft({ ...draft, expires_at: fromLocalInput(e.target.value) })
            }
            className={inputCls}
          />
        </Field>
      </div>
    </div>
  )
}

function TargetingTab({
  draft,
  setDraft,
  products,
}: DraftProps & { products: ProductRow[] }) {
  return (
    <div className="space-y-3">
      <Field label="Applies to">
        <select
          value={draft.applies_to}
          onChange={(e) =>
            setDraft({
              ...draft,
              applies_to: e.target.value as CouponAppliesTo,
            })
          }
          className={inputCls}
        >
          <option value="all">All products and services</option>
          <option value="categories">Specific categories</option>
          <option value="products">Specific products</option>
        </select>
      </Field>

      {draft.applies_to === "categories" && (
        <Field label="Categories">
          <div className="flex flex-wrap gap-1.5">
            {PRODUCT_CATEGORY_ORDER.map((c) => {
              const active = draft.category_filters.includes(c)
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      category_filters: active
                        ? draft.category_filters.filter((x) => x !== c)
                        : [...draft.category_filters, c],
                    })
                  }
                  className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-1 rounded transition-colors ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary/60 text-muted-foreground hover:text-foreground"
                  }`}
                  aria-pressed={active}
                >
                  {PRODUCT_CATEGORY_LABEL[c as ProductCategory]}
                </button>
              )
            })}
          </div>
        </Field>
      )}

      {draft.applies_to === "products" && (
        <Field label="Products">
          <div className="max-h-48 overflow-y-auto rounded-lg border border-border/60 bg-background/40 p-2 space-y-1">
            {products.length === 0 ? (
              <p className="text-[11px] text-muted-foreground italic px-2 py-1">
                No products yet — add products in the Store first.
              </p>
            ) : (
              products.map((p) => {
                const active = draft.product_ids.includes(p.id)
                return (
                  <label
                    key={p.id}
                    className="flex items-center gap-2 px-2 py-1 rounded hover:bg-secondary/40 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() =>
                        setDraft({
                          ...draft,
                          product_ids: active
                            ? draft.product_ids.filter((x) => x !== p.id)
                            : [...draft.product_ids, p.id],
                        })
                      }
                      className="accent-primary"
                    />
                    <span className="text-xs text-foreground truncate">
                      {p.name}
                    </span>
                    <span className="ml-auto text-[10px] text-muted-foreground shrink-0">
                      {PRODUCT_CATEGORY_LABEL[p.category]}
                    </span>
                  </label>
                )
              })
            )}
          </div>
        </Field>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Field label="Min subtotal (USD)">
          <input
            type="number"
            min={0}
            step="0.01"
            value={(draft.min_subtotal_cents / 100).toFixed(2)}
            onChange={(e) =>
              setDraft({
                ...draft,
                min_subtotal_cents: Math.round(Number(e.target.value) * 100),
              })
            }
            className={inputCls}
          />
        </Field>
        <Field label="Max total uses">
          <input
            type="number"
            min={0}
            value={draft.max_uses_total ?? ""}
            onChange={(e) =>
              setDraft({
                ...draft,
                max_uses_total:
                  e.target.value === "" ? null : Number(e.target.value),
              })
            }
            placeholder="Unlimited"
            className={inputCls}
          />
        </Field>
        <Field label="Max uses per customer">
          <input
            type="number"
            min={0}
            value={draft.max_uses_per_user ?? ""}
            onChange={(e) =>
              setDraft({
                ...draft,
                max_uses_per_user:
                  e.target.value === "" ? null : Number(e.target.value),
              })
            }
            placeholder="Unlimited"
            className={inputCls}
          />
        </Field>
      </div>

      <ToggleRow
        label="Exclusive"
        hint="Exclusive coupons cannot be combined with any other active coupon on the same order."
        checked={draft.is_exclusive}
        onChange={(v) => setDraft({ ...draft, is_exclusive: v })}
      />
      <ToggleRow
        label="Stackable"
        hint="Stackable coupons can be combined with other stackable (non-exclusive) coupons."
        checked={draft.stackable}
        onChange={(v) => setDraft({ ...draft, stackable: v })}
      />
    </div>
  )
}

function UsageTab({
  coupon,
  redemptions,
  history,
}: {
  coupon: CouponRow
  redemptions: CouponRedemptionRow[]
  history: CouponAuditRow[]
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <MiniStat
          icon={<Flame size={12} />}
          label="Redemptions"
          value={String(coupon.redemption_count)}
        />
        <MiniStat
          icon={<Flame size={12} />}
          label="Discount given"
          value={`$${(coupon.total_discount_applied_cents / 100).toFixed(0)}`}
        />
        <MiniStat
          icon={<Flame size={12} />}
          label="Cap"
          value={
            coupon.max_uses_total ? `${coupon.max_uses_total} total` : "No cap"
          }
        />
        <MiniStat
          icon={<Flame size={12} />}
          label="Per customer"
          value={
            coupon.max_uses_per_user ? `${coupon.max_uses_per_user} max` : "No cap"
          }
        />
      </div>

      <div>
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
          Recent redemptions
        </div>
        {redemptions.length === 0 ? (
          <p className="text-[11px] text-muted-foreground italic">
            No redemptions recorded yet.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {redemptions.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between gap-3 rounded-md border border-border/40 bg-card/40 px-3 py-2 text-[11px]"
              >
                <div className="min-w-0">
                  <div className="text-foreground truncate">
                    {r.user_name || r.user_email || "—"}
                  </div>
                  {r.order_ref && (
                    <div className="text-muted-foreground truncate">
                      Order {r.order_ref}
                    </div>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <div className="font-semibold text-foreground">
                    -${(r.discount_applied_cents / 100).toFixed(2)}
                  </div>
                  <div className="text-muted-foreground text-[10px]">
                    {new Date(r.created_at).toLocaleDateString()}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1">
          <History size={10} />
          Audit history
        </div>
        {history.length === 0 ? (
          <p className="text-[11px] text-muted-foreground italic">
            No edits recorded yet.
          </p>
        ) : (
          <ol className="space-y-1.5">
            {history.map((h) => (
              <li
                key={h.id}
                className="rounded-md border border-border/40 bg-card/40 px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                    {h.action.replace(/_/g, " ")}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    {new Date(h.created_at).toLocaleString()}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-foreground">
                  {h.actor_name ?? h.actor_email ?? "System"}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  )
}

// -----------------------------------------------------------------------------

const inputCls =
  "w-full px-3 py-1.5 rounded-lg border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none transition-colors"

function Field({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
        {label}
      </span>
      {children}
    </label>
  )
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="flex items-start gap-3 rounded-lg border border-border/40 bg-background/40 p-3 cursor-pointer hover:bg-background/70 transition-colors">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 accent-primary"
      />
      <span className="flex-1">
        <span className="block text-xs font-semibold text-foreground">
          {label}
        </span>
        <span className="block text-[11px] text-muted-foreground">{hint}</span>
      </span>
    </label>
  )
}

function MiniStat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode
  label: string
  value: string
}) {
  return (
    <div className="rounded-lg border border-border/40 bg-card/40 p-2.5">
      <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-sm font-bold text-foreground truncate">
        {value}
      </div>
    </div>
  )
}

/** ISO → value for <input type="datetime-local"> (browser local tz). */
function toLocalInput(iso: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Local datetime-local string → ISO (or null for empty). */
function fromLocalInput(v: string): string | null {
  if (!v) return null
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return null
  return d.toISOString()
}
