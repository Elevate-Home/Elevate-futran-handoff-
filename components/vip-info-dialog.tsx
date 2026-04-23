"use client"

import { useEffect, useMemo, useState } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import { isPaidTier } from "@/lib/tier-label"
import {
  X,
  Thermometer,
  Activity,
  HeartPulse,
  Shield,
  Zap,
  Star,
  Check,
  ArrowRight,
  Mail,
  Calendar,
  Bell,
} from "lucide-react"
import { VipReservationDialog } from "@/components/vip-reservation-dialog"
import { useUserProfile } from "@/lib/user-profile-context"
import { submitUpdateOptIn } from "@/lib/web3forms"
import {
  claimVipUpdateOptIn,
  getVipUpdateOptInStatus,
} from "@/app/actions/vip-updates"

interface VipInfoDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const features = [
  {
    icon: Thermometer,
    title: "Your Happy Number",
    description:
      "A personalized comfort score calculated from your preferences, health needs, and household demographics. Know exactly what temperature and humidity makes your family comfortable.",
  },
  {
    icon: Activity,
    title: "Real-Time System Monitoring",
    description:
      "Live telemetry from your HVAC system including airflow, temperatures, and efficiency metrics. Catch problems before they become expensive repairs.",
  },
  {
    icon: HeartPulse,
    title: "Indoor Health Tracking",
    description:
      "Monitor air quality, humidity levels, and filtration effectiveness. Get alerts when conditions might affect allergies or respiratory health.",
  },
  {
    icon: Shield,
    title: "Professional Diagnostics",
    description:
      "During installation, our technicians capture every specification with MeasureQuick and upload it to your dashboard. No guessing about your system's capabilities.",
  },
  {
    icon: Zap,
    title: "AI-Powered Insights",
    description:
      "ElevateAI, your AI tech assistant, uses your real system data to give personalized advice, optimal settings, and early warnings.",
  },
  {
    icon: Star,
    title: "VIP Rewards",
    description:
      "Earn credits for referrals, service visits, and engagement. Use credits toward future services and equipment upgrades.",
  },
]

/**
 * VIP launch target. Wichita is Central Time, so we anchor to CDT (-05:00)
 * which is correct on June 13 (daylight saving is active). If VIP slips,
 * update this one constant -- every countdown across the app reads it.
 */
const VIP_LAUNCH_ISO = "2026-06-13T00:00:00-05:00"

/**
 * Informational modal that behaves differently based on the user's tier:
 *
 *   - Free (and anyone not yet reserved): shows the feature sell + $49
 *     reservation CTA, chaining into VipReservationDialog as before.
 *   - Paid (already reserved, waiting for launch): shows a live countdown
 *     to the June 13 launch date + an email opt-in for launch updates.
 *     These users already paid $49; we don't ask them to pay again.
 *
 * Branching inside the dialog (rather than at every caller) keeps the
 * five+ entry points around the app -- settings, utility tools, coupons,
 * system insights, locked previews -- working correctly without any
 * caller-side changes.
 */
