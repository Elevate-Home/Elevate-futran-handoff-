"use client"

import { useEffect, useState, useTransition } from "react"
import {
  X,
  Save,
  Trash2,
  History,
  Image as ImageIcon,
  Tag as TagIcon,
  DollarSign,
  Package,
  Sparkles,
  Search as SearchIcon,
  FileText,
  Plus,
  ArrowUp,
  ArrowDown,
} from "lucide-react"
import {
  updateProduct,
  deleteProduct,
  listProductAudit,
  addProductImage,
  removeProductImage,
  reorderProductImages,
} from "@/app/actions/admin-products"
import {
  PRODUCT_CATEGORY_ORDER,
  PRODUCT_CATEGORY_LABEL,
  type ProductRow,
  type ProductAuditRow,
  type ProductImageRow,
  type ProductCategory,
} from "@/lib/admin/product-types"

type Tab =
  | "overview"
  | "pricing"
  | "inventory"
  | "images"
  | "merchandising"
  | "access"
  | "seo"
  | "notes"
  | "history"

type Props = {
  open: boolean
  row: ProductRow | null
  onClose: () => void
  onMutated: () => void
}

const TABS: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
  { id: "overview", label: "Overview", icon: <FileText size={12} /> },
  { id: "pricing", label: "Pricing", icon: <DollarSign size={12} /> },
  { id: "inventory", label: "Inventory", icon: <Package size={12} /> },
  { id: "images", label: "Images", icon: <ImageIcon size={12} /> },
  { id: "merchandising", label: "Merchandising", icon: <TagIcon size={12} /> },
  { id: "access", label: "Access", icon: <Sparkles size={12} /> },
  { id: "seo", label: "SEO", icon: <SearchIcon size={12} /> },
  { id: "notes", label: "Notes", icon: <FileText size={12} /> },
  { id: "history", label: "History", icon: <History size={12} /> },
]

/**
 * 9-tab product editor drawer.
 *
 * Save strategy is "dirty-only": the Save button sends only fields that
 * differ from the original row, which keeps audit diffs readable and
 * avoids clobbering concurrent edits from another tab.
 *
 * Image management is a separate mini-CRUD per row (each add/remove/
 * reorder is its own server action call) rather than batched with the
 * main save, because image URLs live in a child table with their own
 * RLS and the reorder affects multiple rows. Keeping it separate means
 * "Save" on the Overview tab never has surprising side-effects on the
 * Images tab.
 */
