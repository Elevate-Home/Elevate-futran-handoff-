import { AdminSidebar } from "./admin-sidebar"
import { AdminHeader } from "./admin-header"

type Props = {
  /** Admin identity passed down from the RSC layout. */
  adminName: string | null
  adminEmail: string | null
  adminAvatarUrl: string | null
  /** Vercel environment name for the header badge. */
  env: string | null
  /** Count of open support issues (errors in last 7 days) for the bell badge. */
  openIssuesCount: number
  children: React.ReactNode
}

/**
 * Top-level chrome for every /admin/* route.
 *
 * Renders the persistent sidebar + sticky header and slots the active
 * page into the main region. Intentionally owns NO data — every section
 * fetches its own via its page.tsx. That keeps bundle size per-route
 * minimal and lets each section re-run the admin guard independently.
 *
 * Not marked `"use client"` because it only composes other components;
 * the sidebar and header pull their own client-side hooks (pathname,
 * router) internally.
 */
export function AdminShell({
  adminName,
  adminEmail,
  adminAvatarUrl,
  env,
  openIssuesCount,
  children,
}: Props) {
  const initial =
    (adminName?.trim()?.[0] ?? adminEmail?.trim()?.[0] ?? "A").toUpperCase()

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      <AdminSidebar
        adminName={adminName}
        adminEmail={adminEmail}
        adminAvatarUrl={adminAvatarUrl}
      />
      <div className="flex-1 min-w-0 flex flex-col">
        <AdminHeader
          env={env}
          openIssuesCount={openIssuesCount}
          adminInitial={initial}
          adminName={adminName}
          adminEmail={adminEmail}
          adminAvatarUrl={adminAvatarUrl}
        />
        <main className="flex-1 px-4 md:px-6 py-6 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  )
}
