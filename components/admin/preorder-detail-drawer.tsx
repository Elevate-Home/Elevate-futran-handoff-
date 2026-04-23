"use client"

import { useEffect, useState, useTransition } from "react"
import {
  X,
  Mail,
  Phone,
  MapPin,
  Calendar,
  User as UserIcon,
  Save,
  Trash2,
  ExternalLink,
  History,
  Tag as TagIcon,
  CreditCard,
  Wrench,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
} from "lucide-react"
import {
  updatePreorder,
  deletePreorder,
  listPreorderStatusHistory,
} from "@/app/actions/admin-preorders"
import { resyncPreorderHcpMirrorAction } from "@/app/actions/admin-preorder-hcp"
import type {
  PreorderRow,
  PreorderAssignee,
  PreorderStatusHistoryRow,
} from "@/lib/admin/preorder-types"
import { StatusBadge } from "./preorder-table"
import {
  PREORDER_STATUS_ORDER,
  PREORDER_STATUS_LABEL,
} from "./preorder-filters"
import { MatchPreorderHcpDialog } from "./match-preorder-hcp-dialog"

type Props = {
  open: boolean
  row: PreorderRow | null
  assignees: PreorderAssignee[]
  onClose: () => void
  /** Called after a successful mutation so the parent can refetch. */
  onMutated: () => void
}

/**
 * Right-side slide-out drawer for a single preorder.
 *
 * Deliberately rich: admins typically live in here for multi-minute
 * sessions while on the phone with a customer. Sections are chunked
 * so the common edits (status, assignee, notes, install window) are
 * all in the first visible screen, with contact info and audit
 * history tucked below.
 *
 * Save strategy is "dirty fields only" -- we send just the changed
 * subset to updatePreorder so we don't stomp unrelated fields that
 * another tab might have edited.
 */
