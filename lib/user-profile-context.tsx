"use client"

import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from "react"
import { createClient } from "@/lib/supabase/client"
import { 
  type ComfortProfile, 
  type HappyNumberResult, 
  calculateHappyNumber 
} from "./happy-number"
import { 
  type SystemSpecs, 
  type MechanicalAnalysis, 
  calculateMechanicalAnalysis 
} from "./hvac-math"
import {
  saveComfortProfile,
  saveSystemSpecs,
  saveAIPreferences,
  saveNotificationPreferences,
  saveUtilityPreferences,
  type ResponseLength,
  type ResponseTone,
  type NotificationPreferences,
  type UtilityPreferences,
} from "@/app/actions/settings"
import { normalizeTier, type UserTier } from "./tier-label"

type SaveResult = { success: true } | { success: false; error: string }

export interface AIPreferences {
  responseLength: ResponseLength
  responseTone: ResponseTone
}

const DEFAULT_AI_PREFERENCES: AIPreferences = {
  responseLength: "balanced",
  responseTone: "friendly",
}

const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  push: true,
  email: true,
  sms: false,
}

const DEFAULT_UTILITY_PREFERENCES: UtilityPreferences = {
  peakDodgerPreCool: false,
}

export type { NotificationPreferences, UtilityPreferences } from "@/app/actions/settings"

// Canonical tier shape is defined in `lib/tier-label.ts`. Re-exported here so
// every `useUserProfile()` call site keeps working without a rename. The DB
// CHECK (migration 010) still permits a legacy `vip` value, but
// `normalizeTier` collapses it to `paid` on every read edge so the app-level
// type can stay narrow.
export type { UserTier } from "./tier-label"
export type AuthState = "loading" | "unauthenticated" | "authenticated" | "demo" | "test"

interface UserProfileState {
  // Auth state
  authState: AuthState
  isAuthenticated: boolean

  /**
   * True once the current session's profile row has been fetched from
   * `public.users` at least once (success OR error path — failure still
   * flips this true because the error branch of hydrateFromSession
   * already makes the best-available decision using cached state).
   *
   * The purpose is to close the "post-sign-in tier flicker" window:
   *
   *   1. `supabase.auth.signInWithPassword()` resolves
   *   2. onAuthStateChange fires SIGNED_IN → optimistic flip sets
   *      `authState='authenticated'` + `tier='free'` (because the new
   *      sign-in is for a different user than whatever was cached)
   *   3. `AppRouter` sees `authenticated + tier='free'` and renders
   *      DashboardFree for ~200-600ms
   *   4. `hydrateFromSession` completes → tier flips to the real value
   *   5. Dashboard re-renders as DashboardPaid / redirects to /admin
   *
   * Between step 2 and step 4, a paid user sees the free dashboard and
   * an admin sees the consumer shell before the hard-redirect fires.
   * Gating tier-dependent routing on `profileHydrated === true` turns
   * that flash into a spinner instead.
   *
   * For returning sessions where `sameUser === true` in the optimistic
   * flip, we keep `profileHydrated = true` because the cached tier is
   * already the right answer — no need to hide the UI behind a spinner
   * for a state we already know.
   */
  profileHydrated: boolean

  // Demo and Test modes
  isDemo: boolean
  isTestMode: boolean
  
  // User tier - determined by purchase, not selection (or toggle in demo mode)
  tier: UserTier
  
  // Human Engine data (comfort fingerprint)
  comfortProfile: Partial<ComfortProfile>
  happyNumberResult: HappyNumberResult | null
  
  // Mechanical Engine data (system specs)
  systemSpecs: Partial<SystemSpecs>
  mechanicalAnalysis: MechanicalAnalysis | null
  
  // Profile completion status
  hasCompletedComfortProfile: boolean
  hasCompletedSystemSpecs: boolean
  
  // Contact info (captured post-purchase)
  phone?: string
  email?: string
  
  // User data
  userId?: string
  userName?: string
  userEmail?: string
  userAvatarUrl?: string

  // ElevateAI personalization
  aiPreferences: AIPreferences

  // Notification channels (Settings -> Notifications)
  notificationPreferences: NotificationPreferences

  // Utility Tools prefs (Peak Dodger, etc.)
  utilityPreferences: UtilityPreferences
}

interface UserProfileContextType extends UserProfileState {
  // Tier management
  setTier: (tier: UserTier) => void
  
  // Auth management
  logout: () => void
  
  // Demo and Test mode management
  enterDemoMode: () => void
  enterTestMode: () => void
  exitDemoOrTestMode: () => void
  
  // User data
  setUserData: (data: { userName?: string; userEmail?: string }) => void
  
  // Comfort profile (Human Engine)
  updateComfortProfile: (updates: Partial<ComfortProfile>) => void
  clearComfortProfile: () => void
  saveComfortProfileToDb: () => Promise<SaveResult>

  // System specs (Mechanical Engine)
  updateSystemSpecs: (updates: Partial<SystemSpecs>) => void
  clearSystemSpecs: () => void
  saveSystemSpecsToDb: () => Promise<SaveResult>
  
  // Contact info
  setContactInfo: (phone?: string, email?: string) => void

  // Profile (display fields set by Settings page after server-side save)
  setUserProfile: (updates: { userName?: string; userAvatarUrl?: string | null }) => void

  // ElevateAI personalization
  updateAIPreferences: (updates: Partial<AIPreferences>) => void
  saveAIPreferencesToDb: () => Promise<SaveResult>

  // Notification preferences (Settings -> Notifications)
  updateNotificationPreferences: (updates: Partial<NotificationPreferences>) => void
  saveNotificationPreferencesToDb: () => Promise<SaveResult>

