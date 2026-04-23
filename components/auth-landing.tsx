"use client"

import { useState } from "react"
import { useUserProfile } from "@/lib/user-profile-context"
import { createPreorder } from "@/app/actions/preorders"
import { US_STATES } from "@/lib/us-states"
import { signUpWithEmail, login, signInWithGoogle } from "@/lib/auth-service"
import { PreorderCheckout } from "@/components/preorder-checkout"
import Image from "next/image"
import { 
  Shield, 
  Sparkles, 
  ArrowRight, 
  Check, 
  Phone,
  Zap,
  BarChart3,
  Heart,
  Gift,
  Calendar,
  CloudSun,
  Percent,
  Wrench,
  MapPin,
  Mail,
  User,
  LogIn,
  Play,
  Lock,
} from "lucide-react"

interface AuthLandingProps {
  onComplete: () => void
}

/**
 * Feature flag: render the "Continue with Google" button only when the
 * full OAuth stack has been configured (Google Cloud Console client,
 * Supabase provider enabled, Vercel env var flipped). The default is
 * OFF so we never ship a dead UI — see GOOGLE_OAUTH_HANDOFF.md at the
 * repo root for the operator checklist.
 *
 * Read at module scope so the check lands at build time (public env
 * var) and every render branch that needs it can reference the same
 * constant without re-reading process.env per-call.
 */
const GOOGLE_OAUTH_ENABLED =
  process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === "true"

// 'vip-checkout' replaces the old 'vip-success' state: Stripe Embedded
// Checkout mounts in-place and onComplete redirects to /welcome/set-password.
type Mode = "landing" | "vip-capture" | "vip-checkout" | "free-welcome" | "free-account-create" | "login"

const vipFeatures = [
  { icon: BarChart3, label: "System Insights Dashboard" },
  { icon: Heart, label: "Indoor Health Monitoring" },
  { icon: Shield, label: "Happy Number Comfort Profile" },
  { icon: Gift, label: "Elevate Rewards Program" },
  { icon: Zap, label: "Smart Sensor Priority Access" },
]

const freeFeatures = [
  { icon: Calendar, label: "Easy Service Scheduling" },
  { icon: CloudSun, label: "Weather & AQI Dashboard" },
  { icon: Percent, label: "Exclusive Coupons & Deals" },
  { icon: Wrench, label: "Utility Cost Calculator" },
]

