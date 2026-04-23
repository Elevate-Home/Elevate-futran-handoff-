"use client"

import { useState } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import {
  updateUser,
  updateUserEmail,
  resetUserPassword,
  deleteUserAsAdmin,
  type AdminUserRow,
} from "@/app/actions/admin"
import {
  X,
  Loader2,
  Check,
  Trash2,
  KeyRound,
  AlertTriangle,
} from "lucide-react"
import {
  TIER_OPTIONS,
  formatTierOptionLabel,
  normalizeTier,
} from "@/lib/tier-label"

type Props = {
  user: AdminUserRow
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}

// Tier options live in `lib/tier-label` so every admin surface agrees on
// the canonical set (no `vip` — legacy values are normalized on read).

export function AdminEditUserDialog({ user, open, onOpenChange, onSaved }: Props) {
  // Seed form fields from the row every time the dialog opens so switching
  // between different users doesn't leak state.
  const [fullName, setFullName] = useState(user.full_name ?? "")
  const [phone, setPhone] = useState(user.phone ?? "")
  const [email, setEmail] = useState(user.email ?? "")
  // Normalize the incoming value so a row still carrying the legacy
  // `vip` tier maps to `paid` in the dropdown (otherwise the <select>
  // would render blank because `vip` isn't an option anymore). On save
  // we write back the normalized canonical value.
  const [tier, setTier] = useState(normalizeTier(user.tier))
  const [credits, setCredits] = useState<number>(user.credits ?? 0)
  const [newPassword, setNewPassword] = useState("")

  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  )
  const [error, setError] = useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setStatus("saving")
    setError(null)

    // Update profile fields (full_name, phone, tier, credits) in one call.
    const profileRes = await updateUser({
      userId: user.id,
      fields: {
        full_name: fullName.trim() || null,
        phone: phone.trim() || null,
        tier,
        credits: Number.isFinite(credits) ? credits : 0,
      },
    })
    if (!profileRes.success) {
      setStatus("error")
      setError(profileRes.error)
      return
    }

    // Email change is a separate privileged action because it touches
    // auth.users. Only fire it if the value actually differs.
    const trimmedEmail = email.trim().toLowerCase()
    if (trimmedEmail && trimmedEmail !== (user.email ?? "").toLowerCase()) {
      const emailRes = await updateUserEmail({
        userId: user.id,
        newEmail: trimmedEmail,
      })
      if (!emailRes.success) {
        setStatus("error")
        setError(emailRes.error)
        return
      }
    }

    // Password reset is optional on save. If blank, skip it.
    if (newPassword) {
      const pwRes = await resetUserPassword({
        userId: user.id,
        newPassword,
      })
      if (!pwRes.success) {
        setStatus("error")
        setError(pwRes.error)
        return
      }
    }

    setStatus("saved")
    setTimeout(onSaved, 600)
  }

  async function handleDelete() {
    setStatus("saving")
    setError(null)
    const res = await deleteUserAsAdmin({ userId: user.id })
    if (!res.success) {
      setStatus("error")
      setError(res.error)
      setConfirmingDelete(false)
      return
    }
    onSaved()
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-6 pointer-events-none">
          <div className="relative pointer-events-auto w-full md:max-w-lg md:rounded-2xl rounded-t-2xl bg-card border border-border/60 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="flex items-start gap-3 px-6 py-4 border-b border-border/60">
              <div className="flex-1 min-w-0">
                <Dialog.Title className="text-base font-bold text-foreground">
                  Edit user
                </Dialog.Title>
                <Dialog.Description className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  {user.email}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  aria-label="Close"
                  className="shrink-0 rounded-lg w-8 h-8 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                >
                  <X size={16} />
                </button>
              </Dialog.Close>
            </div>

            {/* Form */}
            <form
              onSubmit={handleSave}
              className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-4"
            >
              <Field label="Full name">
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:border-primary outline-none transition-colors"
                />
              </Field>

              <Field label="Email">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:border-primary outline-none transition-colors"
                />
              </Field>

              <Field label="Phone">
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:border-primary outline-none transition-colors"
                />
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Tier">
                  <select
                    value={tier}
                    onChange={(e) =>
                      setTier(
                        normalizeTier(e.target.value),
                      )
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:border-primary outline-none transition-colors"
                  >
                    {TIER_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {formatTierOptionLabel(t)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Credits">
                  <input
                    type="number"
                    value={credits}
                    onChange={(e) => setCredits(Number(e.target.value))}
                    className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:border-primary outline-none transition-colors"
                  />
                </Field>
              </div>

              <Field
                label="Reset password"
                hint="Leave blank to keep the existing password. 8+ characters."
              >
                <div className="relative">
                  <KeyRound
                    size={13}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    type="text"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (optional)"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
                  />
                </div>
              </Field>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs leading-relaxed text-destructive"
                >
                  <div className="font-semibold mb-0.5">Save failed</div>
                  <div className="text-destructive/90 break-words">
                    {error}
                  </div>
                </div>
              )}

              {/* Danger zone */}
              <div className="mt-2 pt-4 border-t border-border/60">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                  Danger zone
                </div>
                {confirmingDelete ? (
                  <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 flex flex-col gap-3">
                    <div className="flex items-start gap-2">
                      <AlertTriangle
                        size={14}
                        className="text-destructive shrink-0 mt-0.5"
                      />
                      <p className="text-xs text-destructive leading-relaxed">
                        Permanently delete this account? Their auth user, profile,
                        and all related rows (comfort, system, loyalty, appointments,
                        chat history) will be wiped. This cannot be undone.
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(false)}
                        className="flex-1 py-2 rounded-lg border border-border text-foreground text-xs font-medium hover:bg-secondary transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleDelete}
                        disabled={status === "saving"}
                        className="flex-1 py-2 rounded-lg bg-destructive text-destructive-foreground text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
                      >
                        {status === "saving" ? "Deleting..." : "Delete permanently"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(true)}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-destructive/40 text-destructive text-xs font-semibold hover:bg-destructive/10 transition-colors"
                  >
                    <Trash2 size={13} />
                    Delete this account
                  </button>
                )}
              </div>
            </form>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-border/60 flex gap-2">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="flex-1 py-3 rounded-xl border border-border text-foreground font-semibold text-sm hover:bg-secondary transition-colors"
                >
                  Cancel
                </button>
              </Dialog.Close>
              <button
                type="button"
                onClick={handleSave}
                disabled={status === "saving"}
                className="flex-1 py-3 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-opacity disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {status === "saving" && (
                  <Loader2 size={13} className="animate-spin" />
                )}
                {status === "saved" && <Check size={13} />}
                {status === "saving"
                  ? "Saving..."
                  : status === "saved"
                    ? "Saved"
                    : "Save changes"}
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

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
    <div>
      <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
        {label}
      </label>
      {children}
      {hint && (
        <p className="mt-1 text-[11px] text-muted-foreground leading-relaxed">
          {hint}
        </p>
      )}
    </div>
  )
}