  // Utility preferences (Utility Tools page)
  updateUtilityPreferences: (updates: Partial<UtilityPreferences>) => void
  saveUtilityPreferencesToDb: () => Promise<SaveResult>

  // Full reset
  resetProfile: () => void
}

const defaultState: UserProfileState = {
  authState: "loading",
  isAuthenticated: false,
  // Starts false because we haven't read public.users yet. Flips to true
  // the first time hydrateFromSession() returns (or errors), OR when
  // the optimistic flip detects the incoming session matches the user
  // whose profile is already cached in state.
  profileHydrated: false,
  isDemo: false,
  isTestMode: false,
  tier: "free",
  comfortProfile: {},
  happyNumberResult: null,
  systemSpecs: {},
  mechanicalAnalysis: null,
  hasCompletedComfortProfile: false,
  hasCompletedSystemSpecs: false,
  aiPreferences: DEFAULT_AI_PREFERENCES,
  notificationPreferences: DEFAULT_NOTIFICATION_PREFERENCES,
  utilityPreferences: DEFAULT_UTILITY_PREFERENCES,
}

/**
 * Canonical "prospective customer" fixture used by Demo Mode.
 *
 * Demo Mode needs to look like a fully lit-up account: Happy Number
 * calculated, mechanical analysis ready, system specs filled in,
 * a human-sounding name in the header, etc. Otherwise the Try Demo
 * button drops visitors onto a technically-loaded but visually empty
 * dashboard.
 *
 * The comfortProfile + systemSpecs here are chosen to produce a
 * realistic Happy Number in the 70s and a healthy mechanical
 * analysis (no critical alerts, ~92% efficiency) so the demo feels
 * aspirational, not broken.
 */
const DEMO_COMFORT_PROFILE: ComfortProfile = {
  preferredTemp: 72,
  preferredHumidity: 45,
  ageGroup: "adult",
  activityLevel: "moderate",
  householdSize: 4,
  healthFlags: ["allergies"],
  notes: "Two kids with seasonal allergies, one golden retriever.",
}

const DEMO_SYSTEM_SPECS: SystemSpecs = {
  cfm: 1200,
  supplyTemp: 56,
  returnTemp: 74,
  supplyHumidity: 52,
  returnHumidity: 48,
  staticPressure: 0.55,
  systemType: "heat-pump",
  tonnage: 3,
  systemAge: 4,
  seer2Rating: 16,
  hspf2Rating: 9.5,
  filterType: "merv13",
  filterLastChanged: "2026-02-12",
}

function buildDemoState(tier: UserTier): UserProfileState {
  const happyNumberResult = calculateHappyNumber(DEMO_COMFORT_PROFILE)
  const mechanicalAnalysis = calculateMechanicalAnalysis(DEMO_SYSTEM_SPECS)
  return {
    authState: "demo",
    isAuthenticated: false,
    // Demo state is fully synthesized in memory — there's no DB row to
    // await. Treating it as hydrated lets AppRouter skip the profile
    // guard and render straight into the demo dashboard.
    profileHydrated: true,
    isDemo: true,
    isTestMode: false,
    tier,
    comfortProfile: DEMO_COMFORT_PROFILE,
    happyNumberResult,
    systemSpecs: DEMO_SYSTEM_SPECS,
    mechanicalAnalysis,
    hasCompletedComfortProfile: true,
    hasCompletedSystemSpecs: true,
    userId: "demo-user",
    userName: "Alex Stevens",
    userEmail: "alex@demo.elevateks.com",
    phone: "(316) 555-0100",
    email: "alex@demo.elevateks.com",
    aiPreferences: { responseLength: "balanced", responseTone: "friendly" },
    notificationPreferences: { push: true, email: true, sms: false },
    utilityPreferences: { peakDodgerPreCool: true },
  }
}

const UserProfileContext = createContext<UserProfileContextType | undefined>(undefined)

const STORAGE_KEY = "elevate-user-profile"

/**
 * Lazy initializer for React state. Restores the last-known-good profile
 * snapshot from localStorage so a page refresh doesn't reset us to
 * "defaultState = free tier" while we wait for the DB hydrate to finish.
 *
 * Why this matters: the DB is the source of truth for `tier`, but the
 * Supabase users SELECT that reads it can fail transiently (RLS glitch
 * during token rotation, network blip, cancelled request on route
 * change). When that happens, the error-fallback branch in
 * hydrateFromSession preserves `prev.tier` — but `prev.tier` is only
 * useful if it was already restored. Without this initializer, `prev.tier`
 * on a fresh mount is always "free" (from defaultState), which silently
 * downgrades paying customers whenever the DB read hiccups.
 *
 * Derived values (happyNumberResult, mechanicalAnalysis) are NOT
 * persisted — they're intentionally excluded in persist() because they
 * are pure functions of the inputs. But they must still be present on
 * the FIRST render after mount, otherwise the dashboard renders an
 * empty Happy # ring (state="value" + value=null = no arc, no number,
 * no "Tap to add") during the window between mount and hydrate.
 * The fix: recompute them synchronously from the restored inputs.
 *
 * Transient flags (authState, isAuthenticated, isDemo, isTestMode) are
 * always forced back to their defaults — auth state is owned by the
 * Supabase auth listener, not by localStorage.
 */
