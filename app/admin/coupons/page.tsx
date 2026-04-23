/**
 * /admin/coupons — Phase 3 Coupons & Promotions route.
 *
 * Same shell contract as /admin/store and /admin/preorders: layout
 * already gates the whole /admin tree, but we re-call requireAdmin()
 * here as defense in depth.
 */

import { Suspense } from "react"
import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { CouponsManagementPage } from "@/components/admin/coupons-management-page"

export const dynamic = "force-dynamic"

export default async function AdminCouponsPage() {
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
          Loading coupons...
        </div>
      }
    >
      <CouponsManagementPage />
    </Suspense>
  )
}
