"use client"

import { useState, useEffect } from "react"
import { UserProfileProvider, useUserProfile } from "@/lib/user-profile-context"
import { ThemeProvider } from "@/lib/theme-context"
import { DashboardProvider } from "@/lib/dashboard-context"
import { CartProvider } from "@/lib/cart-context"
import { SplashScreen } from "@/components/splash-screen"
import { AuthLanding } from "@/components/auth-landing"
import { ElevateApp } from "@/components/elevate-app"
import { Loader2 } from "lucide-react"

export default function HomePage() {
  return (
    <ThemeProvider>
      <UserProfileProvider>
        <DashboardProvider>
          <CartProvider>
            <AppRouter />
          </CartProvider>
        </DashboardProvider>
      </UserProfileProvider>
    </ThemeProvider>
  )
}

/**
 * Auth-state-driven routing lives inside the providers so it can react to
 * supabase auth changes in real time. The previous implementation used a
 * local `view` state that only moved forward on AuthLanding.onComplete,
 * which meant Sign Out from inside the app left the user stranded on the
 * authenticated UI with a dead session. Driving the view from
 * `authState` + `isAuthenticated` + demo/test flags fixes that: signOut()
 * fires supabase.auth.onAuthStateChange → context flips to unauthenticated
 * → this component swaps ElevateApp out for AuthLanding automatically.
 */
function AppRouter() {
  const { authState, isAuthenticated, isDemo, isTestMode, tier, profileHydrated } =
    useUserProfile()
  const [splashDone, setSplashDone] = useState(false)

  // Staff tiers live on a separate surface: admins and employees must never
  // see the consumer app shell. A tier === 'admin' lookup lands here from
  // onAuthStateChange, at which point we hard-redirect to /admin so the
  // server-side requireAdmin() guard on that route can re-verify.
  // Hard redirect (window.location) instead of router.push so we fully
  // tear down the providers and hit /admin as a fresh request -- the
  // guard reads cookies via Supabase server client, which is easier to
  // reason about with a clean nav.
  //
  // tier === 'employee' takes the same shape but lands on /tech/console,
  // which is gated server-side by requireSectionAccess('tech', 'view').
  // That guard verifies an active employees row + section grant, so
  // even if a stray user profile has tier='employee' without an
  // employees row they'll be bounced back out by the /tech layout.
  useEffect(() => {
    if (typeof window === "undefined" || authState !== "authenticated") return
    // Wait for the real profile row before deciding where to send a
    // newly-authenticated user. Without this, a fresh sign-in briefly
    // sees `tier === 'free'` (the optimistic default) and we'd miss
    // the admin/employee redirect on that first tick; by the time the
    // real tier arrives a render cycle later, this effect would fire
    // again and do the hard-redirect — but the user would have already
    // seen ElevateApp flash in the meantime. Gating on profileHydrated
    // eliminates that flash.
    if (!profileHydrated) return
    if (tier === "admin" && window.location.pathname !== "/admin") {
      window.location.replace("/admin")
    } else if (
      tier === "employee" &&
      !window.location.pathname.startsWith("/tech")
    ) {
      window.location.replace("/tech/console")
    }
  }, [authState, tier, profileHydrated])

  // Intro splash only runs once per page load — it lives outside of auth
  // state so refreshes while signed in still show the brand moment briefly.
  //
  // `holdUntilReady` keeps the splash on its final frame until auth has
  // finished hydrating. Without it, the classic flicker was: splash
  // fades → generic "Loading..." spinner flashes → tier-specific
  // "Loading admin console..." spinner → hard-redirect to /admin.
  // With it, a user whose auth resolves during splash transitions
  // directly splash → destination. A user whose auth is slower still
  // sees the generic spinner but only after the splash has genuinely
  // held as long as it can.
  if (!splashDone) {
    return (
      <SplashScreen
        onFinished={() => setSplashDone(true)}
        holdUntilReady={authState === "loading"}
      />
    )
  }

  // Auth bootstrap still in progress (supabase.getSession pending). Avoid
  // flashing AuthLanding at users who are actually signed in.
  if (authState === "loading") {
    return (
      <div
        className="flex h-dvh items-center justify-center"
        style={{ background: "var(--background)" }}
      >
        <div className="text-center">
          <Loader2 size={40} className="text-primary animate-spin mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">Loading...</p>
        </div>
      </div>
    )
  }

  // Post-sign-in profile hydration in progress.
  //
  // When a user lands here via supabase.auth.signInWithPassword() from
  // AuthLanding, `flipToAuthenticatedOptimistic` fires first and puts us
  // in `authState='authenticated'` with `tier='free'` (the default for
  // a "different user than what's cached"). The real tier arrives a
  // render cycle or two later when hydrateFromSession's users SELECT
  // resolves. Without this branch, the ~200–600ms gap between those
  // two events is enough for ElevateApp to paint DashboardFree for a
  // paid user (or worse, the consumer shell for an admin, before the
  // hard-redirect-to-/admin fires).
  //
  // `profileHydrated` is set true by hydrateFromSession on both the
  // success and error paths, and is also preemptively true when the
  // optimistic flip detected `sameUser === true` (i.e. a returning
  // session whose cached tier we already trust). So this spinner only
  // shows on the narrow "brand new session we've never seen" path.
  if (authState === "authenticated" && !profileHydrated) {
    return (
      <div
        className="flex h-dvh items-center justify-center"
        style={{ background: "var(--background)" }}
      >
        <div className="text-center">
          <Loader2 size={40} className="text-primary animate-spin mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">Signing you in&hellip;</p>
        </div>
      </div>
    )
  }

  // Admin bounce-in-flight: show the spinner while window.location.replace
  // swaps us over to /admin so the user never sees ElevateApp flash first.
  if (authState === "authenticated" && tier === "admin") {
    return (
      <div
        className="flex h-dvh items-center justify-center"
        style={{ background: "var(--background)" }}
      >
        <div className="text-center">
          <Loader2 size={40} className="text-primary animate-spin mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">Loading admin console...</p>
        </div>
      </div>
    )
  }

  // Employee bounce-in-flight: same pattern as admin, but landing on the
  // tech console. Kept as its own branch so the copy matches the surface
  // the user is about to see.
  if (authState === "authenticated" && tier === "employee") {
    return (
      <div
        className="flex h-dvh items-center justify-center"
        style={{ background: "var(--background)" }}
      >
        <div className="text-center">
          <Loader2 size={40} className="text-primary animate-spin mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">Loading tech console...</p>
        </div>
      </div>
    )
  }

  // Demo + Test modes bypass auth entirely.
  if (isAuthenticated || isDemo || isTestMode) {
    return <ElevateApp />
  }

  // AuthLanding historically called onComplete to drive the old local view
  // machine. That's no longer needed — a successful sign-in updates the
  // supabase session, which flips isAuthenticated via onAuthStateChange
  // and re-renders this router — so we pass a no-op for backwards compat.
  return <AuthLanding onComplete={() => {}} />
}
