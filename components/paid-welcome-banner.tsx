"use client"

import { useEffect, useRef, useState } from "react"
import {
  Sparkles,
  Heart,
  BarChart3,
  Calendar,
  X,
  ArrowRight,
  type LucideIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { useUserProfile } from "@/lib/user-profile-context"
import { isPaidTier } from "@/lib/tier-label"
import { recordPaidWelcomeView } from "@/app/actions/welcome-views"
import { getPaidWelcomeBannerForUser } from "@/app/actions/public-content"

/**
 * Celebratory welcome banner shown to freshly-paid accounts on the
 * VIP dashboard. Shown for the first two authenticated sessions then
 * silenced forever. Dismissing with X hides the banner for the rest
 * of the current page load but does NOT count as a session -- that
 * way a user can clear it from their view without "burning" one of
 * their two appearances.
 *
 * Session counting lives in public.users.paid_welcome_views:
 *   - activatePaidAccount + the Stripe webhook (upgrade path) set it
 *     to 0 the moment the user becomes paid.
 *   - recordPaidWelcomeView() bumps it by one on each fresh session,
 *     capped at 2. Once viewsBefore >= 2 the banner renders nothing.
 *
 * Phase 4 content wiring:
 *   - Copy + CTA list are sourced from content_blocks
 *     (type='banner', slug='paid_welcome_greeting') via
 *     getPublicContentBlock(). If the row is still in draft (seeded
 *     that way in 022) or the network read fails, we fall back to
 *     the hardcoded copy below so the banner never goes blank.
 *   - An admin can flip the row to 'live' in /admin/content to take
 *     over without a deploy. target_tier='paid' is still hidden at
 *     the RLS layer — the server action wrapping getLiveContentBlock
 *     does the tier check (see app/actions/public-content.ts).
 */
interface PaidWelcomeBannerProps {
  onNavigate: (page: string) => void
}

// Hardcoded fallback mirrors the original copy. This also runs during
// SSR / first paint so we don't flash empty state before the content
// block arrives from the server action.
const FALLBACK_EYEBROW = "Welcome to VIP"
const FALLBACK_HEADLINE =
  "You're in. Let's set up your comfort profile."
const FALLBACK_SUBHEAD =
  "A few quick steps unlock everything Elevate VIP can do for your home."

type CtaAction = {
  icon: LucideIcon
  label: string
  sub: string
  page: string
}

const FALLBACK_ACTIONS: CtaAction[] = [
  {
    icon: Heart,
    label: "Find your Happy Number",
    sub: "Your personal comfort fingerprint",
    page: "my-system",
  },
  {
    icon: BarChart3,
    label: "Log your system specs",
    sub: "Unlock efficiency + insights",
    page: "my-system",
  },
  {
    icon: Calendar,
    label: "Book your install",
    sub: "Priority VIP scheduling",
    page: "schedule",
  },
]

// Map a payload `icon` string into a Lucide component. Unknown icons
// fall back to Sparkles so a typo in the admin UI doesn't crash.
const ICON_BY_NAME: Record<string, LucideIcon> = {
  heart: Heart,
  "bar-chart": BarChart3,
  calendar: Calendar,
  sparkles: Sparkles,
}

type BannerContent = {
  eyebrow: string
  headline: string
  subhead: string
  actions: CtaAction[]
}

function normalizeBannerPayload(
  payload: Record<string, unknown> | null,
): BannerContent {
  if (!payload) {
    return {
      eyebrow: FALLBACK_EYEBROW,
      headline: FALLBACK_HEADLINE,
      subhead: FALLBACK_SUBHEAD,
      actions: FALLBACK_ACTIONS,
    }
  }
  const rawActions = Array.isArray(payload.cta_actions) ? payload.cta_actions : []
  const actions: CtaAction[] = rawActions
    .map((raw) => {
      if (!raw || typeof raw !== "object") return null
      const a = raw as Record<string, unknown>
      const label = typeof a.label === "string" ? a.label : ""
      if (!label) return null
      return {
        icon: ICON_BY_NAME[(a.icon as string) ?? "sparkles"] ?? Sparkles,
        label,
        sub: typeof a.sub === "string" ? a.sub : "",
        page: typeof a.page === "string" ? a.page : "my-system",
      }
    })
    .filter((v): v is CtaAction => v !== null)

  return {
    eyebrow:
      typeof payload.eyebrow === "string" && payload.eyebrow
        ? payload.eyebrow
        : FALLBACK_EYEBROW,
    headline:
      typeof payload.headline === "string" && payload.headline
        ? payload.headline
        : FALLBACK_HEADLINE,
    subhead:
      typeof payload.subhead === "string" && payload.subhead
        ? payload.subhead
        : FALLBACK_SUBHEAD,
    actions: actions.length > 0 ? actions : FALLBACK_ACTIONS,
  }
}

export function PaidWelcomeBanner({ onNavigate }: PaidWelcomeBannerProps) {
  const { isAuthenticated, isDemo, isTestMode, tier, userName } = useUserProfile()

  // `null` = we haven't decided yet (still querying). The banner
  // doesn't flash in-and-out on load.
  const [shouldShow, setShouldShow] = useState<boolean | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const [content, setContent] = useState<BannerContent>(() =>
    normalizeBannerPayload(null),
  )
  const hasRecordedRef = useRef(false)

  useEffect(() => {
    // Never show in demo / test (both use fake accounts) or for free-tier.
    // 'vip' is the legacy label for paid, so honor it too.
    if (!isAuthenticated || isDemo || isTestMode) {
      setShouldShow(false)
      return
    }
    if (!isPaidTier(tier)) {
      setShouldShow(false)
      return
    }
    // Only record once per mount -- StrictMode would otherwise double-bump.
    if (hasRecordedRef.current) return
    hasRecordedRef.current = true

    let cancelled = false
    ;(async () => {
      const res = await recordPaidWelcomeView()
      if (cancelled) return
      if (!res.ok) {
        // If we couldn't talk to the server, err on the side of not
        // showing -- better to miss a celebration than loop it forever.
        setShouldShow(false)
        return
      }
      setShouldShow((res.viewsBefore ?? 99) < 2)
    })()
    return () => {
      cancelled = true
    }
  }, [isAuthenticated, isDemo, isTestMode, tier])

  // Separate effect: once we've decided to show the banner, try to
  // pull live content. If nothing comes back we stay on fallback copy.
  useEffect(() => {
    if (shouldShow !== true) return
    let cancelled = false
    ;(async () => {
      try {
        // Phase 5: switched from getPublicContentBlock to
        // getPaidWelcomeBannerForUser — which uses the tier-aware
        // helper (lib/content/live-content-for-user.ts). Behavior for
        // a paid user is unchanged; a free user will now correctly
        // receive null instead of a block-that-got-filtered-out.
        const block = await getPaidWelcomeBannerForUser()
        if (cancelled) return
        if (block) setContent(normalizeBannerPayload(block.payload))
      } catch {
        // Silent: fallback copy stays rendered.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [shouldShow])

  if (!shouldShow || dismissed) return null

  const firstName = (userName || "").trim().split(/\s+/)[0] || null
  const personalizedHeadline = firstName
    ? content.headline.replace(
        /^You'?re in\.?/,
        `You're in, ${firstName}.`,
      )
    : content.headline

  return (
    <section
      role="region"
      aria-label={content.eyebrow}
      className={cn(
        // Glowy gradient border -- subtle primary tint on top of the
        // existing card color, no aggressive purples/violets. Matches
        // the existing MetricRing glow vibe.
        "relative overflow-hidden rounded-2xl border border-primary/30",
        "bg-gradient-to-br from-primary/10 via-card to-[var(--elevate-green)]/10",
        "p-5 sm:p-6",
      )}
    >
      {/* Decorative halo -- pure CSS, no raster asset. */}
      <div
        aria-hidden
        className="absolute -top-20 -right-20 w-60 h-60 rounded-full bg-primary/20 blur-3xl pointer-events-none"
      />

      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss welcome message"
        className="absolute top-3 right-3 p-1.5 rounded-lg hover:bg-background/60 transition-colors text-muted-foreground"
      >
        <X size={16} />
      </button>

      <div className="relative flex items-start gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center shrink-0">
          <Sparkles size={18} className="text-primary" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-wider text-primary uppercase mb-0.5">
            {content.eyebrow}
          </p>
          <h2 className="text-lg sm:text-xl font-bold text-foreground leading-tight text-balance">
            {personalizedHeadline}
          </h2>
          <p className="text-sm text-muted-foreground mt-1 leading-relaxed text-pretty">
            {content.subhead}
          </p>
        </div>
      </div>

      <div className="relative grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {content.actions.map((action) => {
          const Icon = action.icon
          return (
            <button
              key={action.label}
              type="button"
              onClick={() => onNavigate(action.page)}
              className={cn(
                "group text-left rounded-xl border border-border/60 bg-background/60 backdrop-blur-sm",
                "px-4 py-3 transition-all",
                "hover:border-primary/40 hover:bg-background/90",
                "flex items-center gap-3",
              )}
            >
              <div className="w-9 h-9 rounded-lg bg-secondary flex items-center justify-center shrink-0 group-hover:bg-primary/15 transition-colors">
                <Icon size={16} className="text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-foreground leading-tight truncate">
                  {action.label}
                </div>
                <div className="text-[11px] text-muted-foreground leading-tight truncate">
                  {action.sub}
                </div>
              </div>
              <ArrowRight
                size={14}
                className="text-muted-foreground group-hover:text-primary transition-colors shrink-0"
              />
            </button>
          )
        })}
      </div>
    </section>
  )
}
