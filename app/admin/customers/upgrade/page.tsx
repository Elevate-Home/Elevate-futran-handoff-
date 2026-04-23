/**
 * /admin/customers/upgrade — Phase 6 HCP-only upgrade search.
 *
 * Admin-gated page for converting legacy HCP customers into EHA
 * matched preorders. The main /admin/customers surface searches
 * EHA's own preorder + user tables; this surface searches HCP
 * directly and filters out anyone already matched. Result: a list
 * of HCP-only candidates the admin can click "Upgrade to EHA" on.
 */

import { redirect } from "next/navigation"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { HcpUpgradeSearchPage } from "@/components/admin/hcp-upgrade-search-page"

export const dynamic = "force-dynamic"

export default async function AdminCustomersUpgradePage() {
  try {
    await requireAdmin()
  } catch (err) {
    if (err instanceof AdminGateError) {
      redirect(err.code === "UNAUTHENTICATED" ? "/auth" : "/")
    }
    throw err
  }

  return (
    <div className="flex min-h-screen flex-col gap-4 px-4 py-6 md:px-6">
      <Link
        href="/admin/customers"
        className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground transition hover:text-foreground"
      >
        <ArrowLeft size={12} />
        Back to Customer Lookup
      </Link>
      <HcpUpgradeSearchPage />
    </div>
  )
}
