"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { ArrowLeftRight, LogOut, User2 } from "lucide-react"
import { getActiveTechNavItem } from "@/lib/tech/nav"
import { TechBottomNav } from "./tech-bottom-nav"

/**
 * Mobile-first chrome for every /tech/* route.
 *
 * Layout model:
 *   - Compact top bar: page title + signed-in identity.
 *   - Scrolling main region between top bar and bottom nav.
 *   - Fixed bottom nav at the very bottom, safe-area padded for
 *     iOS home indicator.
 *
 * Design intent:
 *   - Higher surface contrast than /admin — the app needs to stay
 *     legible in sunlight and one-handed use. We bias toward
 *     --card backgrounds and keep touch targets ≥ 44px.
 *   - Deliberately NOT the sandbox dark-gold theme — that's
 *     deferred to 7.5. This keeps the EHA gold accent consistent
 *     across admin and tech surfaces so an admin popping into
 *     the tech app doesn't feel disoriented.
 */
export function TechAppShell({
  children,
  identityName,
  identityEmail,
  isAdminOverride,
}: {
  children: React.ReactNode
  identityName: string | null
  identityEmail: string | null
  /**
   * True when the viewer reached /tech by virtue of being a platform
   * admin (tier='admin') rather than an employee with a 'tech'
   * permission. Admins see a subtle pill in the header so they don't
   * mistake this view for the normal tech experience during QA.
   */
  isAdminOverride: boolean
}) {
  const pathname = usePathname()
  const active = getActiveTechNavItem(pathname ?? "/tech")
  const title = active?.label ?? "Tech"
  const subtitle = active?.subtitle ?? ""

  return (
    // Phase 7.5: `.tech-field` scopes the dark field-visibility
    // token overrides in app/tech/tech-field-theme.css to the /tech
    // tree only. Admin + customer surfaces are unaffected.
    <div className="tech-field flex min-h-screen flex-col bg-background text-foreground">
      {/* Top bar. Sticky so scroll position is independent per page but
          identity + title are always visible. */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-base font-semibold leading-none tracking-tight text-foreground">
              {title}
            </h1>
            {isAdminOverride ? (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-primary"
                title="You are viewing the tech app via admin override."
              >
                <ArrowLeftRight size={10} aria-hidden="true" />
                Admin view
              </span>
            ) : null}
          </div>
          {subtitle ? (
            <p className="mt-0.5 truncate text-[11px] leading-snug text-muted-foreground">
              {subtitle}
            </p>
          ) : null}
        </div>

        <IdentityChip
          name={identityName}
          email={identityEmail}
          isAdminOverride={isAdminOverride}
        />
      </header>

      {/* Main. pb-24 leaves room for the fixed bottom nav (nav is
          ~64px + safe-area); on desktop we let the page breathe more. */}
      <main className="flex-1 overflow-x-hidden pb-24 md:pb-28">
        {children}
      </main>

      <TechBottomNav />
    </div>
  )
}

/**
 * Right-aligned identity chip. Clicking goes to /account where the
 * user can sign out — matches the pattern from the customer-facing
 * nav rather than reinventing a tech-only sign-out route.
 */
function IdentityChip({
  name,
  email,
  isAdminOverride,
}: {
  name: string | null
  email: string | null
  isAdminOverride: boolean
}) {
  const primary = name || email || "Signed in"
  // Admins popping over from /admin get an "Exit to admin" link;
  // regular techs just see the account link.
  return (
    <div className="flex items-center gap-1.5">
      {isAdminOverride ? (
        <Link
          href="/admin"
          className="hidden items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted sm:inline-flex"
          aria-label="Return to admin"
        >
          <LogOut size={12} aria-hidden="true" />
          Exit
        </Link>
      ) : null}
      <Link
        href="/account"
        className="flex min-h-[44px] items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
        aria-label={`Account: ${primary}`}
      >
        <User2 size={14} aria-hidden="true" />
        <span className="hidden max-w-[12ch] truncate sm:inline">
          {primary}
        </span>
      </Link>
    </div>
  )
}