function loadInitialState(): UserProfileState {
  // SSR safety — window/localStorage don't exist on the server. The
  // provider lives inside a "use client" tree but Next.js still renders
  // client components on the server for hydration, so guard every read.
  if (typeof window === "undefined") return defaultState
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultState
    const persisted = JSON.parse(raw) as Partial<UserProfileState>
    const merged = {
      ...defaultState,
      ...persisted,
      // A persisted snapshot from an older app version can still carry the
      // legacy `tier: "vip"` value. Normalize on restore so the very first
      // render goes through `UserTier`-narrow code paths.
      tier: normalizeTier(persisted?.tier),
    }

    // Recompute derived values from restored inputs so the dashboard
    // has real numbers to render on the first paint. calculateX()
    // functions return null when inputs are insufficient, which is
    // exactly the correct "empty ring" signal for the UI.
    const happyNumberResult = calculateHappyNumber(merged.comfortProfile)
    const mechanicalAnalysis = calculateMechanicalAnalysis(merged.systemSpecs)

    return {
      ...merged,
      happyNumberResult,
      mechanicalAnalysis,
      // Keep the completion flags consistent with what we just
      // computed. They were persisted, but the source of truth is
      // whether calculateX returned a non-null result just now.
      hasCompletedComfortProfile: happyNumberResult !== null,
      hasCompletedSystemSpecs: mechanicalAnalysis !== null,
      // Force transient auth flags back to defaults — the Supabase
      // auth listener is the only source of truth for these.
      authState: "loading",
      isAuthenticated: false,
      isDemo: false,
      isTestMode: false,
    }
  } catch {
    // Corrupt JSON or a blocked localStorage — fall back to defaults.
    return defaultState
  }
}