export function ProductDetailDrawer({ open, row, onClose, onMutated }: Props) {
  const [draft, setDraft] = useState<ProductRow | null>(row)
  const [tab, setTab] = useState<Tab>("overview")
  const [history, setHistory] = useState<ProductAuditRow[]>([])
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [isDeleting, startDelete] = useTransition()

  // Reset draft whenever drawer opens on a new row.
  useEffect(() => {
    setDraft(row)
    setErrorMsg(null)
    setConfirmDelete(false)
    setTab("overview")
    setHistory([])
  }, [row])

  // Lazy-load audit history the first time the History tab is opened.
  useEffect(() => {
    if (!row) return
    if (tab !== "history") return
    if (history.length > 0) return
    let cancelled = false
    ;(async () => {
      const res = await listProductAudit(row.id)
      if (!cancelled && res.success) setHistory(res.data)
    })()
    return () => {
      cancelled = true
    }
  }, [tab, row, history.length])

  if (!open || !draft || !row) return null

  function onSave() {
    if (!draft || !row) return
    setErrorMsg(null)
    // Dirty diff -- only ship what changed.
    const patch: Record<string, unknown> = { id: draft.id }
    const keys: Array<keyof ProductRow> = [
      "slug",
      "name",
      "sku",
      "short_description",
      "long_description",
      "price_cents",
      "compare_at_price_cents",
      "category",
      "inventory_count",
      "low_stock_threshold",
      "track_inventory",
      "image_url",
      "is_premium",
      "is_active",
      "display_order",
      "is_featured",
      "badge_text",
      "badge_color",
      "seo_title",
      "seo_description",
      "seo_keywords",
      "internal_notes",
      "public_notes",
    ]
    for (const k of keys) {
      if (JSON.stringify(draft[k]) !== JSON.stringify(row[k])) {
        patch[k] = draft[k]
      }
    }
    if (Object.keys(patch).length === 1) {
      // Only `id`, nothing changed.
      onClose()
      return
    }
    startTransition(async () => {
      const res = await updateProduct(patch as Parameters<typeof updateProduct>[0])
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMutated()
      onClose()
    })
  }

  function onDelete(hard: boolean) {
    if (!draft) return
    startDelete(async () => {
      const res = await deleteProduct({ id: draft.id, hard })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMutated()
      onClose()
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Scrim */}
      <button
        type="button"
        aria-label="Close drawer"
        onClick={onClose}
        className="flex-1 bg-background/60 backdrop-blur-sm"
      />
      <aside className="w-full max-w-3xl h-full bg-card border-l border-border/60 shadow-xl flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between p-5 border-b border-border/60">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-foreground truncate">
                {draft.name || "Untitled product"}
              </h2>
              {!draft.is_active && (
                <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wider bg-secondary text-muted-foreground">
                  Inactive
                </span>
              )}
              {draft.is_premium && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wider bg-primary/15 text-primary">
                  <Sparkles size={9} />
                  Premium
                </span>
              )}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground truncate">
              /{draft.slug}
              {draft.sku ? ` · SKU ${draft.sku}` : ""}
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
          {errorMsg && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              {errorMsg}
            </div>
          )}

          {tab === "overview" && (
            <OverviewTab draft={draft} setDraft={setDraft} />
          )}
          {tab === "pricing" && (
            <PricingTab draft={draft} setDraft={setDraft} />
          )}
          {tab === "inventory" && (
            <InventoryTab draft={draft} setDraft={setDraft} />
          )}
          {tab === "images" && (
            <ImagesTab row={row} onMutated={onMutated} />
          )}
          {tab === "merchandising" && (
            <MerchandisingTab draft={draft} setDraft={setDraft} />
          )}
          {tab === "access" && <AccessTab draft={draft} setDraft={setDraft} />}
          {tab === "seo" && <SeoTab draft={draft} setDraft={setDraft} />}
          {tab === "notes" && <NotesTab draft={draft} setDraft={setDraft} />}
          {tab === "history" && <HistoryTab history={history} />}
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
// Tab content components. Kept colocated because they're read-or-edit
// of the same draft state and splitting them across files would force
// prop-drilling setDraft three levels deep.
// -----------------------------------------------------------------------------

type DraftProps = {
  draft: ProductRow
  setDraft: (r: ProductRow) => void
}

function OverviewTab({ draft, setDraft }: DraftProps) {
  return (
    <div className="space-y-3">
      <Field label="Name">
        <input
          type="text"
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          className={inputCls}
        />
      </Field>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Field label="Slug (URL)">
          <input
            type="text"
            value={draft.slug}
            onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
            className={inputCls}
          />
        </Field>
        <Field label="SKU">
          <input
            type="text"
            value={draft.sku ?? ""}
            onChange={(e) =>
              setDraft({ ...draft, sku: e.target.value || null })
            }
            className={inputCls}
          />
        </Field>
      </div>
      <Field label="Category">
        <select
          value={draft.category}
          onChange={(e) =>
            setDraft({ ...draft, category: e.target.value as ProductCategory })
          }
          className={inputCls}
        >
          {PRODUCT_CATEGORY_ORDER.map((c) => (
            <option key={c} value={c}>
              {PRODUCT_CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Short description (card copy)">
        <textarea
          value={draft.short_description}
          onChange={(e) =>
            setDraft({ ...draft, short_description: e.target.value })
          }
          rows={2}
          className={`${inputCls} resize-y min-h-[60px]`}
        />
      </Field>
      <Field label="Long description (product detail)">
        <textarea
          value={draft.long_description}
          onChange={(e) =>
            setDraft({ ...draft, long_description: e.target.value })
          }
          rows={5}
          className={`${inputCls} resize-y min-h-[120px]`}
        />
      </Field>
      <ToggleRow
        label="Active"
        hint="Inactive products are hidden from the customer store but kept in the database."
        checked={draft.is_active}
        onChange={(v) => setDraft({ ...draft, is_active: v })}
      />
    </div>
  )
}

function PricingTab({ draft, setDraft }: DraftProps) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Field label="Price (USD)">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
              $
            </span>
            <input
              type="number"
              step="0.01"
              min={0}
              value={(draft.price_cents / 100).toFixed(2)}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  price_cents: Math.round(Number(e.target.value) * 100),
                })
              }
              className={`${inputCls} pl-6`}
            />
          </div>
        </Field>
        <Field label="Compare-at price (optional)">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
              $
            </span>
            <input
              type="number"
              step="0.01"
              min={0}
              value={
                draft.compare_at_price_cents == null
                  ? ""
                  : (draft.compare_at_price_cents / 100).toFixed(2)
              }
              onChange={(e) =>
                setDraft({
                  ...draft,
                  compare_at_price_cents:
                    e.target.value === ""
                      ? null
                      : Math.round(Number(e.target.value) * 100),
                })
              }
              placeholder="No sale"
              className={`${inputCls} pl-6`}
            />
          </div>
        </Field>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Compare-at price shows the original (struck-through) price on the
        product card when set higher than the current price.
      </p>
    </div>
  )
}

