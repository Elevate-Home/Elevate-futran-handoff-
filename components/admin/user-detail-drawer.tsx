"use client"

import { useState } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import { isPaidTier, normalizeTier, formatTierLabelShort } from "@/lib/tier-label"
import {
  updateUser,
  deleteUserAsAdmin,
  type AdminUserRow,
} from "@/app/actions/admin"
import {
  X,
  Mail,
  Phone,
  MapPin,
  Crown,
  Coins,
  Pencil,
  KeyRound,
  Send,
  BadgeCheck,
  Ban,
  Trash2,
  AlertTriangle,
  Tag,
  StickyNote,
  Clock,
} from "lucide-react"

type Props = {
  user: AdminUserRow | null
  open: boolean
  onClose: () => void
  /** Called when any write succeeds, so the parent can re-fetch. */
  onChanged: () => void
  /** Open the existing full edit dialog (profile + email + password reset). */
  onEdit: (user: AdminUserRow) => void
}

/**
 * Right-side slide-in drawer showing everything about a single user plus
 * quick admin actions. Uses Radix Dialog for focus trap + esc handling,
 * but positions the content on the right edge so it feels like a drawer
 * rather than a centered modal.
 *
 * Actions split into two buckets:
 *
 *   Safe ops (inline, one-click):
 *     - Mark VIP / Demote from VIP  (updateUser)
 *     - Toggle tier shortcuts       (updateUser)
 *
 *   Deep ops (defer to existing dialog):
 *     - Edit profile/email/password → opens AdminEditUserDialog via onEdit
 *
 *   Danger ops:
 *     - Delete account → inline confirm then deleteUserAsAdmin
 *
 * Phase 2 stubs (rendered but disabled): resend welcome email, disable
 * account (no disabled_at column yet), tags, internal notes, full
 * activity log. These are visible so the admin understands the roadmap
 * without us faking data.
 */
