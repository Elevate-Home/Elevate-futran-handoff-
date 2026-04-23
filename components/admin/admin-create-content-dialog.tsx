"use client"

import { useEffect, useState, useTransition } from "react"
import { X, Plus } from "lucide-react"
import { createContentBlock } from "@/app/actions/admin-content"
import {
  CONTENT_BLOCK_TYPES,
  CONTENT_BLOCK_TIERS,
  formatContentBlockType,
  type ContentBlockType,
  type ContentBlockTier,
} from "@/lib/admin/content-types"

/**
 * Create dialog for /admin/content. Minimal on purpose -- just enough
 * to create a draft row, then the drawer handles the rest of the
 * authoring flow. Matches the pattern used by <AdminCreateProductDialog>.
 */
export function AdminCreateContentDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: () => void
}) {
  const [type, setType] = useState<ContentBlockType>("promo_card")
  const [title, setTitle] = useState("")
  const [slug, setSlug] = useState("")
  const [tier, setTier] = useState<ContentBlockTier>("all")
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    if (!open) {
      setType("promo_card")
      setTitle("")
      setSlug("")
      setTier("all")
      setErrorMsg(null)
    }
  }, [open])

  if (!open) return null

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)
    if (!title.trim()) {
      setErrorMsg("Title is required.")
      return
    }
    startTransition(async () => {
      const res = await createContentBlock({
        type,
        slug: slug.trim() || undefined,
        title: title.trim(),
        target_tier: tier,
        status: "draft",
      })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onCreated()
      onClose()
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="absolute inset-0 bg-background/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <form
        onSubmit={onSubmit}
        className="relative w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="text-base font-bold text-foreground">
              New content block
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Creates a draft. Use the drawer to finish authoring and publish.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded-lg hover:bg-secondary text-muted-foreground"
          >
            <X size={14} />
          </button>
        </div>

        {errorMsg && (
          <div className="mb-3 rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive">
            {errorMsg}
          </div>
        )}

        <div className="space-y-3 text-sm">
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-foreground">
              Type
            </span>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as ContentBlockType)}
              className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              {CONTENT_BLOCK_TYPES.map((t) => (
                <option key={t} value={t}>
                  {formatContentBlockType(t)}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-foreground">
              Title
            </span>
            <input
              type="text"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Spring tune-up promo"
              className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-foreground">
              Slug{" "}
              <span className="font-normal text-muted-foreground">
                (optional — derived from title)
              </span>
            </span>
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="spring-tuneup"
              className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground font-mono focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-foreground">
              Target tier
            </span>
            <select
              value={tier}
              onChange={(e) => setTier(e.target.value as ContentBlockTier)}
              className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 capitalize"
            >
              {CONTENT_BLOCK_TIERS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 rounded-lg text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 disabled:opacity-50 transition-colors"
          >
            <Plus size={12} />
            {isPending ? "Creating…" : "Create draft"}
          </button>
        </div>
      </form>
    </div>
  )
}
