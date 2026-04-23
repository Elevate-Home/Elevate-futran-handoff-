"use client"

import { useState } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import {
  updateUser,
  deleteUserAsAdmin,
  type AdminUserRow,
} from "@/app/actions/admin"
import { downloadCsv } from "@/lib/admin/csv"
import { TIER_OPTIONS, formatTierOptionLabel } from "@/lib/tier-label"
import {
  X,
  Users,
  Crown,
  Coins,
  Download,
  Trash2,
  Loader2,
  AlertTriangle,
} from "lucide-react"

type Props = {
  /** User rows currently selected in the table. */
  selected: AdminUserRow[]
  /** Clear the selection after a successful bulk op. */
  onClear: () => void
  /** Re-fetch user list after writes complete. */
  onChanged: () => void
}

// Canonical tier options live in `lib/tier-label`.

/**
 * Sticky bottom action bar for the Users tab. Appears whenever >=1 row
 * is selected. Operations fan out with Promise.allSettled so a single
 * user-level failure doesn't prevent the rest from applying — the UI
 * surfaces a count of successes + failures at the end.
 */
export function AdminBulkActions({ selected, onClear, onChanged }: Props) {
  const [tierOpen, setTierOpen] = useState(false)
  const [creditsOpen, setCreditsOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<string | null>(null)

  async function applyTier(newTier: string) {
    setPending(true)
    setResult(null)
    const outcomes = await Promise.allSettled(
      selected.map((u) =>
        updateUser({ userId: u.id, fields: { tier: newTier } }),
      ),
    )
    const failed = outcomes.filter(
      (o) => o.status === "rejected" || (o.status === "fulfilled" && !o.value.success),
    ).length
    finish(failed, `Tier set to "${newTier}"`)
  }

  async function applyCreditDelta(delta: number) {
    setPending(true)
    setResult(null)
    // updateUser() overwrites credits, so we need the current value per user.
    const outcomes = await Promise.allSettled(
      selected.map((u) => {
        const next = (u.credits ?? 0) + delta
        return updateUser({ userId: u.id, fields: { credits: next } })
      }),
    )
    const failed = outcomes.filter(
      (o) => o.status === "rejected" || (o.status === "fulfilled" && !o.value.success),
    ).length
    finish(failed, `Credits adjusted by ${delta > 0 ? "+" : ""}${delta}`)
  }

  async function applyDelete() {
    setPending(true)
    setResult(null)
    const outcomes = await Promise.allSettled(
      selected.map((u) => deleteUserAsAdmin({ userId: u.id })),
    )
    const failed = outcomes.filter(
      (o) => o.status === "rejected" || (o.status === "fulfilled" && !o.value.success),
    ).length
    finish(failed, "Accounts deleted")
  }

  function finish(failed: number, label: string) {
    const total = selected.length
    const ok = total - failed
    setPending(false)
    setResult(
      failed === 0
        ? `${label} for ${ok} user${ok === 1 ? "" : "s"}.`
        : `${label} for ${ok} of ${total} users — ${failed} failed.`,
    )
    setTierOpen(false)
    setCreditsOpen(false)
    setDeleteOpen(false)
    onChanged()
    // Keep the selection after a failure so the admin can retry the
    // failed rows; clear it on full success.
    if (failed === 0) onClear()
    setTimeout(() => setResult(null), 4000)
  }

  function exportSelectedCsv() {
    downloadCsv(
      selected,
      [
        { label: "ID", value: (r) => r.id },
        { label: "Email", value: (r) => r.email ?? "" },
        { label: "Full name", value: (r) => r.full_name ?? "" },
        { label: "Tier", value: (r) => r.tier ?? "" },
        { label: "Phone", value: (r) => r.phone ?? "" },
        { label: "Credits", value: (r) => r.credits ?? 0 },
        { label: "Happy number", value: (r) => r.happy_number ?? "" },
        { label: "Created at", value: (r) => r.created_at ?? "" },
        { label: "Last sign-in", value: (r) => r.last_sign_in_at ?? "" },
      ],
      `elevate-users-${new Date().toISOString().slice(0, 10)}.csv`,
    )
  }

  if (selected.length === 0) return null

  return (
    <>
      <div
        role="toolbar"
        aria-label="Bulk actions"
        className="sticky bottom-4 z-10 mx-auto max-w-4xl rounded-2xl border border-border/60 bg-card/95 backdrop-blur-md shadow-2xl px-4 py-3 flex flex-wrap items-center gap-2"
      >
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
          <Users size={13} className="text-primary" />
          {selected.length} selected
        </div>

        <div className="h-5 w-px bg-border/60" aria-hidden="true" />

        <button
          type="button"
          onClick={() => setTierOpen(true)}
          disabled={pending}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border/60 text-[11px] font-medium text-foreground hover:bg-secondary transition-colors disabled:opacity-50"
        >
          <Crown size={12} />
          Change tier
        </button>
        <button
          type="button"
          onClick={() => setCreditsOpen(true)}
          disabled={pending}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border/60 text-[11px] font-medium text-foreground hover:bg-secondary transition-colors disabled:opacity-50"
        >
          <Coins size={12} />
          Adjust credits
        </button>
        <button
          type="button"
          onClick={exportSelectedCsv}
          disabled={pending}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border/60 text-[11px] font-medium text-foreground hover:bg-secondary transition-colors disabled:opacity-50"
        >
          <Download size={12} />
          Export CSV
        </button>
        <button
          type="button"
          onClick={() => setDeleteOpen(true)}
          disabled={pending}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-destructive/40 text-[11px] font-medium text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50"
        >
          <Trash2 size={12} />
          Delete
        </button>

        <div className="ml-auto flex items-center gap-2">
          {pending && <Loader2 size={13} className="animate-spin text-muted-foreground" />}
          {result && (
            <span className="text-[11px] text-muted-foreground truncate max-w-[240px]">
              {result}
            </span>
          )}
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            aria-label="Clear selection"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Change tier dialog */}
      <SimpleDialog
        open={tierOpen}
        onClose={() => setTierOpen(false)}
        title="Change tier for selected users"
        description={`This will set the tier for ${selected.length} user${selected.length === 1 ? "" : "s"}.`}
      >
        <div className="grid grid-cols-2 gap-2">
          {TIER_OPTIONS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => applyTier(t)}
              disabled={pending}
              className="py-2 rounded-lg border border-border/60 text-[11px] font-semibold uppercase tracking-wider text-foreground hover:bg-secondary transition-colors disabled:opacity-50"
            >
              {formatTierOptionLabel(t)}
            </button>
          ))}
        </div>
      </SimpleDialog>

      {/* Adjust credits dialog */}
      <AdjustCreditsDialog
        open={creditsOpen}
        onClose={() => setCreditsOpen(false)}
        onApply={applyCreditDelta}
        pending={pending}
        count={selected.length}
      />

      {/* Delete confirmation */}
      <SimpleDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete selected accounts?"
        description={`Permanently delete ${selected.length} user${selected.length === 1 ? "" : "s"}. Their auth record, profile, and all related rows will be wiped. This cannot be undone.`}
        destructive
      >
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 max-h-40 overflow-y-auto">
          <ul className="text-[11px] text-destructive/90 space-y-0.5">
            {selected.slice(0, 20).map((u) => (
              <li key={u.id} className="truncate">
                {u.email || u.id}
              </li>
            ))}
            {selected.length > 20 && (
              <li className="text-destructive/70 italic">
                …and {selected.length - 20} more
              </li>
            )}
          </ul>
        </div>
        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={() => setDeleteOpen(false)}
            className="flex-1 py-2 rounded-lg border border-border text-foreground text-xs font-medium hover:bg-secondary transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={applyDelete}
            disabled={pending}
            className="flex-1 py-2 rounded-lg bg-destructive text-destructive-foreground text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {pending ? "Deleting…" : "Delete permanently"}
          </button>
        </div>
      </SimpleDialog>
    </>
  )
}