export function UserDetailDrawer({ user, open, onClose, onChanged, onEdit }: Props) {
  const [pending, setPending] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  if (!user) return null

  async function runUpdate(fields: Parameters<typeof updateUser>[0]["fields"]) {
    if (!user) return
    setPending(true)
    setActionError(null)
    const res = await updateUser({ userId: user.id, fields })
    setPending(false)
    if (!res.success) {
      setActionError(res.error)
      return
    }
    onChanged()
  }

  async function handleDelete() {
    if (!user) return
    setPending(true)
    setActionError(null)
    const res = await deleteUserAsAdmin({ userId: user.id })
    setPending(false)
    if (!res.success) {
      setActionError(res.error)
      setConfirmingDelete(false)
      return
    }
    onChanged()
    onClose()
  }

  // Canonical paid/free detection — used to drive the "Mark VIP" / "Remove VIP"
  // toggle. Previously this read `user.tier === "vip"` which never matched
  // real paid customers (whose DB value is `"paid"`), so the button always
  // said "Mark VIP" even for current VIPs and would write the legacy `"vip"`
  // value back on click. `isPaidTier` covers both `paid` and the legacy `vip`.
  const isVip = isPaidTier(user.tier as string | null | undefined)
  const initial = (user.full_name?.[0] ?? user.email?.[0] ?? "?").toUpperCase()

  return (
    <Dialog.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          className="fixed inset-y-0 right-0 z-50 w-full sm:w-[480px] bg-card border-l border-border/60 shadow-2xl flex flex-col outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-right data-[state=open]:duration-200"
          aria-describedby={undefined}
        >
          {/* Header */}
          <div className="px-5 py-4 border-b border-border/60 flex items-start gap-3">
            <div className="w-11 h-11 rounded-full bg-primary/15 flex items-center justify-center shrink-0">
              <span className="text-sm font-bold text-primary">{initial}</span>
            </div>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-sm font-bold text-foreground truncate">
                {user.full_name || "(no name)"}
              </Dialog.Title>
              <div className="text-[11px] text-muted-foreground truncate">
                {user.email || "—"}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <TierBadge tier={user.tier} />
                <span className="text-[10px] text-muted-foreground">
                  Member since {formatDate(user.created_at)}
                </span>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                aria-label="Close"
                className="shrink-0 rounded-lg w-8 h-8 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
              >
                <X size={15} />
              </button>
            </Dialog.Close>
          </div>

          {/* Scrollable body */}
          <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-5">
            {actionError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] leading-relaxed text-destructive"
              >
                {actionError}
              </div>
            )}

            {/* Contact */}
            <DrawerSection title="Contact">
              <DataRow icon={Mail} label="Email" value={user.email || "—"} />
              <DataRow icon={Phone} label="Phone" value={user.phone || "—"} />
              <DataRow icon={MapPin} label="Service address" value="Not on file" muted />
            </DrawerSection>

            {/* Membership */}
            <DrawerSection title="Membership">
              <DataRow icon={Crown} label="Tier" value={user.tier ?? "unknown"} />
              <DataRow icon={Coins} label="Credits" value={String(user.credits ?? 0)} />
              {user.happy_number !== null && (
                <DataRow
                  icon={BadgeCheck}
                  label="Happy number"
                  value={String(user.happy_number)}
                />
              )}
            </DrawerSection>

            {/* Quick actions (safe writes) */}
            <DrawerSection title="Quick actions">
              <div className="flex flex-wrap gap-2">
                <ActionButton
                  onClick={() =>
                    // Toggle between the two canonical DB values: `free` and
                    // `paid`. The UI label still reads "VIP" because that's
                    // the customer-facing term, but internally there is only
                    // free vs paid.
                    runUpdate({ tier: isVip ? "free" : "paid" })
                  }
                  icon={isVip ? Ban : BadgeCheck}
                  label={isVip ? "Remove VIP" : "Mark VIP"}
                  disabled={pending}
                />
                <ActionButton
                  onClick={() => runUpdate({ credits: (user.credits ?? 0) + 10 })}
                  icon={Coins}
                  label="+10 credits"
                  disabled={pending}
                />
                <ActionButton
                  onClick={() => runUpdate({ credits: Math.max(0, (user.credits ?? 0) - 10) })}
                  icon={Coins}
                  label="−10 credits"
                  disabled={pending}
                />
              </div>
            </DrawerSection>

            {/* Deep edits — defer to the existing full edit dialog. */}
            <DrawerSection title="Account">
              <div className="flex flex-col gap-2">
                <ActionButton
                  onClick={() => onEdit(user)}
                  icon={Pencil}
                  label="Edit profile, email & password"
                  disabled={pending}
                  full
                />
                <ActionButton
                  onClick={() => onEdit(user)}
                  icon={KeyRound}
                  label="Reset password"
                  disabled={pending}
                  full
                />
                <ActionButton
                  icon={Send}
                  label="Resend welcome email"
                  disabled
                  full
                  hint="Phase 2"
                />
                <ActionButton
                  icon={Ban}
                  label="Disable account"
                  disabled
                  full
                  hint="Phase 2"
                />
              </div>
            </DrawerSection>

            {/* Tags — Phase 2 */}
            <DrawerSection title="Tags" hint="Phase 2">
              <div className="rounded-lg border border-dashed border-border/60 bg-card/30 px-3 py-4 flex items-center gap-2">
                <Tag size={13} className="text-muted-foreground/70" />
                <span className="text-[11px] text-muted-foreground">
                  Tagging lands with Content Manager in Phase 2.
                </span>
              </div>
            </DrawerSection>

            {/* Notes — Phase 2 */}
            <DrawerSection title="Internal notes" hint="Phase 2">
              <div className="rounded-lg border border-dashed border-border/60 bg-card/30 px-3 py-4 flex items-center gap-2">
                <StickyNote size={13} className="text-muted-foreground/70" />
                <span className="text-[11px] text-muted-foreground">
                  Per-user admin notes land in Phase 2.
                </span>
              </div>
            </DrawerSection>

            {/* Activity */}
            <DrawerSection title="Activity">
              <DataRow
                icon={Clock}
                label="Last sign-in"
                value={formatRelative(user.last_sign_in_at) || "Never"}
              />
              <DataRow
                icon={Clock}
                label="Created"
                value={formatDate(user.created_at)}
              />
              {user.updated_at && (
                <DataRow
                  icon={Clock}
                  label="Last updated"
                  value={formatRelative(user.updated_at)}
                />
              )}
            </DrawerSection>

            {/* Danger zone */}
            <DrawerSection title="Danger zone">
              {confirmingDelete ? (
                <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 flex flex-col gap-3">
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      size={14}
                      className="text-destructive shrink-0 mt-0.5"
                    />
                    <p className="text-[11px] text-destructive leading-relaxed">
                      Permanently delete <strong>{user.email}</strong>? Auth record,
                      profile, and all related rows will be wiped. This cannot be undone.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(false)}
                      className="flex-1 py-2 rounded-lg border border-border text-foreground text-[11px] font-medium hover:bg-secondary transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={pending}
                      className="flex-1 py-2 rounded-lg bg-destructive text-destructive-foreground text-[11px] font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                      {pending ? "Deleting…" : "Delete permanently"}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-destructive/40 text-destructive text-[11px] font-semibold hover:bg-destructive/10 transition-colors"
                >
                  <Trash2 size={12} />
                  Delete this account
                </button>
              )}
            </DrawerSection>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