export function PreorderDetailDrawer({
  open,
  row,
  assignees,
  onClose,
  onMutated,
}: Props) {
  // Local editable copy so the user can revert without a round-trip.
  const [draft, setDraft] = useState<PreorderRow | null>(row)
  const [history, setHistory] = useState<PreorderStatusHistoryRow[]>([])
  const [isPending, startTransition] = useTransition()
  const [isDeleting, startDelete] = useTransition()
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [tagDraft, setTagDraft] = useState("")
  const [matchOpen, setMatchOpen] = useState(false)
  const [isResyncing, startResync] = useTransition()
  const [resyncMsg, setResyncMsg] = useState<string | null>(null)

  // Reset the local draft whenever the drawer is re-opened on a new row.
  useEffect(() => {
    setDraft(row)
    setErrorMsg(null)
    setConfirmDelete(false)
    setTagDraft("")
    setResyncMsg(null)
    setMatchOpen(false)
  }, [row])

  // Lazy-load the status history the first time the drawer opens for a
  // given preorder. Keeps the table render cost low (no history join
  // for rows the admin hasn't opened).
  useEffect(() => {
    let cancelled = false
    if (open && row) {
      listPreorderStatusHistory({ preorderId: row.id }).then((res) => {
        if (cancelled) return
        if (res.success) setHistory(res.data)
        else setHistory([])
      })
    } else {
      setHistory([])
    }
    return () => {
      cancelled = true
    }
  }, [open, row])

  // Lock page scroll while the drawer is open.
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  if (!open || !draft || !row) return null

  const dirty = diffFields(row, draft)

  function handleSave() {
    if (!draft || !row || Object.keys(dirty).length === 0) return
    startTransition(async () => {
      setErrorMsg(null)
      const res = await updatePreorder({
        preorderId: row.id,
        fields: dirty,
      })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMutated()
    })
  }

  function handleDelete() {
    if (!row) return
    startDelete(async () => {
      setErrorMsg(null)
      const res = await deletePreorder({ preorderId: row.id })
      if (!res.success) {
        setErrorMsg(res.error)
        setConfirmDelete(false)
        return
      }
      onMutated()
      onClose()
    })
  }

  function addTag() {
    const t = tagDraft.trim()
    if (!t || !draft) return
    if (draft.tags.includes(t)) {
      setTagDraft("")
      return
    }
    setDraft({ ...draft, tags: [...draft.tags, t] })
    setTagDraft("")
  }

  function removeTag(t: string) {
    if (!draft) return
    setDraft({ ...draft, tags: draft.tags.filter((x) => x !== t) })
  }

  function handleResyncHcp() {
    if (!row) return
    startResync(async () => {
      setResyncMsg(null)
      const res = await resyncPreorderHcpMirrorAction({ preorderId: row.id })
      if (!res.success) {
        setResyncMsg(res.error)
        return
      }
      setResyncMsg(
        `Pulled ${res.data.jobCount} job${res.data.jobCount === 1 ? "" : "s"} from HCP.`,
      )
      onMutated()
    })
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-background/70 backdrop-blur-sm z-40"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer */}
      <aside
        role="dialog"
        aria-label="Preorder details"
        className="fixed right-0 top-0 bottom-0 w-full max-w-xl bg-card border-l border-border/60 z-50 overflow-y-auto"
      >
        <div className="sticky top-0 bg-card/95 backdrop-blur-md border-b border-border/60 px-5 py-3.5 flex items-center justify-between">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-foreground truncate">
              {draft.full_name || draft.email}
            </h2>
            <p className="text-[11px] text-muted-foreground truncate">
              Preorder #{draft.id.slice(0, 8)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            aria-label="Close drawer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {errorMsg && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMsg}
            </div>
          )}

          {/* Core: status, assignee, amount */}
          <Section title="Pipeline">
            <Field label="Status">
              <select
                value={draft.status}
                onChange={(e) => setDraft({ ...draft, status: e.target.value })}
                className="w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
              >
                {PREORDER_STATUS_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {PREORDER_STATUS_LABEL[s] ?? s}
                  </option>
                ))}
                {/* Preserve legacy "pending" if that's what this row has. */}
                {draft.status === "pending" && (
                  <option value="pending">Pending (legacy)</option>
                )}
              </select>
              <div className="mt-1">
                <StatusBadge status={draft.status} />
              </div>
            </Field>
            <Field label="Assignee">
              <select
                value={draft.assigned_to ?? ""}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    assigned_to: e.target.value || null,
                  })
                }
                className="w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
              >
                <option value="">Unassigned</option>
                {assignees.map((a) => (
                  <option key={a.id} value={a.id}>
                    {(a.full_name ?? a.email ?? "").trim()}
                    {a.tier === "admin" ? " (admin)" : ""}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Install window start">
                <input
                  type="datetime-local"
                  value={dateInputValue(draft.install_target_start)}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      install_target_start: e.target.value
                        ? new Date(e.target.value).toISOString()
                        : null,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
                />
              </Field>
              <Field label="Install window end">
                <input
                  type="datetime-local"
                  value={dateInputValue(draft.install_target_end)}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      install_target_end: e.target.value
                        ? new Date(e.target.value).toISOString()
                        : null,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
                />
              </Field>
            </div>
          </Section>

          {/* Tags */}
          <Section title="Tags" icon={<TagIcon size={12} />}>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {draft.tags.length === 0 && (
                <span className="text-[11px] text-muted-foreground italic">
                  No tags
                </span>
              )}
              {draft.tags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-secondary text-foreground"
                >
                  {t}
                  <button
                    type="button"
                    onClick={() => removeTag(t)}
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={`Remove tag ${t}`}
                  >
                    <X size={10} />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    addTag()
                  }
                }}
                placeholder="Add tag…"
                className="flex-1 px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground placeholder:text-muted-foreground focus:border-primary outline-none"
              />
              <button
                type="button"
                onClick={addTag}
                disabled={!tagDraft.trim()}
                className="px-2.5 py-1.5 rounded-md border border-border/60 text-[11px] font-semibold text-foreground hover:bg-secondary disabled:opacity-50 transition-colors"
              >
                Add
              </button>
            </div>
          </Section>

          {/* Internal notes */}
          <Section title="Internal notes">
            <textarea
              value={draft.internal_notes ?? ""}
              onChange={(e) =>
                setDraft({ ...draft, internal_notes: e.target.value })
              }
              rows={4}
              placeholder="Office-only notes. Never shown to the customer."
              className="w-full px-2.5 py-2 rounded-md border border-border/60 bg-background text-xs text-foreground placeholder:text-muted-foreground focus:border-primary outline-none resize-y"
            />
          </Section>

          {/* Contact + address */}
          <Section title="Contact" icon={<UserIcon size={12} />}>
            <div className="grid grid-cols-2 gap-3">
              <Field label="First name">
                <input
                  type="text"
                  value={draft.first_name ?? ""}
                  onChange={(e) =>
                    setDraft({ ...draft, first_name: e.target.value })
                  }
                  className="w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
                />
              </Field>
              <Field label="Last name">
                <input
                  type="text"
                  value={draft.last_name ?? ""}
                  onChange={(e) =>
                    setDraft({ ...draft, last_name: e.target.value })
                  }
                  className="w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
                />
              </Field>
            </div>
            <Field label="Email" icon={<Mail size={11} />}>
              <input
                type="email"
                value={draft.email}
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                className="w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
              />
            </Field>
            <Field label="Phone" icon={<Phone size={11} />}>
              <input
                type="tel"
                value={draft.phone ?? ""}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                className="w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
              />
            </Field>
          </Section>

          <Section title="Service address" icon={<MapPin size={12} />}>
            <Field label="Street">
              <input
                type="text"
                value={draft.address ?? ""}
                onChange={(e) =>
                  setDraft({ ...draft, address: e.target.value })
                }
                className="w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
              />
            </Field>
            <div className="grid grid-cols-[1fr_80px_100px] gap-2">
              <Field label="City">
                <input
                  type="text"
                  value={draft.city ?? ""}
                  onChange={(e) =>
                    setDraft({ ...draft, city: e.target.value })
                  }
                  className="w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
                />
              </Field>
              <Field label="State">
                <input
                  type="text"
                  maxLength={2}
                  value={draft.state ?? ""}
                  onChange={(e) =>
                    setDraft({ ...draft, state: e.target.value.toUpperCase() })
                  }
                  className="w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground uppercase focus:border-primary outline-none"
                />
              </Field>
              <Field label="ZIP">
                <input
                  type="text"
                  value={draft.zip ?? ""}
                  onChange={(e) => setDraft({ ...draft, zip: e.target.value })}
                  className="w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
                />
              </Field>
            </div>
          </Section>

          {/* HCP match state — primary action surface for closing the loop
              between a paid preorder and an assignable tech job. */}
          <Section title="Housecall Pro" icon={<Wrench size={12} />}>
            {draft.hcp_customer_id ? (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2">
                <div className="flex items-start gap-2">
                  <CheckCircle2
                    size={14}
                    className="text-primary mt-0.5 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-foreground">
                      Matched to HCP customer
                    </div>
                    <div className="text-[10px] font-mono text-muted-foreground truncate">
                      {draft.hcp_customer_id}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleResyncHcp}
                    disabled={isResyncing}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border/60 text-[10px] font-semibold text-foreground hover:bg-secondary disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw
                      size={10}
                      className={isResyncing ? "animate-spin" : undefined}
                    />
                    {isResyncing ? "Resyncing…" : "Resync from HCP"}
                  </button>
                </div>
                {resyncMsg && (
                  <p className="text-[10px] text-muted-foreground pt-0.5">
                    {resyncMsg}
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    size={14}
                    className="text-destructive mt-0.5 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-foreground">
                      Not matched to HCP
                    </div>
                    <p className="text-[10px] text-muted-foreground leading-relaxed">
                      This preorder has no HCP customer, so it won&apos;t
                      appear on the Tech Console and techs can&apos;t be
                      assigned. Match it to create or link the HCP record
                      and a kickoff job.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setMatchOpen(true)}
                    disabled={draft.status !== "paid" && draft.status !== "invoiced" && draft.status !== "fulfilled"}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-primary text-primary-foreground text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
                    title={
                      draft.status === "paid" ||
                      draft.status === "invoiced" ||
                      draft.status === "fulfilled"
                        ? "Push this preorder into Housecall Pro"
                        : "Only paid preorders can be matched to HCP"
                    }
                  >
                    <Wrench size={11} />
                    Match to HCP
                  </button>
                </div>
              </div>
            )}
          </Section>

          {/* Payment snapshot (read-only) */}
          <Section title="Payment" icon={<CreditCard size={12} />}>
            <ReadonlyRow
              label="Amount"
              value={`$${(draft.amount_cents / 100).toFixed(2)}`}
            />
            <ReadonlyRow
              label="Paid at"
              value={formatDateTime(draft.paid_at) ?? "Not yet"}
            />
            <ReadonlyRow
              label="Stripe session"
              value={draft.stripe_session_id ?? "—"}
              mono
            />
            <ReadonlyRow
              label="Stripe PI"
              value={draft.stripe_payment_intent_id ?? "—"}
              mono
            />
            <ReadonlyRow
              label="HCP customer"
              value={draft.hcp_customer_id ?? "—"}
              mono
            />
            <ReadonlyRow
              label="HCP invoice"
              value={draft.hcp_invoice_id ?? "—"}
              mono
            />
            <ReadonlyRow label="Source" value={labelSource(draft.source)} />
            <ReadonlyRow
              label="Created"
              value={formatDateTime(draft.created_at) ?? "—"}
            />
          </Section>

          {/* Status history */}
          <Section title="Status history" icon={<History size={12} />}>
            {history.length === 0 ? (
              <p className="text-[11px] text-muted-foreground italic">
                No transitions recorded yet.
              </p>
            ) : (
              <ol className="space-y-1.5">
                {history.map((h) => (
                  <li
                    key={h.id}
                    className="flex items-start gap-2 text-[11px]"
                  >
                    <Calendar
                      size={11}
                      className="mt-0.5 text-muted-foreground shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-foreground">
                        {h.from_status ? (
                          <>
                            <span className="text-muted-foreground">
                              {PREORDER_STATUS_LABEL[h.from_status] ??
                                h.from_status}
                            </span>{" "}
                            →{" "}
                          </>
                        ) : (
                          <span className="text-muted-foreground">
                            Created as{" "}
                          </span>
                        )}
                        <span className="font-semibold">
                          {PREORDER_STATUS_LABEL[h.to_status] ?? h.to_status}
                        </span>
                      </div>
                      <div className="text-muted-foreground">
                        {formatDateTime(h.created_at)}
                        {h.actor_name || h.actor_email ? (
                          <>
                            {" · "}
                            {h.actor_name ?? h.actor_email}
                          </>
                        ) : (
                          <span className="italic"> · system</span>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Section>

          {/* Links out */}
          {draft.user_id && (
            <a
              href={`/admin/users?focus=${draft.user_id}`}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-primary hover:underline"
            >
              <ExternalLink size={11} />
              Open linked user
            </a>
          )}

          {/* Danger zone */}
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-destructive">
              Danger zone
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Prefer setting status to cancelled or refunded so the audit trail
              stays intact. Only delete test rows.
            </p>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-destructive/40 text-[11px] font-semibold text-destructive hover:bg-destructive/10 transition-colors"
              >
                <Trash2 size={11} />
                Delete preorder
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isDeleting}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-destructive text-destructive-foreground text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
                >
                  <Trash2 size={11} />
                  {isDeleting ? "Deleting…" : "Confirm delete"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1.5 rounded-md border border-border/60 text-[11px] font-semibold text-muted-foreground hover:bg-secondary transition-colors"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Sticky save bar */}
        <div className="sticky bottom-0 bg-card/95 backdrop-blur-md border-t border-border/60 px-5 py-3 flex items-center justify-between">
          <span className="text-[11px] text-muted-foreground">
            {Object.keys(dirty).length === 0
              ? "No pending changes"
              : `${Object.keys(dirty).length} pending change${Object.keys(dirty).length === 1 ? "" : "s"}`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-md border border-border/60 text-[11px] font-semibold text-foreground hover:bg-secondary transition-colors"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isPending || Object.keys(dirty).length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              <Save size={11} />
              {isPending ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
      </aside>

      {/* Match-to-HCP dialog (overlays the drawer). Mounted at the end
          of the fragment so its z-[70] sits above the drawer (z-50) and
          the drawer backdrop (z-40). */}
      <MatchPreorderHcpDialog
        open={matchOpen}
        preorder={row}
        onClose={() => setMatchOpen(false)}
        onMatched={() => {
          // Parent refetch pulls the new hcp_customer_id into the row,
          // which flips the HCP section into its matched state on the
          // next render.
          onMutated()
        }}
      />
    </>
  )
}

// ---------------------------------------------------------------------------
// Sub-components & helpers
// ---------------------------------------------------------------------------

function Section({
  title,
  icon,
  children,
}: {
  title: string
  icon?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
        {icon}
        {title}
      </h3>
      <div className="space-y-2">{children}</div>
    </section>
  )
}

function Field({
  label,
  icon,
  children,
}: {
  label: string
  icon?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
        {icon}
        {label}
      </span>
      {children}
    </label>
  )
}

function ReadonlyRow({
  label,
  value,
  mono,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-1 border-b border-border/30 last:border-b-0">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground shrink-0">
        {label}
      </span>
      <span
        className={`text-[11px] text-foreground text-right break-all ${
          mono ? "font-mono" : ""
        }`}
      >
        {value}
      </span>
    </div>
  )
}

function labelSource(s: string): string {
  if (s === "preorder_funnel") return "Preorder funnel"
  if (s === "in_app_upgrade") return "In-app upgrade"
  return s
}

function dateInputValue(iso: string | null): string {
  if (!iso) return ""
  // datetime-local expects "YYYY-MM-DDTHH:mm" with no timezone.
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatDateTime(iso: string | null): string | null {
  if (!iso) return null
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso))
}

/**
 * Compute the minimal patch between the original row and the draft.
 *
 * Returning only dirty fields keeps concurrent admin edits from
 * stomping each other -- if two admins each tweak one different field,
 * the second save only touches their own field.
 */
function diffFields(
  original: PreorderRow,
  draft: PreorderRow,
): Parameters<typeof updatePreorder>[0]["fields"] {
  const out: Parameters<typeof updatePreorder>[0]["fields"] = {}
  if (original.status !== draft.status) out.status = draft.status
  if (original.assigned_to !== draft.assigned_to) {
    out.assigned_to = draft.assigned_to
  }
  if ((original.internal_notes ?? "") !== (draft.internal_notes ?? "")) {
    out.internal_notes = draft.internal_notes
  }
  if (original.install_target_start !== draft.install_target_start) {
    out.install_target_start = draft.install_target_start
  }
  if (original.install_target_end !== draft.install_target_end) {
    out.install_target_end = draft.install_target_end
  }
  if (!arraysEqual(original.tags, draft.tags)) out.tags = draft.tags
  if ((original.phone ?? "") !== (draft.phone ?? "")) out.phone = draft.phone
  if ((original.address ?? "") !== (draft.address ?? "")) {
    out.address = draft.address
  }
  if ((original.city ?? "") !== (draft.city ?? "")) out.city = draft.city
  if ((original.state ?? "") !== (draft.state ?? "")) out.state = draft.state
  if ((original.zip ?? "") !== (draft.zip ?? "")) out.zip = draft.zip
  if ((original.first_name ?? "") !== (draft.first_name ?? "")) {
    out.first_name = draft.first_name
  }
  if ((original.last_name ?? "") !== (draft.last_name ?? "")) {
    out.last_name = draft.last_name
  }
  if (original.email !== draft.email) out.email = draft.email
  return out
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}
