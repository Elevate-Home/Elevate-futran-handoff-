"use client"

import { useState, useEffect } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import {
  X,
  User,
  Mail,
  Phone,
  MapPin,
  ArrowRight,
  Check,
  Shield,
  Loader2,
} from "lucide-react"
import { useUserProfile } from "@/lib/user-profile-context"
import { isPaidTier } from "@/lib/tier-label"
import { createPreorder } from "@/app/actions/preorders"
import { US_STATES } from "@/lib/us-states"
import { PreorderCheckout } from "@/components/preorder-checkout"
import { createClient } from "@/lib/supabase/client"

interface VipReservationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /**
   * Optional email to pre-populate. When not provided, we fall back to the
   * currently authenticated user's email from UserProfileContext.
   */
  prefillEmail?: string
}

/**
 * In-app upgrade flow. The signed-in free-tier user fills the form,
 * createPreorder returns a Stripe Embedded Checkout client_secret,
 * we swap the form for <PreorderCheckout>, and the Stripe webhook
 * flips users.tier to 'paid' + resets paid_welcome_views to 0 once
 * payment lands. No password rotation, no logout -- their existing
 * credentials and session are preserved, which was the whole point
 * of the upgrade.
 *
 * Layout notes:
 *   - Fixed header, scrollable body. Height capped at 100dvh - 5rem
 *     so the sticky footer clears the collapsed chat bar.
 */
