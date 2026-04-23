import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { getAdminDashboardStats } from "@/app/actions/admin"
import { DashboardOverview } from "@/components/admin/dashboard-overview"

/**
 * /admin — operations dashboard overview.
 *
 * Server component. Guards on entry (belt-and-braces with the layout's
 * guard), then pulls the full dashboard payload in a single server
 * round-trip via getAdminDashboardStats. The client overview component
 * is purely presentational — all numbers are pre-computed server-side.
 */
export default async function AdminDashboardPage() {
  try {
    await requireAdmin()
  } catch (err) {
    if (err instanceof AdminGateError) redirect("/")
    throw err
  }

  const statsRes = await getAdminDashboardStats()

  if (!statsRes.success) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs leading-relaxed text-destructive"
      >
        <div className="font-semibold mb-0.5">Could not load dashboard</div>
        <div className="text-destructive/90 break-words">{statsRes.error}</div>
      </div>
    )
  }

  return <DashboardOverview stats={statsRes.data} />
}