export function UserProfileProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<UserProfileState>(loadInitialState)

  // Wire a single Supabase auth listener. Supabase fires an INITIAL_SESSION
  // event immediately on subscribe, so this one subscription handles both
  // the initial page-load read AND every later auth change (SIGNED_IN after
  // login, SIGNED_OUT, TOKEN_REFRESHED, USER_UPDATED). Previously the
  // SIGNED_IN branch only refreshed `tier` and left the comfort profile /
  // system specs / preferences at their empty defaults, which is why the
  // dashboard flashed "System profile incomplete" until the user hit
  // refresh. Now both paths go through the same full-hydration helper.
  //
  // Also fixes a latent bug where the previous `unsubscribe()` cleanup was
  // returned from an inner async function (never actually registered as a
  // useEffect teardown).
  useEffect(() => {
    const supabase = createClient()
    let cancelled = false

    // Loose structural type for the session argument. We intentionally
    // don't import the Supabase `Session` type here — this helper is
    // private to this useEffect and the structural shape is enough.
    type SessionLike = {
      user: {
        id: string
        email?: string | null
        user_metadata?: Record<string, unknown> | null
      }
    }

    const hydrateFromSession = async (session: SessionLike) => {
      const { data: userData, error } = await supabase
        .from("users")
        .select(
          "tier, full_name, avatar_url, happy_number, credits, response_length, response_tone, notification_prefs, utility_prefs"
        )
        .eq("id", session.user.id)
        .single()

      // Comfort profile — maybeSingle so a missing row isn't treated as an error.
      const { data: comfortData } = await supabase
        .from("comfort_profiles")
        .select(
          "preferred_temp, preferred_humidity, health_flags, age_group, activity_level"
        )
        .eq("user_id", session.user.id)
        .maybeSingle()

      // System specs — all fields the UI renders.
      const { data: specsData } = await supabase
        .from("system_specs")
        .select(
          "system_type, seer2, hspf2, afue, tonnage, system_age, cfm, static_pressure, supply_temp, return_temp, supply_humidity, return_humidity, filter_type"
        )
        .eq("user_id", session.user.id)
        .maybeSingle()

      if (cancelled) return

      if (error || !userData) {
        // The `users` SELECT failed. This happens for three very
        // different reasons that must be treated differently:
        //
        //   A. Brand-new signup: no row in `users` yet. `error` will
        //      be a PGRST116 "Not a single row returned" and userData
        //      is null. This is the only case where "tier: free" is
        //      the correct default.
        //   B. Transient failure on an EXISTING user: RLS glitch
        //      during token rotation, network blip, rate limit,
        //      request cancelled. `error` is present and userData
        //      is null, but the user has real data in the DB — we
        //      just couldn't read it this instant.
        //   C. Auth context mismatch (JWT not yet propagated after
        //      a refresh): RLS denies the read. Same shape as B.
        //
        // The previous implementation treated all three as case A and
        // force-set `tier: "free"` + wiped `userName` to the email
        // prefix. That is the bug behind paid users rolling back to
        // "unpopulated free tier" on refresh / every hourly token
        // rotation: a single transient read failure was enough to
        // clobber their real state.
        //
        // Fix: preserve whatever tier/profile we already have in
        // local React state. Only *fill in* missing identity fields
        // (userId, userEmail, userName) — never overwrite the tier
        // or any existing userName unless we actually loaded fresh
        // values from the DB.
        const isMissingRow =
          (error as { code?: string } | null)?.code === "PGRST116" || !error
        console.warn(
          "[v0] users SELECT failed; preserving existing tier/profile. isMissingRow:",
          isMissingRow,
          "error:",
          error
        )
        setState((prev) => {
          // Only trust `prev.tier` / `prev.userName` etc. if they belong
          // to the SAME user as the incoming session. If the previous
          // state was for a different user (possible when user A signs
          // out and user B signs in without a full page reload, or when
          // localStorage carries stale data from a previous browser
          // session for a different account), those values must NOT
          // leak into user B's session.
          const sameUser = prev.userId === session.user.id
          return {
            ...prev,
            authState: "authenticated",
            isAuthenticated: true,
            // The DB read failed, but we've still made the best tier
            // decision available given our inputs (see comments below).
            // Flipping profileHydrated true here lets AppRouter stop
            // showing the post-sign-in spinner — if we left it false the
            // UI would be stuck forever on a transient read error.
            profileHydrated: true,
            userId: session.user.id,
            userEmail: session.user.email ?? undefined,
            userName: sameUser
              ? prev.userName || session.user.email?.split("@")[0]
              : session.user.email?.split("@")[0],
            // CRITICAL tier-preservation rule:
            //   * If prev is for the same user → keep their known-good
            //     tier. This is the fix for paid users being silently
            //     downgraded when a token-rotation-time read hiccups.
            //   * If prev is for a different user (or no prior user) →
            //     fall back to "free" to avoid leaking paid entitlement
            //     to the wrong account. The next successful hydrate
            //     will upgrade it back to the real DB value.
            tier: sameUser ? prev.tier : "free",
            // Likewise: if the previous snapshot belonged to a different
            // user, drop their comfort profile / specs / prefs. If it's
            // the same user, keep them so the UI isn't empty during the
            // transient error window.
            comfortProfile: sameUser ? prev.comfortProfile : {},
            systemSpecs: sameUser ? prev.systemSpecs : {},
            userAvatarUrl: sameUser ? prev.userAvatarUrl : undefined,
          }
        })
        return
      }

      const loadedComfortProfile: Partial<ComfortProfile> = comfortData
        ? {
            preferredTemp: comfortData.preferred_temp ?? 72,
            preferredHumidity: comfortData.preferred_humidity ?? 45,
            healthFlags: (comfortData.health_flags || []) as ComfortProfile["healthFlags"],
            ageGroup: comfortData.age_group as ComfortProfile["ageGroup"],
            activityLevel: comfortData.activity_level as ComfortProfile["activityLevel"],
          }
        : {}

      const loadedSystemSpecs: Partial<SystemSpecs> = specsData
        ? {
            systemType: specsData.system_type as SystemSpecs["systemType"],
            seer2Rating: specsData.seer2 ?? undefined,
            hspf2Rating: specsData.hspf2 ?? undefined,
            afueRating: specsData.afue ?? undefined,
            tonnage: specsData.tonnage ?? undefined,
            systemAge: specsData.system_age ?? undefined,
            cfm: specsData.cfm ?? undefined,
            staticPressure: specsData.static_pressure ?? undefined,
            supplyTemp: specsData.supply_temp ?? undefined,
            returnTemp: specsData.return_temp ?? undefined,
            supplyHumidity: specsData.supply_humidity ?? undefined,
            returnHumidity: specsData.return_humidity ?? undefined,
            filterType: specsData.filter_type as SystemSpecs["filterType"],
          }
        : {}

      const happyNumberResult = calculateHappyNumber(loadedComfortProfile)
      const mechanicalAnalysis = calculateMechanicalAnalysis(loadedSystemSpecs)

      const loadedAIPreferences: AIPreferences = {
        responseLength:
          (userData.response_length as ResponseLength) ||
          DEFAULT_AI_PREFERENCES.responseLength,
        responseTone:
          (userData.response_tone as ResponseTone) ||
          DEFAULT_AI_PREFERENCES.responseTone,
      }

      // Safely parse the notification_prefs JSONB blob — any missing/invalid
      // keys fall back to the default so a partially-seeded row still works.
      const rawNotif = (userData as Record<string, unknown>).notification_prefs as
        | Record<string, unknown>
        | null
        | undefined
      const loadedNotificationPreferences: NotificationPreferences = {
        push:
          typeof rawNotif?.push === "boolean"
            ? rawNotif.push
            : DEFAULT_NOTIFICATION_PREFERENCES.push,
        email:
          typeof rawNotif?.email === "boolean"
            ? rawNotif.email
            : DEFAULT_NOTIFICATION_PREFERENCES.email,
        sms:
          typeof rawNotif?.sms === "boolean"
            ? rawNotif.sms
            : DEFAULT_NOTIFICATION_PREFERENCES.sms,
      }

      const rawUtil = (userData as Record<string, unknown>).utility_prefs as
        | Record<string, unknown>
        | null
        | undefined
      const loadedUtilityPreferences: UtilityPreferences = {
        peakDodgerPreCool:
          typeof rawUtil?.peak_dodger_pre_cool === "boolean"
            ? (rawUtil.peak_dodger_pre_cool as boolean)
            : DEFAULT_UTILITY_PREFERENCES.peakDodgerPreCool,
      }

      // Resolve the effective avatar URL / full name. Prefer the DB value;
      // fall back to OAuth metadata. If we fall back, lazily persist to DB.
      const metaAvatar =
        (session.user.user_metadata as Record<string, unknown> | undefined)?.["avatar_url"] ||
        (session.user.user_metadata as Record<string, unknown> | undefined)?.["picture"]
      const metaFullName =
        (session.user.user_metadata as Record<string, unknown> | undefined)?.["full_name"] ||
        (session.user.user_metadata as Record<string, unknown> | undefined)?.["name"]

      let effectiveAvatarUrl: string | undefined = userData.avatar_url || undefined
      let effectiveFullName: string | undefined = userData.full_name || undefined

      const pendingUserPatch: Record<string, unknown> = {}
      if (!effectiveAvatarUrl && typeof metaAvatar === "string" && metaAvatar) {
        effectiveAvatarUrl = metaAvatar
        pendingUserPatch.avatar_url = metaAvatar
      }
      if (!effectiveFullName && typeof metaFullName === "string" && metaFullName) {
        effectiveFullName = metaFullName
        pendingUserPatch.full_name = metaFullName
      }
      if (Object.keys(pendingUserPatch).length > 0) {
        // Fire-and-forget; we don't block render on this backfill.
        void supabase
          .from("users")
          .update({ ...pendingUserPatch, updated_at: new Date().toISOString() })
          .eq("id", session.user.id)
      }

      if (cancelled) return

      setState((prev) => ({
        ...prev,
        authState: "authenticated",
        isAuthenticated: true,
        // Real profile row landed. AppRouter can now trust `tier` to
        // make routing decisions (admin → /admin, employee → /tech,
        // everyone else → ElevateApp) without flashing the wrong
        // destination first.
        profileHydrated: true,
        // `normalizeTier` collapses the legacy `vip` DB value to `paid` and
        // maps unknown/null to `free`. This is the single place where a
        // real user's tier enters app state, so normalizing here eliminates
        // every downstream `tier === "paid" || tier === "vip"` defensive
        // check from needing to carry that fallback forward.
        tier: normalizeTier(userData.tier as string | null | undefined),
        userId: session.user.id,
        userEmail: session.user.email ?? undefined,
        userName: effectiveFullName || session.user.email?.split("@")[0],
        userAvatarUrl: effectiveAvatarUrl,
        comfortProfile: loadedComfortProfile,
        happyNumberResult,
        hasCompletedComfortProfile: happyNumberResult !== null,
        systemSpecs: loadedSystemSpecs,
        mechanicalAnalysis,
        hasCompletedSystemSpecs: mechanicalAnalysis !== null,
        aiPreferences: loadedAIPreferences,
        notificationPreferences: loadedNotificationPreferences,
        utilityPreferences: loadedUtilityPreferences,
      }))
    }

    const setUnauthenticated = () => {
      if (cancelled) return
      setState((prev) => ({
        ...prev,
        authState: "unauthenticated",
        isAuthenticated: false,
        tier: "free",
      }))
    }

    // Track whether any code path has already flipped us out of the
    // initial "loading" state. This prevents the explicit getSession()
    // bootstrap and the onAuthStateChange INITIAL_SESSION event from
    // stepping on each other — whichever one resolves first wins.
    let resolvedInitial = false

    // Flip the UI out of the "loading" state the *instant* we know the
    // auth status, using only data already present on `session` (no DB
    // calls). Then enrich the profile with DB data in the background.
    //
    // This split is critical: the previous version awaited the full
    // DB hydration before flipping authState, which meant any single
    // slow Supabase RPC would strand the user on the Loading screen
    // forever. Now a slow DB just means the dashboard briefly shows
    // default values, then populates — never a stuck spinner.
    const flipToAuthenticatedOptimistic = (session: SessionLike) => {
      if (cancelled) return
      const metaName =
        (session.user.user_metadata as Record<string, unknown> | undefined)?.["full_name"] ||
        (session.user.user_metadata as Record<string, unknown> | undefined)?.["name"]
      const metaAvatar =
        (session.user.user_metadata as Record<string, unknown> | undefined)?.["avatar_url"] ||
        (session.user.user_metadata as Record<string, unknown> | undefined)?.["picture"]
      setState((prev) => {
        // Is the incoming session for the same user as what we have
        // cached in state? If no (e.g. user A's localStorage data is
        // sitting there while user B's session cookie is active), we
        // must drop the cached tier + profile so user B doesn't briefly
        // see user A's paid entitlement before hydrate completes.
        // If yes, keep the cached tier so a subsequent hydrate failure
        // can still preserve it via the error-fallback branch.
        const sameUser = prev.userId === session.user.id
        return {
          ...prev,
          authState: "authenticated",
          isAuthenticated: true,
          // When the incoming session matches the cached user, our
          // tier/profile state is already the right answer and we can
          // tell AppRouter to render immediately. When it doesn't match
          // (fresh sign-in from AuthLanding, or user A signed out and
          // user B signed in without a full page reload), we mark
          // profile as NOT hydrated so AppRouter shows the loading
          // spinner until hydrateFromSession fetches the real tier —
          // eliminating the DashboardFree flash that used to happen
          // when a paid user signed in with empty local state.
          profileHydrated: sameUser,
          userId: session.user.id,
          userEmail: session.user.email ?? undefined,
          userName:
            (typeof metaName === "string" && metaName) ||
            (sameUser ? prev.userName : undefined) ||
            session.user.email?.split("@")[0],
          userAvatarUrl:
            (typeof metaAvatar === "string" && metaAvatar) ||
            (sameUser ? prev.userAvatarUrl : undefined),
          tier: sameUser ? prev.tier : "free",
          comfortProfile: sameUser ? prev.comfortProfile : {},
          systemSpecs: sameUser ? prev.systemSpecs : {},
          happyNumberResult: sameUser ? prev.happyNumberResult : null,
          mechanicalAnalysis: sameUser ? prev.mechanicalAnalysis : null,
          hasCompletedComfortProfile: sameUser ? prev.hasCompletedComfortProfile : false,
          hasCompletedSystemSpecs: sameUser ? prev.hasCompletedSystemSpecs : false,
        }
      })
    }

    const handleSession = async (session: SessionLike | null) => {
      if (cancelled || resolvedInitial) return
      resolvedInitial = true
      if (!session) {
        setUnauthenticated()
        return
      }
      // 1. Unblock the UI synchronously.
      flipToAuthenticatedOptimistic(session)
      // 2. Enrich with DB data. If this hangs or throws, the user is
      //    already on the dashboard and can still navigate.
      try {
        await hydrateFromSession(session)
      } catch (err) {
        console.error("[v0] Error enriching profile data:", err)
      }
    }

    // 1. Kick off an explicit session read immediately. With @supabase/ssr
    //    the INITIAL_SESSION event can take hundreds of ms to fire while
    //    cookies are restored, which previously left users stranded on
    //    the "Loading..." screen. Reading getSession() directly gives us
    //    a deterministic first transition.
    console.log("[v0] auth init: calling getSession()")
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        console.log("[v0] auth init: getSession resolved, hasSession:", !!data.session)
        handleSession(data.session as SessionLike | null)
      })
      .catch((err) => {
        console.error("[v0] auth init: getSession failed:", err)
        if (!cancelled && !resolvedInitial) {
          resolvedInitial = true
          setUnauthenticated()
        }
      })

    // 2. Hard safety net — if neither getSession nor the listener has
    //    resolved within 2s (network hiccup, DB stall, zombie lock, etc.),
    //    assume the user is unauthenticated so we never leave them staring
    //    at a spinner. This is a defensive fallback, not the primary path.
    //    2 seconds is fast enough that users barely notice, but long enough
    //    that a healthy getSession() on a slow connection still wins.
    const safetyTimer = setTimeout(() => {
      if (!cancelled && !resolvedInitial) {
        console.warn("[v0] auth init: stalled > 2s, falling back to unauthenticated")
        resolvedInitial = true
        setUnauthenticated()
      }
    }, 2000)

    // 3. Subscribe for subsequent auth changes. Supabase fires several
    //    different event types here; we need to handle each one
    //    correctly, NOT treat them all the same:
    //
    //    - INITIAL_SESSION: first event on subscribe. Delegated to
    //      handleSession, which coordinates with the getSession
    //      bootstrap above via resolvedInitial.
    //    - SIGNED_IN: user just logged in. Full re-hydration required
    //      (new identity, might be a different user than before).
    //    - SIGNED_OUT: user logged out. Clear state.
    //    - USER_UPDATED: user's profile on Supabase changed (email,
    //      password, metadata). Full re-hydration is appropriate.
    //    - TOKEN_REFRESHED: JWT rotation, fires every ~hour. The user
    //      is the SAME user with the SAME profile — only the access
    //      token changed. We MUST NOT re-hydrate here. Every token
    //      rotation that coincides with a transient DB error would
    //      hit the error-fallback branch and clobber paid users back
    //      to "free". That is exactly the "rollback on refresh" bug.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!resolvedInitial || event === "INITIAL_SESSION") {
        // Initial bootstrap — delegate.
        await handleSession(session as SessionLike | null)
        return
      }

      if (event === "SIGNED_OUT") {
        setUnauthenticated()
        return
      }

      if (event === "TOKEN_REFRESHED") {
        // JWT rotated but the user didn't change. Do nothing — keep
        // all existing profile state. Re-hydrating here is what caused
        // paid accounts to silently downgrade to free on any transient
        // read failure during the hourly rotation.
        return
      }

      if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        if (!session) {
          setUnauthenticated()
          return
        }
        flipToAuthenticatedOptimistic(session as SessionLike)
        try {
          await hydrateFromSession(session as SessionLike)
        } catch (err) {
          console.error("[v0] Error enriching profile data:", err)
        }
        return
      }

      // PASSWORD_RECOVERY, MFA_CHALLENGE_VERIFIED, etc. — no state
      // change needed on our side.
    })

    return () => {
      cancelled = true
      clearTimeout(safetyTimer)
      subscription?.unsubscribe()
    }
  }, [])

  // Persist to localStorage on changes
  const persist = useCallback((newState: UserProfileState) => {
    try {
      // Don't persist calculated values, auth state, or demo/test modes
      const { happyNumberResult, mechanicalAnalysis, authState, isAuthenticated, isDemo, isTestMode, ...toPersist } = newState
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toPersist))
    } catch {
      // localStorage not available
    }
  }, [])

  const setTier = useCallback((tier: UserTier) => {
    setState((prev) => {
      const newState = { ...prev, tier }
      persist(newState)
      return newState
    })
  }, [persist])

  const logout = useCallback(async () => {
    // Sign-out is tricky because several async things can race each
    // other and strand the user in an inconsistent "signed out but
    // still looks logged in" state:
    //
    //   1. A hydrateFromSession() call from an earlier auth event may
    //      still be in flight; when its DB queries finally resolve it
    //      calls setState({ isAuthenticated: true, ... }), overwriting
    //      any "unauthenticated" state we just set.
    //   2. The supabase.auth.onAuthStateChange listener re-fires on
    //      SIGNED_OUT and could, under the wrong ordering, try to
    //      re-hydrate from a stale session cookie.
    //   3. The module-scoped `cachedClient` retains internal state
    //      (realtime channels, auth listeners) that don't fully clean
    //      up on signOut().
    //
    // The bulletproof fix is a hard window.location navigation after
    // signOut completes. This tears down the entire React tree (so
    // any pending hydrate promises are thrown away), forces the
    // Next.js middleware to re-read cookies on a fresh request (so
    // the now-cleared session is respected server-side), and lands
    // the user on AuthLanding as a clean first render. This mirrors
    // the pattern used by the admin sign-out path in
    // components/admin/admin-sidebar.tsx.
    try {
      // 1. Clear our persisted profile snapshot up-front so even if
      //    signOut() throws we've still nuked local state.
      localStorage.removeItem(STORAGE_KEY)

      // 2. Belt-and-braces: manually expire every Supabase auth cookie
      //    on document.cookie. We do this BEFORE calling signOut()
      //    because signOut() can silently hang on the navigator.locks
      //    zombie-lock issue in @supabase/ssr — and if the cookies are
      //    already gone by the time we force-navigate below, the Next.js
      //    middleware on the next request will see no session and
      //    render the auth screen regardless of whether signOut ever
      //    resolved. Supabase cookies are named `sb-<ref>-auth-token`
      //    (and a `.0`, `.1`, etc. fan-out for chunked sessions).
      if (typeof document !== "undefined") {
        const cookies = document.cookie.split(";")
        for (const cookie of cookies) {
          const name = cookie.split("=")[0]?.trim()
          if (name && name.startsWith("sb-")) {
            // Expire on every path/domain combo we might have written.
            document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/;`
            document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=${window.location.hostname};`
          }
        }
      }

      // 3. Best-effort server sign-out, but RACE it against a 1.5s
      //    timeout. The known navigator.locks zombie-lock bug in
      //    @supabase/ssr can cause auth.signOut() to hang forever on
      //    an `await`, which would strand us before the `finally`
      //    block runs. With the race, we ALWAYS proceed to the hard
      //    navigation — the cookies are already cleared above, so
      //    the redirect lands on a clean auth screen either way.
      const supabase = createClient()
      const signOutPromise = supabase.auth
        .signOut()
        .catch((err: unknown) => {
          console.warn("[v0] supabase.signOut rejected, continuing:", err)
        })
      const timeoutPromise = new Promise<void>((resolve) => {
        setTimeout(() => {
          console.warn("[v0] supabase.signOut timed out after 1.5s, continuing")
          resolve()
        }, 1500)
      })
      await Promise.race([signOutPromise, timeoutPromise])
    } catch (error) {
      console.error("[v0] Error logging out:", error)
    } finally {
      // 4. Hard navigation — the only reliable way to guarantee we
      //    land on the auth screen regardless of in-flight promises,
      //    hung locks, or cached React state.
      if (typeof window !== "undefined") {
        window.location.href = "/"
      }
    }
  }, [])

  // Enter Demo Mode - no auth, toggleable tiers, pre-populated demo fixture
  // so every page renders a fully alive experience instead of blank placeholders.
  const enterDemoMode = useCallback(() => {
    setState(buildDemoState("free"))
  }, [])

  // Enter Test Mode - bypassed auth, full VIP access, blank slate
  const enterTestMode = useCallback(() => {
    setState({
      ...defaultState,
      authState: "test",
      isDemo: false,
      isTestMode: true,
      isAuthenticated: true,
      tier: "paid",
      userName: "Test User",
      userEmail: "test@elevateks.com",
    })
  }, [])

  // Exit Demo or Test Mode - return to unauthenticated state
  const exitDemoOrTestMode = useCallback(() => {
    setState({
      ...defaultState,
      authState: "unauthenticated",
      isDemo: false,
      isTestMode: false,
      isAuthenticated: false,
    })
  }, [])

  const setUserData = useCallback((data: { userName?: string; userEmail?: string }) => {
    setState((prev) => {
      const newState = { ...prev, userName: data.userName, userEmail: data.userEmail }
      persist(newState)
      return newState
    })
  }, [persist])

  // Update local state only — persistence happens explicitly via saveComfortProfileToDb.
  // (Previously this fired a silent Supabase write on every slider tick that failed
  // due to wrong column names, so nothing was actually being saved.)
  const updateComfortProfile = useCallback((updates: Partial<ComfortProfile>) => {
    setState((prev) => {
      const comfortProfile = { ...prev.comfortProfile, ...updates }
      const happyNumberResult = calculateHappyNumber(comfortProfile)
      const hasCompletedComfortProfile = happyNumberResult !== null

      const newState = {
        ...prev,
        comfortProfile,
        happyNumberResult,
        hasCompletedComfortProfile,
      }
      persist(newState)
      return newState
    })
  }, [persist])

  // Explicit persistence for the Save button on the Comfort Profile tab
  const saveComfortProfileToDb = useCallback(async () => {
    if (!state.isAuthenticated || state.isDemo || state.isTestMode) {
      return { success: false as const, error: "Not authenticated" }
    }
    const p = state.comfortProfile
    return saveComfortProfile({
      preferredTemp: p.preferredTemp,
      preferredHumidity: p.preferredHumidity,
      healthFlags: (p.healthFlags as string[] | undefined) ?? [],
      ageGroup: p.ageGroup ?? null,
      activityLevel: p.activityLevel ?? null,
      happyNumber: state.happyNumberResult?.score ?? null,
    })
  }, [state.isAuthenticated, state.isDemo, state.isTestMode, state.comfortProfile, state.happyNumberResult])

  const clearComfortProfile = useCallback(() => {
    setState((prev) => {
      const newState = {
        ...prev,
        comfortProfile: {},
        happyNumberResult: null,
        hasCompletedComfortProfile: false,
      }
      persist(newState)
      return newState
    })
  }, [persist])

  // Update local state only — persistence happens explicitly via saveSystemSpecsToDb.
  const updateSystemSpecs = useCallback((updates: Partial<SystemSpecs>) => {
    setState((prev) => {
      const systemSpecs = { ...prev.systemSpecs, ...updates }
      const mechanicalAnalysis = calculateMechanicalAnalysis(systemSpecs)
      const hasCompletedSystemSpecs = mechanicalAnalysis !== null

      const newState = {
        ...prev,
        systemSpecs,
        mechanicalAnalysis,
        hasCompletedSystemSpecs,
      }
      persist(newState)
      return newState
    })
  }, [persist])

  // Explicit persistence for the Save button on the System Specs tab
  const saveSystemSpecsToDb = useCallback(async () => {
    if (!state.isAuthenticated || state.isDemo || state.isTestMode) {
      return { success: false as const, error: "Not authenticated" }
    }
    const s = state.systemSpecs
    return saveSystemSpecs({
      systemType: s.systemType ?? null,
      tonnage: s.tonnage ?? null,
      seer2: s.seer2Rating ?? null,
      hspf2: s.hspf2Rating ?? null,
      afue: s.afueRating ?? null,
      systemAge: s.systemAge ?? null,
      cfm: s.cfm ?? null,
      staticPressure: s.staticPressure ?? null,
      supplyTemp: s.supplyTemp ?? null,
      returnTemp: s.returnTemp ?? null,
      supplyHumidity: s.supplyHumidity ?? null,
      returnHumidity: s.returnHumidity ?? null,
      filterType: s.filterType ?? null,
    })
  }, [state.isAuthenticated, state.isDemo, state.isTestMode, state.systemSpecs])

  const clearSystemSpecs = useCallback(() => {
    setState((prev) => {
      const newState = {
        ...prev,
        systemSpecs: {},
        mechanicalAnalysis: null,
        hasCompletedSystemSpecs: false,
      }
      persist(newState)
      return newState
    })
  }, [persist])

  const setContactInfo = useCallback((phone?: string, email?: string) => {
    setState((prev) => {
      const newState = { ...prev, phone, email }
      persist(newState)
      return newState
    })
  }, [persist])

  // Allow the Settings page to immediately reflect display changes (name, avatar)
  // after a successful server-side save. The DB is the source of truth; this just
  // keeps the UI in sync without forcing a full page reload.
  const setUserProfile = useCallback(
    (updates: { userName?: string; userAvatarUrl?: string | null }) => {
      setState((prev) => {
        const newState = {
          ...prev,
          ...(updates.userName !== undefined ? { userName: updates.userName } : {}),
          ...(updates.userAvatarUrl !== undefined
            ? { userAvatarUrl: updates.userAvatarUrl ?? undefined }
            : {}),
        }
        persist(newState)
        return newState
      })
    },
    [persist],
  )

  // Update local AI preferences state — persistence is explicit via saveAIPreferencesToDb
  const updateAIPreferences = useCallback(
    (updates: Partial<AIPreferences>) => {
      setState((prev) => {
        const newState = {
          ...prev,
          aiPreferences: { ...prev.aiPreferences, ...updates },
        }
        persist(newState)
        return newState
      })
    },
    [persist],
  )

  // Persist AI preferences to the users table
  const saveAIPreferencesToDb = useCallback(async () => {
    if (!state.isAuthenticated || state.isDemo || state.isTestMode) {
      return { success: false as const, error: "Not authenticated" }
    }
    return saveAIPreferences({
      responseLength: state.aiPreferences.responseLength,
      responseTone: state.aiPreferences.responseTone,
    })
  }, [state.isAuthenticated, state.isDemo, state.isTestMode, state.aiPreferences])

  // ------------- Notification preferences (Settings -> Notifications) -------------
  const updateNotificationPreferences = useCallback(
    (updates: Partial<NotificationPreferences>) => {
      setState((prev) => {
        const newState = {
          ...prev,
          notificationPreferences: { ...prev.notificationPreferences, ...updates },
        }
        persist(newState)
        return newState
      })
    },
    [persist],
  )

  const saveNotificationPreferencesToDb = useCallback(async () => {
    if (!state.isAuthenticated || state.isDemo || state.isTestMode) {
      return { success: false as const, error: "Not authenticated" }
    }
    return saveNotificationPreferences(state.notificationPreferences)
  }, [
    state.isAuthenticated,
    state.isDemo,
    state.isTestMode,
    state.notificationPreferences,
  ])

  // ------------- Utility preferences (Peak Dodger, etc.) -------------
  const updateUtilityPreferences = useCallback(
    (updates: Partial<UtilityPreferences>) => {
      setState((prev) => {
        const newState = {
          ...prev,
          utilityPreferences: { ...prev.utilityPreferences, ...updates },
        }
        persist(newState)
        return newState
      })
    },
    [persist],
  )

  const saveUtilityPreferencesToDb = useCallback(async () => {
    if (!state.isAuthenticated || state.isDemo || state.isTestMode) {
      return { success: false as const, error: "Not authenticated" }
    }
    return saveUtilityPreferences(state.utilityPreferences)
  }, [
    state.isAuthenticated,
    state.isDemo,
    state.isTestMode,
    state.utilityPreferences,
  ])

  const resetProfile = useCallback(() => {
    setState(defaultState)
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      // localStorage not available
    }
  }, [])

  return (
    <UserProfileContext.Provider
      value={{
        ...state,
        setTier,
        logout,
        enterDemoMode,
        enterTestMode,
        exitDemoOrTestMode,
        setUserData,
        updateComfortProfile,
        clearComfortProfile,
        saveComfortProfileToDb,
        updateSystemSpecs,
        clearSystemSpecs,
        saveSystemSpecsToDb,
        setContactInfo,
        setUserProfile,
        updateAIPreferences,
        saveAIPreferencesToDb,
        updateNotificationPreferences,
        saveNotificationPreferencesToDb,
        updateUtilityPreferences,
        saveUtilityPreferencesToDb,
        resetProfile,
      }}
    >
      {children}
    </UserProfileContext.Provider>
  )
}

export function useUserProfile() {
  const context = useContext(UserProfileContext)
  if (!context) {
    throw new Error("useUserProfile must be used within UserProfileProvider")
  }
  return context
}

/**
 * Hook to check if the Happy Number should display real data or empty state.
 * Returns true if we have a valid calculated Happy Number.
 */
export function useHasValidHappyNumber(): boolean {
  const { happyNumberResult } = useUserProfile()
  return happyNumberResult !== null
}

/**
 * Hook to check if system specs are complete enough for mechanical analysis.
 */
export function useHasValidSystemSpecs(): boolean {
  const { mechanicalAnalysis } = useUserProfile()
  return mechanicalAnalysis !== null
}
