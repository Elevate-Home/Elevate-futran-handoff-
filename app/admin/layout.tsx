import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { AdminShell } from "@/components/admin/admin-shell"

/**
 * Shared chrome for every /admin/* route.
 *
 * First trust boundary: runs `requireAdmin()` on every navigation so the
 * whole tree is gated on admin tier. Individual page.tsx files re-run
 * the same guard inside their server actions — layouts and pages cache
 * independently, so we never want the layout to be the ONLY check.
 *
 * We also resolve the admin identity details (display name, avatar) here
 * so the sidebar + header get them via props rather than each component
 * doing its own fetch. One lookup per navigation, not three.
 */
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  let ctx: Awaited<ReturnType<typeof requireAdmin>>
  try {
    ctx = await requireAdmin()
  } catch (err) {
    if (err instanceof AdminGateError) redirect("/")
    throw err
  }

  // Identity lookup for the sidebar footer. The admin client was already
  // built inside requireAdmin(); we can reuse it.
  const { data: profile } = await ctx.admin
    .from("users")
    .select("full_name, avatar_url")
    .eq("id", ctx.userId)
    .maybeSingle()

  // Open-issues badge = error_logs in the last 7 days. Cheap head-count
  // query, shared with the dashboard stats action.
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
  const { count: openIssuesCount } = await ctx.admin
    .from("error_logs")
    .select("id", { count: "exact", head: true })
    .gte("created_at", sevenDaysAgo)

  return (
    <AdminShell
      adminName={(profile?.full_name as string | null) ?? null}
      adminEmail={ctx.userEmail}
      adminAvatarUrl={(profile?.avatar_url as string | null) ?? null}
      env={process.env.VERCEL_ENV ?? null}
      openIssuesCount={openIssuesCount ?? 0}
    >
      {children}
    </AdminShell>
  )
}

// Prevent any residual caching of the layout — the admin gate MUST run
// fresh on every request because session state changes affect access.
export const dynamic = "force-dynamic"