function InventoryTab({ draft, setDraft }: DraftProps) {
  return (
    <div className="space-y-3">
      <ToggleRow
        label="Track inventory"
        hint="When on, out-of-stock products automatically hide their Add to Cart button."
        checked={draft.track_inventory}
        onChange={(v) => setDraft({ ...draft, track_inventory: v })}
      />
      {draft.track_inventory && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="Units on hand">
            <input
              type="number"
              min={0}
              value={draft.inventory_count}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  inventory_count: Math.max(0, Number(e.target.value)),
                })
              }
              className={inputCls}
            />
          </Field>
          <Field label="Low-stock threshold">
            <input
              type="number"
              min={0}
              value={draft.low_stock_threshold}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  low_stock_threshold: Math.max(0, Number(e.target.value)),
                })
              }
              className={inputCls}
            />
          </Field>
        </div>
      )}
    </div>
  )
}

function ImagesTab({
  row,
  onMutated,
}: {
  row: ProductRow
  onMutated: () => void
}) {
  const [url, setUrl] = useState("")
  const [alt, setAlt] = useState("")
  const [isAdding, startAdd] = useTransition()
  const [isReordering, startReorder] = useTransition()

  async function add() {
    const v = url.trim()
    if (!v) return
    startAdd(async () => {
      const res = await addProductImage({
        productId: row.id,
        url: v,
        altText: alt.trim() || row.name,
      })
      if (res.success) {
        setUrl("")
        setAlt("")
        onMutated()
      }
    })
  }

  async function remove(imageId: string) {
    const res = await removeProductImage({ imageId })
    if (res.success) onMutated()
  }

  function move(img: ProductImageRow, dir: -1 | 1) {
    const sorted = [...row.images].sort(
      (a, b) => a.display_order - b.display_order,
    )
    const idx = sorted.findIndex((i) => i.id === img.id)
    const nextIdx = idx + dir
    if (nextIdx < 0 || nextIdx >= sorted.length) return
    const reordered = [...sorted]
    reordered.splice(idx, 1)
    reordered.splice(nextIdx, 0, img)
    startReorder(async () => {
      const res = await reorderProductImages({
        productId: row.id,
        imageIds: reordered.map((i) => i.id),
      })
      if (res.success) onMutated()
    })
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border/60 bg-background/40 p-3 space-y-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Hero image (on card)
        </div>
        <HeroPreview url={row.image_url} alt={row.name} />
        <p className="text-[11px] text-muted-foreground">
          The hero image is set on the Overview/Pricing row via the{" "}
          <code className="text-foreground">image_url</code> field — edit it
          there, then Save. The gallery below is shown on the product detail
          page.
        </p>
      </div>

      <div className="rounded-lg border border-border/60 bg-background/40 p-3 space-y-3">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Gallery
        </div>
        {row.images.length === 0 ? (
          <p className="text-[11px] text-muted-foreground italic">
            No gallery images yet. Paste a URL below to add one.
          </p>
        ) : (
          <ul className="space-y-2">
            {[...row.images]
              .sort((a, b) => a.display_order - b.display_order)
              .map((img, idx, arr) => (
                <li
                  key={img.id}
                  className="flex items-center gap-3 rounded-md border border-border/40 bg-card/40 p-2"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url || "/placeholder.svg"}
                    alt={img.alt_text || row.name}
                    className="w-14 h-14 rounded object-cover border border-border/60 bg-secondary/40"
                    loading="lazy"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] text-foreground truncate">
                      {img.url}
                    </div>
                    <div className="text-[10px] text-muted-foreground truncate">
                      {img.alt_text || "(no alt text)"}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <IconBtn
                      disabled={idx === 0 || isReordering}
                      onClick={() => move(img, -1)}
                      label="Move up"
                    >
                      <ArrowUp size={12} />
                    </IconBtn>
                    <IconBtn
                      disabled={idx === arr.length - 1 || isReordering}
                      onClick={() => move(img, 1)}
                      label="Move down"
                    >
                      <ArrowDown size={12} />
                    </IconBtn>
                    <IconBtn onClick={() => remove(img.id)} label="Remove">
                      <Trash2 size={12} />
                    </IconBtn>
                  </div>
                </li>
              ))}
          </ul>
        )}

        <div className="border-t border-border/40 pt-3 space-y-2">
          <Field label="Image URL">
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://…"
              className={inputCls}
            />
          </Field>
          <Field label="Alt text (accessibility)">
            <input
              type="text"
              value={alt}
              onChange={(e) => setAlt(e.target.value)}
              placeholder={`Defaults to product name: ${row.name}`}
              className={inputCls}
            />
          </Field>
          <button
            type="button"
            onClick={add}
            disabled={isAdding || !url.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            <Plus size={12} />
            {isAdding ? "Adding…" : "Add to gallery"}
          </button>
        </div>
      </div>
    </div>
  )
}

