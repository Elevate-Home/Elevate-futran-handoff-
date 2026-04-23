"use client"

import { useState, useEffect } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import { createUserAsAdmin } from "@/app/actions/admin"
import { X, Loader2, Check, Shuffle } from "lucide-react"
import {
  TIER_OPTIONS,
  formatTierOptionLabel,
  type UserTier,
} from "@/lib/tier-label"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: () => void
}

// Tier options come from `lib/tier-label.ts` (no `vip` — canonical schema).

/**
 * Auto-generates a 16-char password made of mixed-case + digits + symbol.
 * Not cryptographic-grade (Math.random), but this is only a first-time
 * credential the admin will hand over before the user sets their own.
 */
function generateTempPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ"
  const lower = "abcdefghijkmnpqrstuvwxyz"
  const digits = "23456789"
  const symbols = "!@#$%"
  const all = upper + lower + digits + symbols
  const pick = (set: string) => set[Math.floor(Math.random() * set.length)]
  let pw = pick(upper) + pick(lower) + pick(digits) + pick(symbols)
  for (let i = 0; i < 12; i++) pw += pick(all)
  // Shuffle so the required-chars aren't always in the same slots.
  return pw
    .split("")
    .sort(() => Math.random() - 0.5)
    .join("")
}

export function AdminCreateUserDialog({ open, onOpenChange, onCreated }: Props) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [fullName, setFullName] = useState("")
  const [phone, setPhone] = useState("")
  const [tier, setTier] = useState<UserTier>("paid")
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  )
  const [error, setError] = useState<string | null>(null)

  // Regenerate a password each time the dialog opens so the admin never
  // reuses a stale one sitting in local state.
  useEffect(() => {
    if (open) {
      setEmail("")
      setPassword(generateTempPassword())
      setFullName("")
      setPhone("")
      setTier("paid")
      setStatus("idle")
      setError(null)
    }
  }, [open])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setStatus("saving")
    setError(null)
    const res = await createUserAsAdmin({
      email: email.trim(),
      password,
      tier,
      fullName: fullName.trim() || undefined,
      phone: phone.trim() || undefined,
    })
    if (!res.success) {
      setStatus("error")
      setError(res.error)
      return
    }
    setStatus("saved")
    setTimeout(onCreated, 600)
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-6 pointer-events-none">
          <div className="relative pointer-events-auto w-full md:max-w-lg md:rounded-2xl rounded-t-2xl bg-card border border-border/60 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-start gap-3 px-6 py-4 border-b border-border/60">
              <div className="flex-1 min-w-0">
                <Dialog.Title className="text-base font-bold text-foreground">
                  Create user
                </Dialog.Title>
                <Dialog.Description className="text-[11px] text-muted-foreground mt-0.5">
                  Provisions a new auth account + profile row in one step.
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

            <form
              onSubmit={handleSubmit}
              className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-4"
            >
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                  Email *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:border-primary outline-none transition-colors"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                  Initial password *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="flex-1 px-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground font-mono focus:border-primary outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setPassword(generateTempPassword())}
                    className="shrink-0 px-3 py-2.5 rounded-xl border border-border text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                    title="Generate new password"
                  >
                    <Shuffle size={14} />
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground leading-relaxed">
                  Hand this to the user securely &mdash; they can change it in Settings.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Tier *
                  </label>
                  <select
                    value={tier}
                    onChange={(e) => setTier(e.target.value as UserTier)}
                    className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:border-primary outline-none transition-colors"
                  >
                    {TIER_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {formatTierOptionLabel(t)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Phone
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:border-primary outline-none transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                  Full name
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:border-primary outline-none transition-colors"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs leading-relaxed text-destructive"
                >
                  <div className="font-semibold mb-0.5">Could not create user</div>
                  <div className="text-destructive/90 break-words">{error}</div>
                </div>
              )}
            </form>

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
                onClick={handleSubmit}
                disabled={status === "saving"}
                className="flex-1 py-3 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-opacity disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {status === "saving" && (
                  <Loader2 size={13} className="animate-spin" />
                )}
                {status === "saved" && <Check size={13} />}
                {status === "saving"
                  ? "Creating..."
                  : status === "saved"
                    ? "Created"
                    : "Create user"}
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