function AdjustCreditsDialog({
  open,
  onClose,
  onApply,
  pending,
  count,
}: {
  open: boolean
  onClose: () => void
  onApply: (delta: number) => void
  pending: boolean
  count: number
}) {
  const [delta, setDelta] = useState("10")
  return (
    <SimpleDialog
      open={open}
      onClose={onClose}
      title="Adjust credits"
      description={`Add or subtract from each of the ${count} selected user${count === 1 ? "'s" : "s'"} current credits.`}
    >
      <div>
        <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
          Delta (positive to add, negative to subtract)
        </label>
        <input
          type="number"
          value={delta}
          onChange={(e) => setDelta(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground focus:border-primary outline-none transition-colors"
        />
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onClose}
          className="flex-1 py-2 rounded-lg border border-border text-foreground text-xs font-medium hover:bg-secondary transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => onApply(Number(delta) || 0)}
          disabled={pending || !delta}
          className="flex-1 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {pending ? "Applying…" : "Apply"}
        </button>
      </div>
    </SimpleDialog>
  )
}

function SimpleDialog({
  open,
  onClose,
  title,
  description,
  destructive,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  description: string
  destructive?: boolean
  children: React.ReactNode
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
          <div className="relative pointer-events-auto w-full max-w-md rounded-2xl bg-card border border-border/60 shadow-2xl p-5 flex flex-col gap-4">
            <div className="flex items-start gap-3">
              {destructive && (
                <div className="w-9 h-9 rounded-lg bg-destructive/15 flex items-center justify-center shrink-0">
                  <AlertTriangle size={16} className="text-destructive" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <Dialog.Title className="text-sm font-bold text-foreground">{title}</Dialog.Title>
                <Dialog.Description className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
                  {description}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  aria-label="Close"
                  className="shrink-0 rounded-lg w-7 h-7 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                >
                  <X size={13} />
                </button>
              </Dialog.Close>
            </div>
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
