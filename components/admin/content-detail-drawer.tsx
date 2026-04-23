"use client"

import { useEffect, useState, useTransition } from "react"
import {
  X,
  Save,
  Trash2,
  History,
  FileText,
  Type,
  CalendarClock,
  Eye,
  Send,
  Archive as ArchiveIcon,
} from "lucide-react"
import {
  updateContentBlock,
  deleteContentBlock,
  publishContentBlock,
  archiveContentBlock,
  listContentBlockAudit,
} from "@/app/actions/admin-content"
import {
  CONTENT_BLOCK_STATUSES,
  CONTENT_BLOCK_TIERS,
  formatContentBlockType,
  type ContentBlockRow,
  type ContentBlockAuditRow,
  type ContentBlockStatus,
  type ContentBlockTier,
} from "@/lib/admin/content-types"
import { ContentBlockRenderer } from "./content-block-renderer"

type Tab = "overview" | "content" | "schedule" | "preview" | "history"

type Props = {
  open: boolean
  row: ContentBlockRow | null
  onClose: () => void
  onMutated: () => void
}

const TABS: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
  { id: "overview", label: "Overview", icon: <FileText size={12} /> },
  { id: "content", label: "Content", icon: <Type size={12} /> },
  { id: "schedule", label: "Schedule", icon: <CalendarClock size={12} /> },
  { id: "preview", label: "Preview", icon: <Eye size={12} /> },
  { id: "history", label: "History", icon: <History size={12} /> },
]

/**
 * 5-tab detail drawer for content blocks. Save strategy matches the
 * product drawer: dirty-only patches so the audit log reads cleanly.
 *
 * Publish / Archive are one-click shortcuts that write their own
 * audit entries ("publish" / "archive") rather than going through
 * updateContentBlock -- makes History tab much easier to scan.
 */
