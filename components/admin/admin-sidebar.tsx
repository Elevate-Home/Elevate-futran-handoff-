"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { ADMIN_NAV, type AdminNavItem } from "@/lib/admin/nav"
import { ShieldCheck, LogOut, Lock, FileText } from "lucide-react"

type Props = {
  /** Admin's display name. Falls back to the email if null. */
  adminName: string | null
  /** Admin's email — always shown under the name. */
  adminEmail: string | null
  /** Avatar URL — falls back to a text-initial. */
  adminAvatarUrl: string | null
}

/**
 * Desktop-only persistent left-hand nav for every /admin/* route.
 *
 * Hidden below the md breakpoint — mobile users get the same nav via
 * `AdminMobileNav` (a Sheet triggered from the header's hamburger button).
 * Both surfaces compose the same `AdminSidebarContent` so there's a
 * single source of truth for the nav body.
 */
export function AdminSidebar(props: Props) {
  return (
    <aside
      className="hidden md:flex md:w-60 lg:w-64 shrink-0 flex-col border-r border-border/60 bg-card/40 backdrop-blur-md sticky top-0 h-screen"
      aria-label="Admin navigation"
    >
      <AdminSidebarContent {...props} />
    </aside>
  )
}

/**
 * The actual nav body — brand header + scrolling nav list + footer.
 *
 * Exported so the mobile drawer (`AdminMobileNav`) can render identical
 * content inside a Sheet without duplicating markup. Does NOT include
 * the outer `<aside>` wrapper; callers supply their own container so
 * the visual shape (fixed sidebar vs. modal drawer) can differ.
 */
export function AdminSidebarContent({
  adminName,
  adminEmail,
  adminAvatarUrl,
  onNavigate,
}: Props & {
  /**
   * Called when an implemented nav link is clicked. Mobile drawer passes
   * a close handler so the sheet auto-dismisses on navigation.
   */
  onNavigate?: () => void
}) {
  const pathname = usePathname()

  const initial =
    (adminName?.trim()?.[0] ?? adminEmail?.trim()?.[0] ?? "A").toUpperCase()

  return (
    <>
      {/* Brand */}
      <div className="px-5 py-5 border-b border-border/60 flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-primary/15 flex items-center justify-center shrink-0">
          <ShieldCheck size={18} className="text-primary" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-bold text-foreground leading-tight truncate">
            Elevate Admin
          </div>
          <div className="text-[11px] text-muted-foreground truncate">
            Console v2
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 flex flex-col gap-0.5">
        {ADMIN_NAV.map((item) => (
          <NavRow
            key={item.href}
            item={item}
            pathname={pathname}
            onNavigate={onNavigate}
          />
        ))}
      </nav>

      {/* Footer: admin identity + quick links + sign out */}
      <div className="border-t border-border/60 px-3 py-3 flex flex-col gap-1">
        <div className="flex items-center gap-3 px-2 py-2 rounded-lg">
          <div className="w-9 h-9 rounded-full bg-primary/15 flex items-center justify-center shrink-0 overflow-hidden">
            {adminAvatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={adminAvatarUrl || "/placeholder.svg"}
                alt=""
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-xs font-bold text-primary">{initial}</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-foreground truncate">
              {adminName || "Admin"}
            </div>
            <div className="text-[10px] text-muted-foreground truncate">
              {adminEmail || "—"}
            </div>
          </div>
          <span className="text-[9px] font-bold uppercase tracking-wider text-primary bg-primary/15 px-1.5 py-0.5 rounded">
            Admin
          </span>
        </div>

        <WalkthroughLink />
        <SignOutRow />
      </div>
    </>
  )
}

/**
 * Static link to the admin walkthrough bundled at
 * `/public/admin-walkthrough.txt`. `target="_blank"` + `rel="noopener"`
 * so admins can keep it open in a side tab while working. The `download`
 * attribute hints the browser to save-as rather than render inline —
 * browsers that don't honor it still open the plain-text file, which
 * is equivalent for a .txt.
 */
function WalkthroughLink() {
  return (
    <a
      href="/admin-walkthrough.txt"
      target="_blank"
      rel="noopener noreferrer"
      download="admin-walkthrough.txt"
      className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors"
    >
      <FileText size={13} className="shrink-0" />
      <span className="truncate">Admin walkthrough</span>
    </a>
  )
}

function NavRow({
  item,
  pathname,
  onNavigate,
}: {
  item: AdminNavItem
  pathname: string
  onNavigate?: () => void
}) {
  const Icon = item.icon
  const isActive =
    pathname === item.href ||
    (item.href !== "/admin" && pathname.startsWith(item.href + "/"))

  if (!item.implemented) {
    return (
      <div
        aria-disabled="true"
        className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-muted-foreground/60 cursor-not-allowed select-none"
        title={`${item.label} — available in Phase 2`}
      >
        <Icon size={15} className="shrink-0 opacity-60" />
        <span className="flex-1 truncate">{item.label}</span>
        <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground/70 bg-secondary/60 px-1.5 py-0.5 rounded inline-flex items-center gap-0.5">
          <Lock size={8} />
          Phase 2
        </span>
      </div>
    )
  }

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
        isActive
          ? "bg-primary/15 text-primary"
          : "text-muted-foreground hover:text-foreground hover:bg-secondary/50"
      }`}
      aria-current={isActive ? "page" : undefined}
    >
      <Icon size={15} className="shrink-0" />
      <span className="flex-1 truncate">{item.label}</span>
    </Link>
  )
}

function SignOutRow() {
  const [pending, setPending] = useState(false)

  async function handleSignOut() {
    setPending(true)
    const supabase = createClient()
    await supabase.auth.signOut()
    window.location.href = "/"
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={pending}
      className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[11px] font-medium text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-60 text-left"
    >
      <LogOut size={13} className="shrink-0" />
      <span className="truncate">{pending ? "Signing out…" : "Sign Out"}</span>
    </button>
  )
}
