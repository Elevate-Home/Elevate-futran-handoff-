"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { Lock, Check, Loader2, ArrowRight, ShieldCheck } from "lucide-react"

import { activatePaidAccount } from "@/app/actions/activate-account"
import { getPreorderStatus } from "@/app/actions/preorders"
import { createClient } from "@/lib/supabase/client"

/**
 * Client half of /welcome/set-password. Three visual modes driven by
 * the `mode` state:
 *
 *   'waiting'  -> Stripe webhook hasn't flipped the row yet. Poll every
 *                 2s for up to ~30s, then show a friendly timeout.
 *   'form'     -> Preorder is 'paid' and user_id is null. Show password
 *                 + confirm inputs and a celebratory header.
 *   'creating' -> Activation in flight.
 *   'signingIn'-> Activation succeeded, we're calling signInWithPassword
 *                 on the browser client to establish a session.
 *
 * We deliberately do NOT display the email in plaintext here -- the user
 * already knows who they are, and keeping it off-screen limits any
 * shoulder-surfing edge cases on shared devices.
 */
interface ActivateFormProps {
  preorderId: string
  initialStatus: string
  email: string
  firstName: string
}

type Mode = "waiting" | "form" | "creating" | "signingIn" | "timedOut"

const POLL_INTERVAL_MS = 2000
const POLL_MAX_ATTEMPTS = 20 // 20 * 2s = ~40s grace for the webhook

