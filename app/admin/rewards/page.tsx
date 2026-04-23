/**
 * /admin/rewards — Rewards Manager route.
 *
 * Unified control center for the Elevate credits economy:
 * program rules, achievements, loyalty tiers, credits store,
 * and manual ledger / redemption queue.
 *
 * ARCHITECTURAL INVARIANT: users.tier ("free"|"vip") is the Access Tier.
 * Loyalty Rank (bronze/silver/gold/platinum) is a separate gamification
 * layer. This section manages Loyalty Rank only — never Access Tier.
 */

import { Suspense } from "react"
import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { RewardsManagementPage } from "@/components/admin/rewards-management-page"

export const dynamic = "force-dynamic"

export default async function AdminRewardsPage() {
  try {
    await requireAdmin()
  } catch (err) {
    if (err instanceof AdminGateError) {
      redirect(err.code === "UNAUTHENTICATED" ? "/auth" : "/")
    }
    throw err
  }

  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center rounded-xl border border-border bg-background/50 p-12 text-xs text-muted-foreground">
          Loading Rewards Manager...
        </div>
      }
    >
      <RewardsManagementPage />
    </Suspense>
  )
}