export function VipInfoDialog({ open, onOpenChange }: VipInfoDialogProps) {
  const { tier } = useUserProfile()
  const [reserveOpen, setReserveOpen] = useState(false)

  function handleReserve() {
    // Close the info dialog first so the reservation form sits cleanly on
    // top without stacking two overlays' backdrops.
    onOpenChange(false)
    // Slight delay gives the close animation room to breathe before the
    // reservation modal slides in.
    setTimeout(() => setReserveOpen(true), 120)
  }

  // Anyone with an internal/paid tier already has a reservation on file
  // and should see the launch countdown, never the $49 funnel. Free users
  // continue to see the upgrade pitch.
  // `isPaidTier` already admits every non-free tier (paid / legacy vip /
  // admin / employee), so this replaces the hand-rolled 4-way check.
  const isReserved = isPaidTier(tier)

  return (
    <>
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[70] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
          <Dialog.Content
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[70] w-[calc(100%-1.5rem)] max-w-2xl flex flex-col rounded-2xl border border-border bg-card shadow-xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
            style={{ maxHeight: "calc(100dvh - 5rem)" }}
          >
            <div className="flex items-start justify-between gap-4 p-6 pb-4 border-b border-border/60">
              <div>
                <Dialog.Title className="text-xl font-bold text-foreground">
                  {isReserved ? "VIP Launches June 13" : "Elevate Home VIP"}
                </Dialog.Title>
                <Dialog.Description className="text-sm text-muted-foreground mt-1">
                  {isReserved
                    ? "You're already reserved. We'll email you the moment VIP goes live."
                    : "The complete home comfort intelligence system"}
                </Dialog.Description>
              </div>
              <Dialog.Close
                className="p-2 rounded-lg hover:bg-secondary transition-colors shrink-0"
                aria-label="Close"
              >
                <X size={18} className="text-muted-foreground" />
              </Dialog.Close>
            </div>

            {isReserved ? (
              <PaidCountdownBody onClose={() => onOpenChange(false)} />
            ) : (
              <FreeSellBody onReserve={handleReserve} />
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Reservation funnel is only ever opened from the free-sell body.
          Paid users never reach this dialog. Keeping it rendered so the
          preorder path on settings/coupons/etc. is untouched. */}
      <VipReservationDialog open={reserveOpen} onOpenChange={setReserveOpen} />
    </>
  )
}

/**
 * The original free-tier feature sell + $49 reservation CTA. Preserved
 * verbatim from the previous version of this file so every existing
 * entry point keeps the same look and copy.
 */
function FreeSellBody({ onReserve }: { onReserve: () => void }) {
  return (
    <>
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="grid gap-4 mb-6">
          {features.map((feature) => (
            <div
              key={feature.title}
              className="flex gap-4 p-4 rounded-xl bg-secondary/50"
            >
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                <feature.icon size={20} className="text-primary" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-foreground mb-1">
                  {feature.title}
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {feature.description}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-primary/30 bg-primary/5 p-5">
          <h3 className="text-sm font-semibold text-primary mb-3">
            What&apos;s Included
          </h3>
          <div className="grid sm:grid-cols-2 gap-2">
            {[
              "Professional MeasureQuick diagnostic",
              "Sensor hardware installation",
              "Real-time dashboard access",
              "AI-powered Ask a Tech+",
              "Indoor health monitoring",
              "VIP rewards program",
              "Priority service scheduling",
              "Exclusive member coupons",
            ].map((item) => (
              <div
                key={item}
                className="flex items-center gap-2 text-xs text-muted-foreground"
              >
                <Check
                  size={14}
                  className="text-[var(--elevate-green)] shrink-0"
                />
                {item}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="shrink-0 flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-4 border-t border-border bg-card rounded-b-2xl">
        <div className="text-center sm:text-left">
          <p className="text-sm text-muted-foreground">
            <span className="text-2xl font-bold text-foreground">$49</span>
            {" "}one-time reservation deposit
          </p>
          <p className="text-[11px] text-muted-foreground">
            Applied toward your first service
          </p>
        </div>
        <button
          onClick={onReserve}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 transition-opacity"
        >
          Reserve Your Spot
          <ArrowRight size={14} />
        </button>
      </div>
    </>
  )
}

/**
 * Paid-tier countdown + launch-update opt-in. Shown in place of the $49
 * sell because the user has already reserved and just needs to know when
 * VIP actually unlocks.
 *
 * Behavior:
 *   - Countdown ticks once per second and rounds down (matches how people
 *     read "days / hours / minutes / seconds until launch").
 *   - Email defaults to the signed-in user's email; they can override if
 *     they want updates sent somewhere else.
 *   - Submit posts to Web3Forms so the business gets a "add this address
 *     to the launch list" notification -- no database write required.
 */
function PaidCountdownBody({ onClose }: { onClose: () => void }) {
  const { userEmail, userName } = useUserProfile()

  const launchDate = useMemo(() => new Date(VIP_LAUNCH_ISO), [])
  const [now, setNow] = useState<Date>(() => new Date())
  const [email, setEmail] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  // Non-null once we've read the user's stored opt-in state from
  // Supabase. While this is undefined we show a small loading state
  // instead of the form -- that prevents a tap-happy user from
  // submitting before we know whether they've already opted in on
  // another device / previous session.
  const [alreadyOptedInAt, setAlreadyOptedInAt] = useState<
    string | null | undefined
  >(undefined)
  const [errorMessage, setErrorMessage] = useState("")

  // Seed the email field once the dialog has a user to pull from. Using
  // an effect (rather than useState initializer) so the field updates if
  // the context hydrates after this component mounts.
  useEffect(() => {
    if (!email && userEmail) setEmail(userEmail)
  }, [userEmail, email])

  // On mount, check whether this user has already opted in. If so we
  // render the confirmation card instead of the form -- no way for
  // them to fire off a second Web3Forms email. This runs once per
  // mount because <PaidCountdownBody> is only mounted when the
  // dialog is open.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const result = await getVipUpdateOptInStatus()
      if (cancelled) return
      if (!result.ok) {
        // Degrade gracefully: show the form and let the atomic server
        // action be the final guard if the status lookup fails.
        setAlreadyOptedInAt(null)
        return
      }
      setAlreadyOptedInAt(result.optedInAt)
      if (result.optedInAt) setSubmitted(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // Tick the clock every second. We stop once launch has passed so we
  // don't burn battery updating a component that just shows zeros.
  useEffect(() => {
    if (now >= launchDate) return
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [now, launchDate])

  const { days, hours, minutes, seconds, launched } = useMemo(() => {
    const diff = launchDate.getTime() - now.getTime()
    if (diff <= 0) {
      return { days: 0, hours: 0, minutes: 0, seconds: 0, launched: true }
    }
    const totalSeconds = Math.floor(diff / 1000)
    return {
      days: Math.floor(totalSeconds / 86_400),
      hours: Math.floor((totalSeconds % 86_400) / 3600),
      minutes: Math.floor((totalSeconds % 3600) / 60),
      seconds: totalSeconds % 60,
      launched: false,
    }
  }, [launchDate, now])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorMessage("")
    const trimmed = email.trim()
    if (!trimmed) {
      setErrorMessage("Please enter an email address so we know where to send updates.")
      return
    }
    setSubmitting(true)
    try {
      // Atomically claim the opt-in slot on the user row. If another
      // device beat us (firstClaim === false), we deliberately skip
      // the Web3Forms submission so the business inbox only ever gets
      // one notification per user, ever.
      const claim = await claimVipUpdateOptIn()
      if (!claim.ok) {
        setErrorMessage(
          claim.error ||
            "We couldn't register your update preference. Please try again or email support@elevateks.com.",
        )
        setSubmitting(false)
        return
      }

      if (claim.firstClaim) {
        const sent = await submitUpdateOptIn(trimmed, userName || undefined)
        if (!sent) {
          // Timestamp is already persisted server-side, so re-tapping
          // won't re-send. Surface a soft warning but still show the
          // success state so the user doesn't mash the button.
          console.error("[v0] Web3Forms notification failed but opt-in is recorded")
        }
      }

      setAlreadyOptedInAt(claim.alreadyOptedInAt || new Date().toISOString())
      setSubmitted(true)
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error"
      setErrorMessage(`Couldn't register updates: ${message}`)
    } finally {
      setSubmitting(false)
    }
  }

  // While we're waiting on the initial opt-in status lookup, show a
  // spinner in place of the form. This window is usually <150 ms but
  // it's the single guarantee that someone can't double-submit by
  // being faster than the DB roundtrip.
  const statusLoading = alreadyOptedInAt === undefined

  const launchCopy = launched
    ? "VIP is live now. Refresh your dashboard to see your new features."
    : "Your $49 reservation is confirmed. VIP features unlock at launch."

  return (
    <>
      <div className="flex-1 overflow-y-auto px-6 py-6">
        {/* Countdown hero */}
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5 sm:p-6 mb-5">
          <div className="flex items-center justify-center gap-2 mb-4 text-primary">
            <Calendar size={16} />
            <span className="text-xs font-semibold uppercase tracking-wider">
              {launched ? "VIP Launched" : "Launching June 13"}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2 sm:gap-3">
            <CountdownCell value={days} label="Days" />
            <CountdownCell value={hours} label="Hours" />
            <CountdownCell value={minutes} label="Minutes" />
            <CountdownCell value={seconds} label="Seconds" />
          </div>
          <p className="text-xs text-center text-muted-foreground leading-relaxed mt-5">
            {launchCopy}
          </p>
        </div>

        {/* Email opt-in */}
        {statusLoading ? (
          <div className="rounded-xl border border-border bg-secondary/30 p-5 flex items-center justify-center gap-3">
            <div className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
            <span className="text-xs text-muted-foreground">
              Checking your update preferences&hellip;
            </span>
          </div>
        ) : submitted ? (
          <div className="rounded-xl border border-[var(--elevate-green)]/30 bg-[var(--elevate-green)]/10 p-5 text-center">
            <div className="w-12 h-12 rounded-full bg-[var(--elevate-green)]/20 flex items-center justify-center mx-auto mb-3">
              <Check size={22} className="text-[var(--elevate-green)]" />
            </div>
            <p className="text-sm font-semibold text-foreground mb-1">
              You&apos;re on the list
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed break-all">
              {alreadyOptedInAt
                ? `We'll send launch updates to ${userEmail || email}. You only need to do this once.`
                : `We'll send launch updates to ${email}.`}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {errorMessage && (
              <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-xs text-destructive">
                {errorMessage}
              </div>
            )}
            <div>
              <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1 flex items-center gap-1.5">
                <Bell size={11} />
                Email for launch updates
              </label>
              <div className="relative">
                <Mail
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              We only use this address to send launch milestones and next-update
              notes. No marketing, no sharing.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 transition-opacity disabled:opacity-60"
            >
              {submitting ? (
                <div className="w-4 h-4 rounded-full border-2 border-primary-foreground border-t-transparent animate-spin" />
              ) : (
                <>
                  Keep Me Updated
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </form>
        )}
      </div>

      {/* Sticky footer: simple Close action -- everything actionable lives
          inside the scrollable body for this variant. */}
      <div className="shrink-0 px-6 py-4 border-t border-border bg-card rounded-b-2xl">
        <button
          type="button"
          onClick={onClose}
          className="w-full py-3 rounded-xl border border-border text-foreground font-semibold text-sm hover:bg-secondary transition-colors"
        >
          {submitted ? "Close" : "Maybe Later"}
        </button>
      </div>
    </>
  )
}

/**
 * Single digit cell in the countdown grid. Pulled out so the styling of
 * all four cells stays identical and the outer component reads clearly.
 */
function CountdownCell({ value, label }: { value: number; label: string }) {
  const formatted = String(value).padStart(2, "0")
  return (
    <div className="rounded-xl bg-card border border-border px-2 py-3 text-center">
      <div className="text-2xl sm:text-3xl font-bold tabular-nums text-foreground leading-none">
        {formatted}
      </div>
      <div className="text-[9px] sm:text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mt-1.5">
        {label}
      </div>
    </div>
  )
}
