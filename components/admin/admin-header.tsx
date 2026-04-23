"use client"

import { usePathname, useRouter } from "next/navigation"
import { useTransition, useState } from "react"
import { getActiveNavItem } from "@/lib/admin/nav"
import { RefreshCw, Bell, Search } from "lucide-react"
import { AdminMobileNav } from "./admin-mobile-nav"

type Props = {
  /** Vercel environment for the badge ("development" | "preview" | "production" | undefined). */
  env: string | null
  /** Unresolved error-log count for the notification bell. */
  openIssuesCount: number
  /** Admin's display initial for the avatar (falls back to 'A'). */
  adminInitial: string
  /**
   * Admin identity forwarded to the mobile nav drawer so its footer
   * shows the same name/email/avatar as the desktop sidebar.
   */
  adminName: string | null
  adminEmail: string | null
  adminAvatarUrl: string | null
}

/**
 * Sticky top bar shared by every /admin/* route.
 *
 * Derives the page title + subtitle from the pathname via `getActiveNavItem`
 * so there's one source of truth (the nav config) for what each section is
 * called. The refresh button calls `router.refresh()` which re-runs the
 * current route's RSC tree, picking up fresh data without a client-side
 * refetch or a full reload.
 *
 * Global search is a visual affordance in Phase 1 — it accepts input but
 * does not yet federate across sections. We'd rather ship a real search
 * backed by real data later than a fake one that returns hard-coded
 * results now.
 */
export function AdminHeader({
  env,
  openIssuesCount,
  adminInitial,
  adminName,
  adminEmail,
  adminAvatarUrl,
}: Props) {
  const pathname = usePathname()
  const router = useRouter()
  const [isRefreshing, startRefresh] = useTransition()
  const [searchQuery, setSearchQuery] = useState("")

  const active = getActiveNavItem(pathname)
  const title = active?.label ?? "Admin"
  const subtitle = active?.subtitle ?? ""

  const envLabel =
    env === "production" ? "Production" : env === "preview" ? "Preview" : "Development"
  const envToneClass =
    env === "production"
      ? "bg-[var(--elevate-green)]/15 text-[var(--elevate-green)] border-[var(--elevate-green)]/30"
      : env === "preview"
        ? "bg-primary/15 text-primary border-primary/30"
        : "bg-secondary text-muted-foreground border-border/60"

  return (
    <header className="sticky top-0 z-20 border-b border-border/60 bg-card/40 backdrop-blur-md">
      <div className="px-4 md:px-6 py-3.5 flex items-center gap-3">
        {/*
          Mobile hamburger — opens the nav drawer. Hidden on md+ where
          the persistent sidebar is already visible. Rendered first so
          it sits on the leading edge of the header row.
        */}
        <AdminMobileNav
          adminName={adminName}
          adminEmail={adminEmail}
          adminAvatarUrl={adminAvatarUrl}
        />

        {/* Title block */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-base md:text-lg font-bold text-foreground leading-tight truncate">
              {title}
            </h1>
            <span
              className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${envToneClass}`}
              title={`Current environment: ${envLabel}`}
            >
              {envLabel}
            </span>
          </div>
          {subtitle && (
            <p className="text-[11px] text-muted-foreground truncate mt-0.5">
              {subtitle}
            </p>
          )}
        </div>

        {/* Global search — visual-only for Phase 1. */}
        <div className="hidden lg:block relative w-64">
          <Search
            size={13}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search admin…"
            aria-label="Search admin console"
            className="w-full pl-8 pr-3 py-2 rounded-lg border border-border/60 bg-background text-xs text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
          />
        </div>

        {/* Refresh */}
        <button
          type="button"
          onClick={() => startRefresh(() => router.refresh())}
          disabled={isRefreshing}
          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-border/60 text-[11px] font-medium text-foreground hover:bg-secondary transition-colors disabled:opacity-50"
          aria-label="Refresh current view"
        >
          <RefreshCw
            size={13}
            className={isRefreshing ? "animate-spin" : ""}
          />
          <span className="hidden sm:inline">Refresh</span>
        </button>

        {/* Notifications bell */}
        <button
          type="button"
          className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-border/60 text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          aria-label={`${openIssuesCount} open support issues`}
          title={`${openIssuesCount} open support issues in the last 7 days`}
        >
          <Bell size={14} />
          {openIssuesCount > 0 && (
            <span
              className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-destructive text-destructive-foreground text-[9px] font-bold flex items-center justify-center"
              aria-hidden="true"
            >
              {openIssuesCount > 99 ? "99+" : openIssuesCount}
            </span>
          )}
        </button>

        {/* Admin avatar */}
        <div
          className="w-9 h-9 rounded-full bg-primary/15 flex items-center justify-center shrink-0"
          aria-hidden="true"
        >
          <span className="text-xs font-bold text-primary">{adminInitial}</span>
        </div>
      </div>
    </header>
  )
}