function MerchandisingTab({ draft, setDraft }: DraftProps) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Field label="Display order (lower = earlier)">
          <input
            type="number"
            value={draft.display_order}
            onChange={(e) =>
              setDraft({ ...draft, display_order: Number(e.target.value) })
            }
            className={inputCls}
          />
        </Field>
        <Field label="Hero image URL">
          <input
            type="url"
            value={draft.image_url ?? ""}
            onChange={(e) =>
              setDraft({ ...draft, image_url: e.target.value || null })
            }
            placeholder="https://…"
            className={inputCls}
          />
        </Field>
      </div>
      <ToggleRow
        label="Featured"
        hint="Shown in the Featured shelf on the customer store."
        checked={draft.is_featured}
        onChange={(v) => setDraft({ ...draft, is_featured: v })}
      />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Field label="Badge text (optional)">
          <input
            type="text"
            value={draft.badge_text ?? ""}
            onChange={(e) =>
              setDraft({ ...draft, badge_text: e.target.value || null })
            }
            placeholder="NEW, POPULAR, MEMBER DEAL…"
            className={inputCls}
          />
        </Field>
        <Field label="Badge color (hex)">
          <input
            type="text"
            value={draft.badge_color ?? ""}
            onChange={(e) =>
              setDraft({ ...draft, badge_color: e.target.value || null })
            }
            placeholder="#d4a84b"
            className={inputCls}
          />
        </Field>
      </div>
    </div>
  )
}

function AccessTab({ draft, setDraft }: DraftProps) {
  return (
    <div className="space-y-3">
      <ToggleRow
        label="Premium (member-only)"
        hint="When on, only paid-tier customers (premium / vip) can purchase. Free-tier customers see the product but with a Members-Only badge."
        checked={draft.is_premium}
        onChange={(v) => setDraft({ ...draft, is_premium: v })}
      />
    </div>
  )
}