export function ContentDetailDrawer({ open, row, onClose, onMutated }: Props) {
  const [draft, setDraft] = useState<ContentBlockRow | null>(row)
  const [tab, setTab] = useState<Tab>("overview")
  const [history, setHistory] = useState<ContentBlockAuditRow[]>([])
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [isSaving, startSave] = useTransition()
  const [isDeleting, startDelete] = useTransition()
  const [isLifecycle, startLifecycle] = useTransition()

  useEffect(() => {
    setDraft(row)
    setErrorMsg(null)
    setConfirmDelete(false)
    setTab("overview")
    setHistory([])
  }, [row])

  useEffect(() => {
    if (!row || tab !== "history" || history.length > 0) return
    let cancelled = false
    ;(async () => {
      const res = await listContentBlockAudit(row.id)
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
    const patch: Record<string, unknown> = { id: draft.id }
    const fields: Array<keyof ContentBlockRow> = [
      "title",
      "slug",
      "payload",
      "status",
      "publish_at",
      "unpublish_at",
      "target_tier",
      "display_order",
      "internal_notes",
    ]
    for (const k of fields) {
      if (JSON.stringify(draft[k]) !== JSON.stringify(row[k])) {
        patch[k] = draft[k]
      }
    }
    if (Object.keys(patch).length <= 1) {
      onClose()
      return
    }
    startSave(async () => {
      const res = await updateContentBlock(patch as Parameters<typeof updateContentBlock>[0])
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMutated()
      onClose()
    })
  }

  function onDelete() {
    if (!row) return
    startDelete(async () => {
      const res = await deleteContentBlock({ id: row.id })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMutated()
      onClose()
    })
  }

  function onPublish() {
    if (!row) return
    startLifecycle(async () => {
      const res = await publishContentBlock({ id: row.id })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMutated()
      onClose()
    })
  }

  function onArchive() {
    if (!row) return
    startLifecycle(async () => {
      const res = await archiveContentBlock({ id: row.id })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMutated()
      onClose()
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-background/60 backdrop-blur-sm" onClick={onClose} />
      <aside
        className="relative ml-auto w-full max-w-2xl h-full bg-card border-l border-border overflow-hidden flex flex-col"
        aria-label={`Edit content block ${row.title}`}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-border flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span>{formatContentBlockType(row.type)}</span>
              <span>•</span>
              <span className="capitalize">{row.target_tier}</span>
            </div>
            <h2 className="text-base font-bold text-foreground leading-tight truncate mt-0.5">
              {draft.title || "(untitled)"}
            </h2>
            <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
              {draft.slug}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground"
          >
            <X size={16} />
          </button>
        </div>

        {/* Tab strip */}
        <div className="px-3 border-b border-border overflow-x-auto">
          <div className="flex items-center gap-1 py-2">
            {TABS.map((t) => {
              const on = tab === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={
                    "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap " +
                    (on
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background border-border/60 text-muted-foreground hover:text-foreground hover:border-primary/40")
                  }
                >
                  {t.icon}
                  {t.label}
                </button>
              )
            })}
          </div>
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
          {tab === "content" && (
            <ContentTab draft={draft} setDraft={setDraft} />
          )}
          {tab === "schedule" && (
            <ScheduleTab draft={draft} setDraft={setDraft} />
          )}
          {tab === "preview" && <PreviewTab draft={draft} />}
          {tab === "history" && <HistoryTab history={history} />}
        </div>

        {/* Footer */}
        <div className="border-t border-border p-4 flex items-center gap-2 flex-wrap">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-destructive/40 text-xs font-semibold text-destructive hover:bg-destructive/10 transition-colors"
            >
              <Trash2 size={12} />
              Delete
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-destructive">
                Delete this block?
              </span>
              <button
                type="button"
                onClick={onDelete}
                disabled={isDeleting}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-destructive text-destructive-foreground text-xs font-semibold hover:bg-destructive/90 disabled:opacity-50 transition-colors"
              >
                {isDeleting ? "Deleting…" : "Yes, delete"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="text-[11px] text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
            </div>
          )}

          <div className="ml-auto flex items-center gap-2 flex-wrap">
            {draft.status !== "live" && (
              <button
                type="button"
                onClick={onPublish}
                disabled={isLifecycle}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--elevate-green)]/40 text-xs font-semibold text-[var(--elevate-green)] hover:bg-[var(--elevate-green)]/10 disabled:opacity-50 transition-colors"
              >
                <Send size={12} />
                Publish
              </button>
            )}
            {draft.status !== "archived" && (
              <button
                type="button"
                onClick={onArchive}
                disabled={isLifecycle}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border/60 text-xs font-semibold text-foreground hover:bg-secondary disabled:opacity-50 transition-colors"
              >
                <ArchiveIcon size={12} />
                Archive
              </button>
            )}
            <button
              type="button"
              onClick={onSave}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 disabled:opacity-50 transition-colors"
            >
              <Save size={12} />
              {isSaving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
      </aside>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tab: Overview
// ---------------------------------------------------------------------------
function OverviewTab({
  draft,
  setDraft,
}: {
  draft: ContentBlockRow
  setDraft: (next: ContentBlockRow) => void
}) {
  return (
    <div className="space-y-3 text-sm">
      <Field label="Title">
        <input
          type="text"
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </Field>

      <Field label="Slug" hint="Lowercase, hyphenated. Must be unique per type.">
        <input
          type="text"
          value={draft.slug}
          onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
          className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground font-mono focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Status">
          <select
            value={draft.status}
            onChange={(e) =>
              setDraft({
                ...draft,
                status: e.target.value as ContentBlockStatus,
              })
            }
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 capitalize"
          >
            {CONTENT_BLOCK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Target tier"
          hint="Phase 4 only delivers 'all' to public. Free/paid deliver in Phase 5."
        >
          <select
            value={draft.target_tier}
            onChange={(e) =>
              setDraft({
                ...draft,
                target_tier: e.target.value as ContentBlockTier,
              })
            }
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 capitalize"
          >
            {CONTENT_BLOCK_TIERS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field label="Display order">
        <input
          type="number"
          value={draft.display_order}
          onChange={(e) =>
            setDraft({ ...draft, display_order: Number(e.target.value) || 0 })
          }
          className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </Field>

      <Field label="Internal notes" hint="Not shown to customers.">
        <textarea
          rows={3}
          value={draft.internal_notes}
          onChange={(e) =>
            setDraft({ ...draft, internal_notes: e.target.value })
          }
          className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </Field>

      <div className="rounded-lg border border-border/60 bg-background/60 p-3 text-[11px] text-muted-foreground">
        <div>
          Created {new Date(draft.created_at).toLocaleString()}
          {draft.created_by_name ? ` by ${draft.created_by_name}` : ""}.
        </div>
        <div>
          Last edited {new Date(draft.updated_at).toLocaleString()}
          {draft.updated_by_name ? ` by ${draft.updated_by_name}` : ""}.
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tab: Content (payload editor)
// ---------------------------------------------------------------------------
// Per-type forms keep authoring ergonomic without rolling a full
// rich-text editor. AI snippets / FAQ answers get a big textarea;
// promo cards / banners get structured fields that mirror the
// renderer's expectations.
function ContentTab({
  draft,
  setDraft,
}: {
  draft: ContentBlockRow
  setDraft: (next: ContentBlockRow) => void
}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const payload = (draft.payload ?? {}) as Record<string, any>
  const setPayload = (patch: Record<string, unknown>) =>
    setDraft({ ...draft, payload: { ...payload, ...patch } })

  if (draft.type === "ai_snippet") {
    return (
      <div className="space-y-3 text-sm">
        <Field label="Role">
          <select
            value={(payload.role as string | undefined) ?? "system"}
            onChange={(e) => setPayload({ role: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="system">system</option>
            <option value="assistant">assistant</option>
            <option value="user">user</option>
          </select>
        </Field>
        <Field label="Snippet body" hint="Plain text. Used verbatim in prompts.">
          <textarea
            rows={14}
            value={(payload.body as string | undefined) ?? ""}
            onChange={(e) => setPayload({ body: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground font-mono focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </Field>
        <Field label="Weight" hint="Ordering for multi-snippet prompts. Lower runs first.">
          <input
            type="number"
            value={(payload.weight as number | undefined) ?? 0}
            onChange={(e) => setPayload({ weight: Number(e.target.value) || 0 })}
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </Field>
      </div>
    )
  }

  if (draft.type === "faq") {
    return (
      <div className="space-y-3 text-sm">
        <Field label="Question">
          <input
            type="text"
            value={(payload.question as string | undefined) ?? ""}
            onChange={(e) => setPayload({ question: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </Field>
        <Field label="Answer">
          <textarea
            rows={8}
            value={(payload.answer as string | undefined) ?? ""}
            onChange={(e) => setPayload({ answer: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </Field>
        <Field label="Category" hint="Optional grouping key.">
          <input
            type="text"
            value={(payload.category as string | undefined) ?? ""}
            onChange={(e) => setPayload({ category: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </Field>
      </div>
    )
  }

  if (draft.type === "testimonial") {
    return (
      <div className="space-y-3 text-sm">
        <Field label="Quote">
          <textarea
            rows={5}
            value={(payload.quote as string | undefined) ?? ""}
            onChange={(e) => setPayload({ quote: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Author">
            <input
              type="text"
              value={(payload.author as string | undefined) ?? ""}
              onChange={(e) => setPayload({ author: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </Field>
          <Field label="Author role">
            <input
              type="text"
              value={(payload.author_role as string | undefined) ?? ""}
              onChange={(e) => setPayload({ author_role: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </Field>
        </div>
        <Field label="Rating (1–5)">
          <input
            type="number"
            min={1}
            max={5}
            value={(payload.rating as number | undefined) ?? 5}
            onChange={(e) =>
              setPayload({
                rating: Math.max(1, Math.min(5, Number(e.target.value) || 5)),
              })
            }
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </Field>
      </div>
    )
  }

  // Shared fields used by promo_card and banner
  const common = (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Eyebrow">
          <input
            type="text"
            value={(payload.eyebrow as string | undefined) ?? ""}
            onChange={(e) => setPayload({ eyebrow: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </Field>
        <Field label="Icon" hint="Keys: heart, bar-chart, calendar, spark">
          <input
            type="text"
            value={(payload.icon as string | undefined) ?? ""}
            onChange={(e) => setPayload({ icon: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </Field>
      </div>
      <Field label="Headline">
        <input
          type="text"
          value={(payload.headline as string | undefined) ?? ""}
          onChange={(e) => setPayload({ headline: e.target.value })}
          className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </Field>
    </>
  )

  if (draft.type === "promo_card") {
    return (
      <div className="space-y-3 text-sm">
        {common}
        <Field label="Body">
          <textarea
            rows={4}
            value={(payload.body as string | undefined) ?? ""}
            onChange={(e) => setPayload({ body: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="CTA label">
            <input
              type="text"
              value={(payload.cta_label as string | undefined) ?? ""}
              onChange={(e) => setPayload({ cta_label: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </Field>
          <Field label="CTA href">
            <input
              type="text"
              value={(payload.cta_href as string | undefined) ?? ""}
              onChange={(e) => setPayload({ cta_href: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground font-mono focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </Field>
        </div>
        <Field label="Accent color">
          <select
            value={(payload.accent_color as string | undefined) ?? "green"}
            onChange={(e) => setPayload({ accent_color: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="green">green</option>
            <option value="blue">blue</option>
            <option value="amber">amber</option>
            <option value="red">red</option>
            <option value="neutral">neutral</option>
          </select>
        </Field>
      </div>
    )
  }

  // Banner
  return (
    <div className="space-y-3 text-sm">
      {common}
      <Field label="Subhead">
        <textarea
          rows={3}
          value={(payload.subhead as string | undefined) ?? ""}
          onChange={(e) => setPayload({ subhead: e.target.value })}
          className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </Field>
      <Field
        label="CTA actions (JSON)"
        hint="Array of {icon, label, sub, page}. Used for multi-action banners like the VIP welcome."
      >
        <textarea
          rows={8}
          value={JSON.stringify(payload.cta_actions ?? [], null, 2)}
          onChange={(e) => {
            try {
              const parsed = JSON.parse(e.target.value)
              setPayload({ cta_actions: parsed })
            } catch {
              // Let the textarea hold invalid JSON transiently so the
              // user can keep typing. Save will send it through as a
              // string, at which point the server will reject -- that
              // surfaces the error in the drawer's error strip.
              setPayload({ cta_actions_raw: e.target.value })
            }
          }}
          className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-xs text-foreground font-mono focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </Field>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tab: Schedule
// ---------------------------------------------------------------------------
function ScheduleTab({
  draft,
  setDraft,
}: {
  draft: ContentBlockRow
  setDraft: (next: ContentBlockRow) => void
}) {
  // HTML datetime-local wants "YYYY-MM-DDTHH:mm" (no timezone, no seconds).
  const toLocal = (iso: string | null): string => {
    if (!iso) return ""
    const d = new Date(iso)
    const pad = (n: number) => String(n).padStart(2, "0")
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(
      d.getDate(),
    )}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
  const fromLocal = (v: string): string | null =>
    v ? new Date(v).toISOString() : null

  return (
    <div className="space-y-3 text-sm">
      <div className="rounded-lg border border-border/60 bg-background/60 p-3 text-[11px] text-muted-foreground leading-relaxed">
        <strong className="text-foreground">How scheduling works:</strong>{" "}
        Public clients only see this block while it is{" "}
        <code>live</code>, not soft-deleted, and inside the window below.
        Leave a field blank for open-ended. The RLS window check runs at
        query time, so scheduled rows do not need a cron job.
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Publish at">
          <input
            type="datetime-local"
            value={toLocal(draft.publish_at)}
            onChange={(e) =>
              setDraft({ ...draft, publish_at: fromLocal(e.target.value) })
            }
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </Field>
        <Field label="Unpublish at">
          <input
            type="datetime-local"
            value={toLocal(draft.unpublish_at)}
            onChange={(e) =>
              setDraft({ ...draft, unpublish_at: fromLocal(e.target.value) })
            }
            className="w-full px-3 py-2 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </Field>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tab: Preview
// ---------------------------------------------------------------------------
function PreviewTab({ draft }: { draft: ContentBlockRow }) {
  return (
    <div className="space-y-3 text-sm">
      <div className="rounded-lg border border-border/60 bg-background/60 p-3 text-[11px] text-muted-foreground leading-relaxed">
        Live preview of the current unsaved draft. Tier targeting is
        ignored here so authors can always see what they&apos;re building.
      </div>
      <ContentBlockRenderer row={draft} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tab: History
// ---------------------------------------------------------------------------
function HistoryTab({ history }: { history: ContentBlockAuditRow[] }) {
  if (history.length === 0) {
    return (
      <div className="rounded-lg border border-border/60 bg-background/60 p-4 text-center text-xs text-muted-foreground">
        No history yet.
      </div>
    )
  }
  return (
    <ol className="space-y-2 text-sm">
      {history.map((h) => (
        <li
          key={h.id}
          className="rounded-lg border border-border/60 bg-background/60 p-3"
        >
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="font-semibold text-foreground capitalize">
              {h.action.replaceAll("_", " ")}
            </span>
            <span>{new Date(h.created_at).toLocaleString()}</span>
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {h.actor_name || h.actor_email || "Unknown actor"}
          </div>
          {h.note && (
            <div className="mt-1.5 text-xs text-foreground italic">
              &ldquo;{h.note}&rdquo;
            </div>
          )}
          {Object.keys(h.changes).length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer text-[11px] text-primary hover:underline">
                View diff
              </summary>
              <pre className="mt-1.5 p-2 rounded bg-background border border-border/60 text-[10px] font-mono text-foreground whitespace-pre-wrap break-all">
                {JSON.stringify(h.changes, null, 2)}
              </pre>
            </details>
          )}
        </li>
      ))}
    </ol>
  )
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <label className="block space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-semibold text-foreground">
          {label}
        </span>
        {hint && (
          <span className="text-[10px] text-muted-foreground">{hint}</span>
        )}
      </div>
      {children}
    </label>
  )
}