export function VipReservationDialog({
  open,
  onOpenChange,
  prefillEmail,
}: VipReservationDialogProps) {
  const { userEmail, userName } = useUserProfile()

  // view = 'form' (lead capture) | 'checkout' (Stripe embedded) |
  //        'finalizing' (webhook race) | 'success' (tier confirmed)
  const [view, setView] = useState<"form" | "checkout" | "finalizing" | "success">(
    "form",
  )
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [clientSecret, setClientSecret] = useState<string | null>(null)

  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    zip: "",
  })

  // Reset the dialog every time it opens. This handles the "user
  // opened, closed without submitting, reopened" case cleanly and also
  // picks up the latest email/name from the profile (which may have
  // changed in another tab mid-session).
  useEffect(() => {
    if (!open) return
    setView("form")
    setErrorMessage("")
    setClientSecret(null)
    const [guessedFirst, ...rest] = (userName || "").trim().split(/\s+/)
    setFormData({
      firstName: guessedFirst || "",
      lastName: rest.join(" "),
      email: prefillEmail || userEmail || "",
      phone: "",
      address: "",
      city: "",
      state: "",
      zip: "",
    })
  }, [open, userEmail, userName, prefillEmail])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setIsSubmitting(true)
    setErrorMessage("")

    try {
      const result = await createPreorder({
        firstName: formData.firstName,
        lastName: formData.lastName,
        email: formData.email,
        phone: formData.phone,
        address: formData.address,
        city: formData.city,
        state: formData.state,
        zip: formData.zip,
        source: "in_app_upgrade",
      })
      if (!result.ok || !result.clientSecret) {
        setErrorMessage(
          result.error ||
            "We couldn't open the payment window. Please try again or contact support@elevateks.com.",
        )
        setIsSubmitting(false)
        return
      }
      setClientSecret(result.clientSecret)
      setView("checkout")
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown error"
      setErrorMessage(`Reservation failed: ${message}`)
    } finally {
      setIsSubmitting(false)
    }
  }

  /**
   * Stripe's onComplete fires once the embedded UI has shown its final
   * success state. Payment capture may have landed a beat before the
   * webhook finishes writing 'paid' + tier='paid' to Supabase, so we
   * poll the user's own row for a tier flip before declaring success.
   * When it flips, hard-reload so the dashboard, welcome banner, and
   * user-profile context all rebuild from the fresh DB state.
   */
  async function handleCheckoutComplete() {
    setView("finalizing")
    const supabase = createClient()
    const start = Date.now()
    // ~20s grace -- webhook normally lands within 2-3 seconds.
    while (Date.now() - start < 20_000) {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (!user) break
        const { data } = await supabase
          .from("users")
          .select("tier")
          .eq("id", user.id)
          .maybeSingle()
            // `isPaidTier` folds the legacy 'vip' value and future-proofs
            // against staff tiers so a support account can complete the
            // reservation flow without a spurious "upgrade required" branch.
            if (isPaidTier(data?.tier as string | null | undefined)) {
          setView("success")
          // Short pause so the user sees the success state before reload.
          setTimeout(() => {
            window.location.href = "/"
          }, 900)
          return
        }
      } catch (err) {
        console.error("[v0] VipReservationDialog tier poll error:", err)
      }
      await new Promise((r) => setTimeout(r, 1500))
    }
    // Fallback: reload anyway. The user has paid; any UI drift will
    // reconcile on the next page load once the webhook catches up.
    window.location.href = "/"
  }

  const allFilled = Object.values(formData).every((v) => v.trim())
  const FORM_ID = "vip-reservation-form"

  // Title + description react to the current view.
  const headerTitle =
    view === "checkout"
      ? "Pay $49 to unlock VIP"
      : view === "finalizing"
      ? "Finalizing your upgrade"
      : view === "success"
      ? "Welcome to VIP"
      : "Reserve your VIP Spot"
  const headerDescription =
    view === "checkout"
      ? "Secure payment, processed by Stripe. You keep your current login."
      : view === "finalizing"
      ? "Applying your new access. Hang tight for a moment."
      : view === "success"
      ? "Your account has been upgraded."
      : "Confirm your info -- payment happens on the next step."

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[80] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[80] w-[calc(100%-1.5rem)] max-w-md flex flex-col rounded-2xl border border-border bg-card shadow-2xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
          style={{ maxHeight: "calc(100dvh - 5rem)" }}
        >
          {/* ---- Fixed header ---- */}
          <div className="flex items-start justify-between gap-4 p-6 pb-4 border-b border-border/60">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                <Shield size={18} className="text-primary" />
              </div>
              <div>
                <Dialog.Title className="text-lg font-bold text-foreground leading-tight">
                  {headerTitle}
                </Dialog.Title>
                <Dialog.Description className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  {headerDescription}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close
              className="p-2 rounded-lg hover:bg-secondary transition-colors shrink-0"
              aria-label="Close"
              // Block close while we're mid-poll so the user doesn't
              // accidentally escape before the tier flip completes.
              disabled={view === "finalizing"}
            >
              <X size={18} className="text-muted-foreground" />
            </Dialog.Close>
          </div>

          {view === "form" && (
            <div className="flex-1 overflow-y-auto px-6 py-5">
              <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-3.5">
                {errorMessage && (
                  <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-xs text-destructive">
                    {errorMessage}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <FormField label="First Name" icon={<User size={15} />}>
                    <input
                      type="text"
                      required
                      autoComplete="given-name"
                      value={formData.firstName}
                      onChange={(e) =>
                        setFormData({ ...formData, firstName: e.target.value })
                      }
                      placeholder="Jane"
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                    />
                  </FormField>
                  <FormField label="Last Name" icon={<User size={15} />}>
                    <input
                      type="text"
                      required
                      autoComplete="family-name"
                      value={formData.lastName}
                      onChange={(e) =>
                        setFormData({ ...formData, lastName: e.target.value })
                      }
                      placeholder="Doe"
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                    />
                  </FormField>
                </div>

                <FormField label="Email" icon={<Mail size={15} />}>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) =>
                      setFormData({ ...formData, email: e.target.value })
                    }
                    placeholder="you@example.com"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                  />
                </FormField>

                <FormField label="Phone Number" icon={<Phone size={15} />}>
                  <input
                    type="tel"
                    required
                    value={formData.phone}
                    onChange={(e) =>
                      setFormData({ ...formData, phone: e.target.value })
                    }
                    placeholder="(316) 555-0123"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                  />
                </FormField>

                <FormField label="Street Address" icon={<MapPin size={15} />}>
                  <input
                    type="text"
                    required
                    autoComplete="address-line1"
                    value={formData.address}
                    onChange={(e) =>
                      setFormData({ ...formData, address: e.target.value })
                    }
                    placeholder="123 Main St"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                  />
                </FormField>

                <div>
                  <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1 block">
                    City
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="address-level2"
                    value={formData.city}
                    onChange={(e) =>
                      setFormData({ ...formData, city: e.target.value })
                    }
                    placeholder="Wichita"
                    className="w-full px-3 py-2.5 rounded-lg border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                  />
                </div>

                <div className="grid grid-cols-[1fr_1fr] gap-3">
                  <div>
                    <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1 block">
                      State
                    </label>
                    <select
                      required
                      autoComplete="address-level1"
                      value={formData.state}
                      onChange={(e) =>
                        setFormData({ ...formData, state: e.target.value })
                      }
                      className="w-full px-3 py-2.5 rounded-lg border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors appearance-none"
                    >
                      <option value="" disabled>
                        Select&hellip;
                      </option>
                      {US_STATES.map((s) => (
                        <option key={s.code} value={s.code}>
                          {s.code} &mdash; {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1 block">
                      ZIP Code
                    </label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      autoComplete="postal-code"
                      pattern="\d{5}(-\d{4})?"
                      maxLength={10}
                      value={formData.zip}
                      onChange={(e) =>
                        setFormData({ ...formData, zip: e.target.value })
                      }
                      placeholder="67202"
                      className="w-full px-3 py-2.5 rounded-lg border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                    />
                  </div>
                </div>
              </form>
            </div>
          )}

          {view === "checkout" && clientSecret && (
            <div className="flex-1 overflow-y-auto px-5 py-4">
              <PreorderCheckout
                clientSecret={clientSecret}
                onComplete={handleCheckoutComplete}
              />
              <button
                type="button"
                onClick={() => {
                  setView("form")
                  setClientSecret(null)
                }}
                className="w-full mt-4 py-2 rounded-xl border border-border text-foreground font-medium text-sm hover:bg-secondary transition-all"
              >
                Back to form
              </button>
            </div>
          )}

          {view === "finalizing" && (
            <div className="flex-1 overflow-y-auto px-6 py-8 text-center">
              <Loader2
                size={32}
                className="animate-spin text-primary mx-auto mb-4"
              />
              <p className="text-sm text-muted-foreground leading-relaxed max-w-sm mx-auto">
                Payment confirmed. Unlocking your VIP access now&hellip; this
                should only take a few seconds.
              </p>
            </div>
          )}

          {view === "success" && (
            <div className="flex-1 overflow-y-auto px-6 py-8 text-center">
              <div className="w-14 h-14 rounded-full bg-[var(--elevate-green)]/20 flex items-center justify-center mx-auto mb-4">
                <Check size={28} className="text-[var(--elevate-green)]" />
              </div>
              <p className="text-sm text-foreground font-semibold mb-1">
                You&apos;re in.
              </p>
              <p className="text-xs text-muted-foreground">
                Redirecting to your new dashboard&hellip;
              </p>
            </div>
          )}

          {/* ---- Sticky footer (form view only) ---- */}
          {view === "form" && (
            <div className="p-4 border-t border-border/60 bg-card">
              <button
                form={FORM_ID}
                type="submit"
                disabled={isSubmitting || !allFilled}
                className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Preparing payment&hellip;
                  </>
                ) : (
                  <>
                    Continue to payment
                    <ArrowRight size={14} />
                  </>
                )}
              </button>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function FormField({
  label,
  icon,
  children,
}: {
  label: string
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div>
      <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1 block">
        {label}
      </label>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none">
          {icon}
        </span>
        {children}
      </div>
    </div>
  )
}