function SeoTab({ draft, setDraft }: DraftProps) {
  const [kwDraft, setKwDraft] = useState("")
  function addKw() {
    const v = kwDraft.trim()
    if (!v) return
    if (draft.seo_keywords.includes(v)) return
    setDraft({ ...draft, seo_keywords: [...draft.seo_keywords, v] })
    setKwDraft("")
  }
  return (
    <div className="space-y-3">
      <Field label="SEO title">
        <input
          type="text"
          value={draft.seo_title ?? ""}
          onChange={(e) =>
            setDraft({ ...draft, seo_title: e.target.value || null })
          }
          placeholder="Defaults to product name"
          className={inputCls}
        />
      </Field>
      <Field label="Meta description">
        <textarea
          value={draft.seo_description ?? ""}
          onChange={(e) =>
            setDraft({ ...draft, seo_description: e.target.value || null })
          }
          rows={3}
          className={`${inputCls} resize-y min-h-[80px]`}
          placeholder="Defaults to the short description"
        />
      </Field>
      <Field label="Keywords">
        <div className="flex gap-2">
          <input
            type="text"
            value={kwDraft}
            onChange={(e) => setKwDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                addKw()
              }
            }}
            placeholder="Type and press Enter"
            className={inputCls}
          />
          <button
            type="button"
            onClick={addKw}
            className="px-3 py-1.5 rounded-lg border border-border/60 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
          >
            Add
          </button>
        </div>
        {draft.seo_keywords.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {draft.seo_keywords.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    seo_keywords: draft.seo_keywords.filter((x) => x !== k),
                  })
                }
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-secondary text-xs text-foreground hover:bg-secondary/70 transition-colors"
                aria-label={`Remove ${k}`}
              >
                {k}
                <X size={10} />
              </button>
            ))}
          </div>
        )}
      </Field>
    </div>
  )
}

function NotesTab({ draft, setDraft }: DraftProps) {
  return (
    <div className="space-y-3">
      <Field label="Internal notes (admin only)">
        <textarea
          value={draft.internal_notes}
          onChange={(e) => setDraft({ ...draft, internal_notes: e.target.value })}
          rows={4}
          className={`${inputCls} resize-y min-h-[100px]`}
          placeholder="Supplier info, reorder cadence, variant notes…"
        />
      </Field>
      <Field label="Public notes (shown on product page)">
        <textarea
          value={draft.public_notes}
          onChange={(e) => setDraft({ ...draft, public_notes: e.target.value })}
          rows={4}
          className={`${inputCls} resize-y min-h-[100px]`}
          placeholder="Warranty info, shipping notes, FAQs…"
        />
      </Field>
    </div>
  )
}

function HistoryTab({ history }: { history: ProductAuditRow[] }) {
  if (history.length === 0) {
    return (
      <p className="text-[11px] text-muted-foreground italic">
        No edits recorded yet.
      </p>
    )
  }
  return (
    <ol className="space-y-2">
      {history.map((h) => (
        <li
          key={h.id}
          className="rounded-md border border-border/40 bg-card/40 p-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
              {h.action.replace(/_/g, " ")}
            </span>
            <span className="text-[10px] text-muted-foreground">
              {new Date(h.created_at).toLocaleString()}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-foreground">
            {h.actor_name ?? h.actor_email ?? "System"}
          </div>
          {h.note && (
            <div className="mt-1 text-[11px] text-muted-foreground italic">
              {h.note}
            </div>
          )}
        </li>
      ))}
    </ol>
  )
}

// -----------------------------------------------------------------------------
// Tiny shared primitives. Kept here (not in ui/) because they're
// deliberately non-reusable: specific to the Phase 2 / 3 admin forms'
// compact visual density and wouldn't fit the rest of the app.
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

function IconBtn({
  children,
  onClick,
  disabled,
  label,
}: {
  children: React.ReactNode
  onClick: () => void
  disabled?: boolean
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="p-1.5 rounded-md border border-border/60 text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-30"
    >
      {children}
    </button>
  )
}

function HeroPreview({ url, alt }: { url: string | null; alt: string }) {
  if (!url) {
    return (
      <div className="w-24 h-24 rounded-md bg-secondary/60 border border-border/60 flex items-center justify-center text-muted-foreground text-[10px] font-semibold uppercase tracking-wider">
        No hero
      </div>
    )
  }
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={url || "/placeholder.svg"}
      alt={alt}
      className="w-24 h-24 rounded-md object-cover border border-border/60 bg-secondary/40"
      loading="lazy"
    />
  )
}