// ---------------------------------------------------------------------------
// Subcomponents
// ---------------------------------------------------------------------------

function DrawerSection({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {title}
        </h3>
        {hint && (
          <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground/70 bg-secondary/60 px-1.5 py-0.5 rounded">
            {hint}
          </span>
        )}
      </div>
      {children}
    </section>
  )
}

function DataRow({
  icon: Icon,
  label,
  value,
  muted,
}: {
  icon: typeof Mail
  label: string
  value: string
  muted?: boolean
}) {
  return (
    <div className="flex items-center gap-3 py-1.5">
      <Icon size={13} className="text-muted-foreground shrink-0" />
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground w-28 shrink-0">
        {label}
      </span>
      <span
        className={`text-xs min-w-0 truncate ${
          muted ? "text-muted-foreground" : "text-foreground"
        }`}
      >
        {value}
      </span>
    </div>
  )
}

function ActionButton({
  onClick,
  icon: Icon,
  label,
  disabled,
  full,
  hint,
}: {
  onClick?: () => void
  icon: typeof Pencil
  label: string
  disabled?: boolean
  full?: boolean
  hint?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={hint}
      className={`inline-flex items-center ${
        full ? "justify-start" : "justify-center"
      } gap-2 ${
        full ? "w-full" : ""
      } px-3 py-2 rounded-lg border border-border/60 text-[11px] font-medium text-foreground hover:bg-secondary transition-colors disabled:opacity-50 disabled:cursor-not-allowed`}
    >
      <Icon size={12} />
      <span className="truncate">{label}</span>
      {hint && (
        <span className="ml-auto text-[9px] font-semibold uppercase tracking-wider text-muted-foreground/70 bg-secondary/60 px-1.5 py-0.5 rounded">
          {hint}
        </span>
      )}
    </button>
  )
}

function TierBadge({ tier }: { tier: string | null }) {
  // Normalize so the legacy `vip` DB value collapses into the same
  // visual treatment as `paid`. Matches the shared badges in
  // `admin-user-table` and `dashboard-overview`.
  const canonical = normalizeTier(tier)
  const label = formatTierLabelShort(canonical)
  let cls = "inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider "
  if (canonical === "admin") cls += "bg-primary/15 text-primary"
  else if (canonical === "employee") cls += "bg-primary/10 text-primary"
  else if (canonical === "paid")
    cls += "bg-[var(--elevate-green)]/15 text-[var(--elevate-green)]"
  else cls += "bg-secondary text-muted-foreground"
  return <span className={cls}>{label}</span>
}

function formatDate(iso: string | null): string {
  if (!iso) return "—"
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

function formatRelative(iso: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  const diffMs = Date.now() - d.getTime()
  const min = Math.floor(diffMs / 60000)
  if (min < 1) return "just now"
  if (min < 60) return `${min}m ago`
  if (min < 60 * 24) return `${Math.floor(min / 60)}h ago`
  return `${Math.floor(min / (60 * 24))}d ago`
}