export function AuthLanding({ onComplete }: AuthLandingProps) {
  const { setTier, setUserData, enterDemoMode, enterTestMode } = useUserProfile()
  const [mode, setMode] = useState<Mode>("landing")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string>("")
  const [errorDebug, setErrorDebug] = useState<Record<string, any> | null>(null)
  
  // Login form state
  const [loginFormData, setLoginFormData] = useState({
    email: "",
    password: "",
  })
  
  // Account creation form state
  const [accountFormData, setAccountFormData] = useState({
    email: "",
    password: "",
    confirmPassword: "",
  })
  
  // Lead capture form state. First/last name, city, and state are now
  // separate so we don't have to parse a combined string in Zapier --
  // HCP's create-customer API takes first_name and last_name directly.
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

  function handleReserveVIP() {
    setMode("vip-capture")
    setErrorMessage("")
  }

  function handleJoinFreeBeta() {
    setMode("free-account-create")
    setErrorMessage("")
    setAccountFormData({ email: "", password: "", confirmPassword: "" })
  }

  function handleTryDemo() {
    enterDemoMode()
    onComplete()
  }

  function handleOpenLogin() {
    setMode("login")
    setErrorMessage("")
    setLoginFormData({ email: "", password: "" })
  }

  /**
   * Google OAuth click handler — shared between the login and signup
   * modals since the underlying flow is identical (Supabase treats
   * first-time OAuth as signup, returning users as signin). On success
   * the browser full-page redirects to Google and this function never
   * returns. If Supabase rejects the request (misconfigured provider,
   * disabled provider, etc.), we surface `error` in the modal so the
   * user isn't left staring at a frozen button.
   */
  async function handleGoogleSignIn() {
    setIsSubmitting(true)
    setErrorMessage("")
    try {
      const result = await signInWithGoogle("/")
      // If we get here, the browser didn't redirect — treat as error.
      if (!result.success) {
        setErrorMessage(
          result.error ??
            "Couldn't start Google sign-in. Please try again or use email.",
        )
      }
    } catch (error: any) {
      setErrorMessage(
        error?.message ??
          "An unexpected error occurred during Google sign-in.",
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setIsSubmitting(true)
    setErrorMessage("")

    try {
      if (!loginFormData.email || !loginFormData.password) {
        setErrorMessage("Email and password are required")
        setIsSubmitting(false)
        return
      }

      setErrorDebug(null)
      const result = await login(loginFormData.email, loginFormData.password)
      if (!result.success && result.debugInfo) {
        setErrorDebug(result.debugInfo)
      }

      if (!result.success) {
        setErrorMessage(result.error || "Login failed")
        setIsSubmitting(false)
        return
      }

      // Check if test account
      if (result.isTestAccount) {
        enterTestMode()
        onComplete()
        return
      }

      // Real user - set tier from database
      setUserData({
        userName: loginFormData.email.split("@")[0],
        userEmail: loginFormData.email,
      })
      setTier(result.tier || "free")
      onComplete()
    } catch (error: any) {
      console.error('[v0] Login error:', error)
      setErrorMessage(error.message || "An error occurred. Please try again.")
      setErrorDebug({
        type: "UI_CATCH",
        name: error?.name ?? null,
        message: error?.message ?? null,
        stack: error?.stack ?? null,
        origin: typeof window !== "undefined" ? window.location.origin : "server",
        online: typeof navigator !== "undefined" ? navigator.onLine : "n/a",
        timestamp: new Date().toISOString(),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleFreeAccountCreate(e: React.FormEvent) {
    e.preventDefault()
    setIsSubmitting(true)
    setErrorMessage("")

    try {
      // Validate inputs
      if (!accountFormData.email || !accountFormData.password) {
        setErrorMessage("Email and password are required")
        setIsSubmitting(false)
        return
      }

      if (accountFormData.password !== accountFormData.confirmPassword) {
        setErrorMessage("Passwords do not match")
        setIsSubmitting(false)
        return
      }

      if (accountFormData.password.length < 8) {
        setErrorMessage("Password must be at least 8 characters")
        setIsSubmitting(false)
        return
      }

      // Call real Supabase signUp
      const result = await signUpWithEmail({
        email: accountFormData.email,
        password: accountFormData.password,
      })

      if (!result.success) {
        setErrorMessage(result.error || "Failed to create account")
        setIsSubmitting(false)
        return
      }

      // Update user context
      setUserData({
        userName: accountFormData.email.split("@")[0],
        userEmail: accountFormData.email,
      })

      setTier("free")
      setMode("free-welcome")
    } catch (error: any) {
      console.error('[v0] Error creating account:', error)
      setErrorMessage(error.message || "An error occurred. Please try again.")
    } finally {
      setIsSubmitting(false)
    }
  }

  // Stripe Embedded Checkout client_secret + the matching preorder id.
  // We stash these in state so the 'vip-checkout' view can mount
  // <PreorderCheckout>. On successful payment the checkout component
  // calls onComplete, which redirects to /welcome/set-password?pid=...
  // where the customer picks a password and gets signed in.
  const [checkoutClientSecret, setCheckoutClientSecret] = useState<string | null>(null)
  const [checkoutPreorderId, setCheckoutPreorderId] = useState<string | null>(null)

  async function handleLeadSubmit(e: React.FormEvent) {
    e.preventDefault()
    setIsSubmitting(true)
    setErrorMessage("")

    // Persist the preorder in Supabase (status='pending_payment') AND
    // get back a Stripe Embedded Checkout client_secret in one call.
    // All validation lives server-side in createPreorder.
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
        source: "preorder_funnel",
      })
      if (!result.ok || !result.clientSecret || !result.preorderId) {
        setErrorMessage(
          result.error ||
            "We couldn't open the payment window. Please try again or contact support@elevateks.com.",
        )
        setIsSubmitting(false)
        return
      }
      setCheckoutClientSecret(result.clientSecret)
      setCheckoutPreorderId(result.preorderId)
      setMode("vip-checkout")
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown error"
      setErrorMessage(`Reservation failed: ${message}`)
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleCheckoutComplete() {
    // Once Stripe's embedded UI reaches the final success state we hand
    // the user off to the activation page, which polls for the webhook
    // flipping preorders.status='paid' and then prompts for a password.
    if (!checkoutPreorderId) return
    window.location.href = `/welcome/set-password?pid=${encodeURIComponent(checkoutPreorderId)}`
  }

  function handleFreeComplete() {
    onComplete()
  }

  // Login Modal
  if (mode === "login") {
    return (
      <div className="fixed inset-0 z-[9998] bg-background/80 backdrop-blur-sm flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center">
              <LogIn size={20} className="text-primary" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-foreground">Welcome Back</h2>
              <p className="text-xs text-muted-foreground">Sign in to your account</p>
            </div>
          </div>

          {errorMessage && (
            <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-sm text-red-600">
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            {/* Email */}
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
                Email
              </label>
              <div className="relative">
                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="email"
                  required
                  value={loginFormData.email}
                  onChange={(e) => setLoginFormData({ ...loginFormData, email: e.target.value })}
                  placeholder="you@example.com"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
                Password
              </label>
              <div className="relative">
                <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="password"
                  required
                  value={loginFormData.password}
                  onChange={(e) => setLoginFormData({ ...loginFormData, password: e.target.value })}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !loginFormData.email || !loginFormData.password}
              className="w-full py-3 mt-6 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <div className="w-5 h-5 rounded-full border-2 border-primary-foreground border-t-transparent animate-spin" />
              ) : (
                <>
                  Sign In
                  <ArrowRight size={14} />
                </>
              )}
            </button>

            {/* Google OAuth. Rendered only when NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED=true
                so users never see a dead button before Google Cloud + Supabase
                are configured. See GOOGLE_OAUTH_HANDOFF.md for the operator
                checklist. The <GoogleOAuthButton /> sub-component is defined
                at module scope below. */}
            {GOOGLE_OAUTH_ENABLED && (
              <GoogleOAuthButton
                onClick={handleGoogleSignIn}
                disabled={isSubmitting}
                label="Continue with Google"
              />
            )}

            <div className="text-center">
              <button
                type="button"
                onClick={handleJoinFreeBeta}
                className="text-xs text-muted-foreground hover:text-primary transition-colors"
              >
                Don&apos;t have an account? <span className="font-semibold text-primary">Sign up</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMode("landing")}
              className="w-full py-2 rounded-xl border border-border text-foreground font-medium text-sm hover:bg-secondary transition-all"
            >
              Back
            </button>
          </form>
        </div>
      </div>
    )
  }

  // Free Account Creation Modal
  if (mode === "free-account-create") {
    return (
      <div className="fixed inset-0 z-[9998] bg-background/80 backdrop-blur-sm flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8">
          <h2 className="text-2xl font-bold text-foreground mb-2">Create Your Free Account</h2>
          <p className="text-sm text-muted-foreground mb-6">
            Start exploring Elevate features today
          </p>

          {errorMessage && (
            <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-sm text-red-600">
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleFreeAccountCreate} className="space-y-4">
            {/* Email */}
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
                Email
              </label>
              <div className="relative">
                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="email"
                  required
                  value={accountFormData.email}
                  onChange={(e) => setAccountFormData({ ...accountFormData, email: e.target.value })}
                  placeholder="you@example.com"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
                Password
              </label>
              <input
                type="password"
                required
                value={accountFormData.password}
                onChange={(e) => setAccountFormData({ ...accountFormData, password: e.target.value })}
                placeholder="At least 8 characters"
                className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
              />
              <p className="text-xs text-muted-foreground mt-1">Minimum 8 characters</p>
            </div>

            {/* Confirm Password */}
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
                Confirm Password
              </label>
              <input
                type="password"
                required
                value={accountFormData.confirmPassword}
                onChange={(e) => setAccountFormData({ ...accountFormData, confirmPassword: e.target.value })}
                placeholder="Confirm your password"
                className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !accountFormData.email || !accountFormData.password}
              className="w-full py-3 mt-6 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <div className="w-5 h-5 rounded-full border-2 border-primary-foreground border-t-transparent animate-spin" />
              ) : (
                <>
                  Create Account
                  <ArrowRight size={14} />
                </>
              )}
            </button>

            {/* Google OAuth on signup. Supabase treats first-time OAuth as
                signup automatically (it creates the auth.users row and our
                DB trigger populates public.users with tier='free'), so the
                same handler as the login modal works here. */}
            {GOOGLE_OAUTH_ENABLED && (
              <GoogleOAuthButton
                onClick={handleGoogleSignIn}
                disabled={isSubmitting}
                label="Sign up with Google"
              />
            )}

            <button
              type="button"
              onClick={() => setMode("landing")}
              className="w-full py-2 rounded-xl border border-border text-foreground font-medium text-sm hover:bg-secondary transition-all"
            >
              Back
            </button>
          </form>
        </div>
      </div>
    )
  }

  // VIP Lead Capture Modal
  if (mode === "vip-capture") {
    return (
      <div className="fixed inset-0 z-[9998] bg-background/80 backdrop-blur-sm flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8">
          <h2 className="text-2xl font-bold text-foreground mb-2">Reserve Your VIP Spot</h2>
          <p className="text-sm text-muted-foreground mb-6">
            Complete your information and we&apos;ll send you a secure $49 invoice via text.
          </p>

          {errorMessage && (
            <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-sm text-red-600">
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleLeadSubmit} className="space-y-4">
            {/* First + Last split. HCP needs these as discrete fields
                on customer create, so we capture them separately at the
                form layer rather than parsing on the Zapier side. */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
                  First Name
                </label>
                <div className="relative">
                  <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    required
                    autoComplete="given-name"
                    value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                    placeholder="John"
                    className="w-full pl-10 pr-3 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
                  Last Name
                </label>
                <div className="relative">
                  <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    required
                    autoComplete="family-name"
                    value={formData.lastName}
                    onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                    placeholder="Doe"
                    className="w-full pl-10 pr-3 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                  />
                </div>
              </div>
            </div>

            {/* Email */}
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
                Email
              </label>
              <div className="relative">
                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="john@example.com"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                />
              </div>
            </div>

            {/* Phone */}
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
                Phone Number
              </label>
              <div className="relative">
                <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="tel"
                  required
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="(316) 555-0123"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                />
              </div>
            </div>

            {/* Address */}
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
                Street Address
              </label>
              <div className="relative">
                <MapPin size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  required
                  autoComplete="address-line1"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="123 Main St"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                />
              </div>
            </div>

            {/* City */}
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
                City
              </label>
              <input
                type="text"
                required
                autoComplete="address-level2"
                value={formData.city}
                onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                placeholder="Wichita"
                className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
              />
            </div>

            {/* State + ZIP share a row. State is a fixed whitelist of
                USPS codes so Zapier / HCP never sees free-text garbage;
                ZIP uses a native numeric keyboard + regex pattern. */}
            <div className="grid grid-cols-[1fr_1fr] gap-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
                  State
                </label>
                <select
                  required
                  autoComplete="address-level1"
                  value={formData.state}
                  onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                  className="w-full px-3 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors appearance-none"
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
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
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
                  onChange={(e) => setFormData({ ...formData, zip: e.target.value })}
                  placeholder="67202"
                  className="w-full px-3 py-3 rounded-xl border border-border bg-secondary text-sm focus:border-primary outline-none transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !Object.values(formData).every(v => v.trim())}
              className="w-full py-3 mt-6 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <div className="w-5 h-5 rounded-full border-2 border-primary-foreground border-t-transparent animate-spin" />
              ) : (
                <>
                  Reserve $49 Spot
                  <ArrowRight size={14} />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMode("landing")}
              className="w-full py-2 rounded-xl border border-border text-foreground font-medium text-sm hover:bg-secondary transition-all"
            >
              Back
            </button>
          </form>
        </div>
      </div>
    )
  }

  // Embedded Stripe Checkout. Card entry happens right here on our page;
  // on success Stripe fires onComplete which redirects to the set-password
  // activation page. We keep the Back button available so a user who
  // bails on payment can return to the form (their preorder row is
  // preserved at status='pending_payment' for admin visibility).
  if (mode === "vip-checkout" && checkoutClientSecret) {
    return (
      <div className="fixed inset-0 z-[9998] bg-background/90 backdrop-blur-sm overflow-y-auto">
        <div className="min-h-full flex items-start justify-center p-4 sm:p-6">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 sm:p-6 my-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center shrink-0">
                <Shield size={18} className="text-primary" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-foreground leading-tight">
                  Secure your VIP spot
                </h2>
                <p className="text-xs text-muted-foreground">
                  $49 one-time payment, processed by Stripe
                </p>
              </div>
            </div>

            <PreorderCheckout
              clientSecret={checkoutClientSecret}
              onComplete={handleCheckoutComplete}
            />

            <button
              type="button"
              onClick={() => {
                setMode("vip-capture")
                setCheckoutClientSecret(null)
                setCheckoutPreorderId(null)
              }}
              className="w-full mt-4 py-2 rounded-xl border border-border text-foreground font-medium text-sm hover:bg-secondary transition-all"
            >
              Back
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Free Welcome Screen
  if (mode === "free-welcome") {
    return (
      <div className="fixed inset-0 z-[9998] bg-background flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md text-center">
          <div className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center mx-auto mb-6">
            <Sparkles size={28} className="text-primary" />
          </div>

          <h1 className="text-2xl font-bold text-foreground mb-2">
            Welcome to Elevate
          </h1>
          <p className="text-sm text-muted-foreground mb-8">
            You&apos;re all set to explore. Ready for smarter home comfort?
          </p>

          <div className="rounded-2xl border border-border bg-card/60 backdrop-blur-sm p-5 mb-6 text-left">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
              Your Free Beta includes
            </h3>
            <div className="space-y-2.5">
              {freeFeatures.map((feature, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center">
                    <feature.icon size={16} className="text-primary" />
                  </div>
                  <span className="text-sm text-foreground">{feature.label}</span>
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={handleFreeComplete}
            className="w-full py-4 rounded-2xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-all flex items-center justify-center gap-2"
          >
            Explore the App
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    )
  }

  // Landing - Two Organic Paths
  return (
    <div className="fixed inset-0 z-[9998] bg-background flex flex-col items-center justify-center p-6 overflow-y-auto">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-primary/10 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-accent/10 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-lg pt-16 pb-8">
        <div className="flex justify-center mb-8">
          <Image
            src="/images/elevate-home-logo.png"
            alt="Elevate Home"
            width={160}
            height={160}
            className="object-contain"
            priority
          />
        </div>

        <h1 className="text-2xl font-bold text-foreground text-center mb-2 text-balance">
          AI-Powered Home Comfort
        </h1>
        <p className="text-sm text-muted-foreground text-center mb-8 max-w-sm mx-auto">
          Join the Elevate VIP Beta and experience the future of HVAC management.
        </p>

        <div className="space-y-4">
          {/* VIP Card */}
          <div className="rounded-2xl border-2 border-primary bg-card/80 backdrop-blur-sm p-6 relative overflow-hidden">
            <div className="absolute top-0 right-0 px-3 py-1 bg-primary text-primary-foreground text-xs font-semibold rounded-bl-xl">
              Recommended
            </div>

            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-primary/20 flex items-center justify-center shrink-0">
                <Shield size={24} className="text-primary" />
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-bold text-foreground mb-0.5">VIP Beta Access</h2>
                <p className="text-xs text-muted-foreground mb-4">
                  Full VIP features + priority hardware installation
                </p>

                <div className="space-y-2 mb-5">
                  {vipFeatures.map((feature, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Check size={14} className="text-[var(--elevate-green)]" />
                      <span className="text-xs text-foreground">{feature.label}</span>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-2xl font-bold text-foreground">$49</span>
                    <span className="text-xs text-muted-foreground ml-1">one-time</span>
                  </div>
                  <button
                    onClick={handleReserveVIP}
                    className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-all flex items-center gap-2"
                  >
                    Reserve Your Spot
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Free Card */}
          <div className="rounded-2xl border border-border bg-card/60 backdrop-blur-sm p-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-secondary flex items-center justify-center shrink-0">
                <Sparkles size={24} className="text-muted-foreground" />
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-bold text-foreground mb-0.5">Free Beta</h2>
                <p className="text-xs text-muted-foreground mb-4">
                  Essential tools for smarter home comfort
                </p>

                <div className="flex flex-wrap gap-2 mb-5">
                  {freeFeatures.map((feature, i) => (
                    <div key={i} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-secondary text-xs text-muted-foreground">
                      <feature.icon size={12} />
                      {feature.label}
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-2xl font-bold text-foreground">Free</span>
                    <span className="text-xs text-muted-foreground ml-1">forever</span>
                  </div>
                  <button
                    onClick={handleJoinFreeBeta}
                    className="px-5 py-2.5 rounded-xl border border-border bg-secondary text-foreground font-medium text-sm hover:border-primary/30 transition-all flex items-center gap-2"
                  >
                    Join Free Beta
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Try Demo and Login buttons */}
        <div className="flex items-center justify-center gap-4 mt-6">
          <button
            onClick={handleTryDemo}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm text-muted-foreground hover:text-foreground hover:bg-secondary/80 transition-all"
          >
            <Play size={14} />
            Try Demo
          </button>
          <div className="w-px h-4 bg-border" />
          <button
            onClick={handleOpenLogin}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm text-muted-foreground hover:text-foreground hover:bg-secondary/80 transition-all"
          >
            <LogIn size={14} />
            Login
          </button>
        </div>

        <p className="text-xs text-muted-foreground text-center mt-4">
          Proudly serving Wichita and the greater Kansas area
        </p>
      </div>

      <div className="absolute bottom-6 flex flex-col items-center gap-1">
        <p className="text-[10px] text-muted-foreground tracking-widest uppercase">
          Elevate Heating & Cooling
        </p>
        <div className="w-8 h-0.5 rounded-full bg-primary/30" />
      </div>
    </div>
  )
}

/**
 * Divider-plus-Google-button widget used in both the Login and Sign-up
 * modals. Rendered by its parents only when GOOGLE_OAUTH_ENABLED is
 * true, so this component itself doesn't need to re-check the flag.
 *
 * Kept as a local sub-component (not a separate file) because it's
 * only ever used here and pulls no data of its own — inlining keeps
 * the auth surface self-contained.
 */
function GoogleOAuthButton({
  onClick,
  disabled,
  label,
}: {
  onClick: () => void | Promise<void>
  disabled: boolean
  label: string
}) {
  return (
    <div className="flex flex-col gap-3 mt-3">
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-border" />
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
          or
        </span>
        <div className="h-px flex-1 bg-border" />
      </div>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="w-full py-3 rounded-xl border border-border bg-background text-foreground font-medium text-sm hover:bg-secondary transition-all disabled:opacity-50 flex items-center justify-center gap-3"
      >
        <GoogleGlyph />
        {label}
      </button>
    </div>
  )
}

/**
 * Inlined Google "G" logo SVG. We don't use lucide-react here because
 * lucide's generic icons aren't Google-brand-approved; the official
 * guidance requires the multi-color G glyph when offering "Continue
 * with Google". Sizing at 18x18 to match our other button icons.
 */
function GoogleGlyph() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 48 48"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        fill="#FFC107"
        d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
      />
      <path
        fill="#FF3D00"
        d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
      />
    </svg>
  )
}