export function ActivateForm({
  preorderId,
  initialStatus,
  email,
  firstName,
}: ActivateFormProps) {
  const router = useRouter()
  const [mode, setMode] = useState<Mode>(initialStatus === "paid" ? "form" : "waiting")
  const [errorMessage, setErrorMessage] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const attemptsRef = useRef(0)

  // ----- Webhook wait loop -----
  // Only runs when the preorder is still pre-paid. Each tick re-reads
  // the status via a server action until we see 'paid' or we give up.
  useEffect(() => {
    if (mode !== "waiting") return
    let cancelled = false

    async function tick() {
      if (cancelled) return
      attemptsRef.current += 1
      try {
        const res = await getPreorderStatus(preorderId)
        if (cancelled) return
        if (res.ok && res.status === "paid" && !res.hasUser) {
          setMode("form")
          return
        }
        if (res.ok && res.status === "paid" && res.hasUser) {
          // Another tab already activated. Nudge to sign in.
          router.replace("/")
          return
        }
        if (res.ok && res.status === "payment_failed") {
          setErrorMessage(
            "Your payment didn't go through. Please return to the reservation form and try again.",
          )
          setMode("timedOut")
          return
        }
        if (attemptsRef.current >= POLL_MAX_ATTEMPTS) {
          setMode("timedOut")
          return
        }
        setTimeout(tick, POLL_INTERVAL_MS)
      } catch (err) {
        console.error("[v0] set-password poll error:", err)
        if (attemptsRef.current >= POLL_MAX_ATTEMPTS) {
          setMode("timedOut")
        } else {
          setTimeout(tick, POLL_INTERVAL_MS)
        }
      }
    }

    const id = setTimeout(tick, POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [mode, preorderId, router])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorMessage("")

    if (password.length < 8) {
      setErrorMessage("Password must be at least 8 characters.")
      return
    }
    if (password !== confirmPassword) {
      setErrorMessage("Passwords do not match.")
      return
    }

    setMode("creating")
    const result = await activatePaidAccount(preorderId, password)
    if (!result.ok) {
      setErrorMessage(result.error || "Activation failed. Please try again.")
      setMode("form")
      return
    }

    // Establish session on the browser client so cookies land in the
    // same place the rest of the app reads from.
    setMode("signingIn")
    try {
      const supabase = createClient()
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: result.email ?? email,
        password,
      })
      if (signInError) {
        setErrorMessage(
          `Account created, but sign-in failed: ${signInError.message}. Please sign in from the home page.`,
        )
        setMode("form")
        return
      }
      // Hard navigation so the root page's auth-state router re-runs
      // and swaps us from AuthLanding into DashboardPaid cleanly.
      window.location.href = "/"
    } catch (err) {
      console.error("[v0] sign-in after activation failed:", err)
      setErrorMessage(
        "Account created, but we couldn't sign you in automatically. Please sign in from the home page.",
      )
      setMode("form")
    }
  }

  // ---------------- Waiting ----------------
  if (mode === "waiting") {
    return (
      <Shell>
        <div className="flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-full bg-primary/15 flex items-center justify-center mb-5">
            <Loader2 className="text-primary animate-spin" size={28} />
          </div>
          <h1 className="text-xl font-bold text-foreground mb-2">
            Confirming your payment&hellip;
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed max-w-sm">
            Stripe just finished processing your card. We&apos;re waiting for the
            final confirmation before we build your account. This usually takes
            a few seconds.
          </p>
        </div>
      </Shell>
    )
  }

  if (mode === "timedOut") {
    return (
      <Shell>
        <div className="flex flex-col items-center text-center">
          <h1 className="text-xl font-bold text-foreground mb-2">
            Still confirming&hellip;
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed mb-5">
            {errorMessage ||
              "Your payment is still being confirmed. Refresh this page in a minute, or email support@elevateks.com if it's been longer than that."}
          </p>
          <button
            onClick={() => {
              attemptsRef.current = 0
              setMode("waiting")
            }}
            className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-all"
          >
            Check again
          </button>
        </div>
      </Shell>
    )
  }

  // ---------------- Form ----------------
  return (
    <Shell>
      <div className="flex flex-col items-center text-center mb-6">
        <div className="w-14 h-14 rounded-full bg-[var(--elevate-green)]/15 flex items-center justify-center mb-4">
          <Check className="text-[var(--elevate-green)]" size={28} />
        </div>
        <h1 className="text-2xl font-bold text-foreground mb-1 text-balance">
          Payment confirmed{firstName ? `, ${firstName}` : ""}
        </h1>
        <p className="text-sm text-muted-foreground leading-relaxed max-w-sm text-pretty">
          Pick a password to finish setting up your VIP account. You&apos;ll land
          on your dashboard as soon as you submit.
        </p>
      </div>

      {errorMessage && (
        <div className="mb-5 p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-xs text-destructive">
          {errorMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
            New password
          </label>
          <div className="relative">
            <Lock
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
              disabled={mode === "creating" || mode === "signingIn"}
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
            Confirm password
          </label>
          <div className="relative">
            <Lock
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
              disabled={mode === "creating" || mode === "signingIn"}
            />
          </div>
        </div>

        <div className="flex items-start gap-2 text-xs text-muted-foreground leading-relaxed pt-1">
          <ShieldCheck size={14} className="mt-0.5 shrink-0 text-[var(--elevate-green)]" />
          <span>
            Only you know this password. Elevate staff can&apos;t see it. You can
            change it any time from Settings &rarr; Privacy.
          </span>
        </div>

        <button
          type="submit"
          disabled={
            mode === "creating" ||
            mode === "signingIn" ||
            password.length < 8 ||
            confirmPassword.length < 8
          }
          className="w-full py-3 mt-2 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {mode === "creating" ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Creating your account&hellip;
            </>
          ) : mode === "signingIn" ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Signing you in&hellip;
            </>
          ) : (
            <>
              Create account &amp; enter app
              <ArrowRight size={14} />
            </>
          )}
        </button>
      </form>
    </Shell>
  )
}

/**
 * Shared frame so the three modes above feel like the same page. Logo
 * on top, card below, soft tonal background. Intentionally unstyled
 * beyond that so it reads as a decisive moment, not a marketing page.
 */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background p-6">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-6">
          <Image
            src="/images/elevate-home-logo.png"
            alt="Elevate Home"
            width={140}
            height={140}
            className="object-contain"
            priority
          />
        </div>
        <div className="rounded-2xl border border-border bg-card p-8">{children}</div>
      </div>
    </div>
  )
}
