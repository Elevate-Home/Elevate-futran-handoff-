/**
 * /admin/store — Phase 3 IAQ Store Management route.
 *
 * Mirrors the /admin/preorders entry shell: admin layout already runs
 * requireAdmin() for the whole /admin tree, but we call it here too so
 * a direct navigation is also gated (defense in depth; one page, one
 * contract).
 *
 * All interactive state lives in <StoreManagementPage> (client).
 */

import { Suspense } from "react"
import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { StoreManagementPage } from "@/components/admin/store-management-page"

export const dynamic = "force-dynamic"

export default async function AdminStorePage() {
  try {
    await requireAdmin()
  } catch (err) {
    if (err instanceof AdminGateError) {
      redirect(err.code === "UNAUTHENTICATED" ? "/auth" : "/")
    }
    throw err
  }

  // Suspense is required because the client component uses
  // useSearchParams() for ?focus=<slug> deep-linking; Next wants the
  // explicit CSR bail-out boundary even under force-dynamic.
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center rounded-xl border border-border bg-background/50 p-12 text-xs text-muted-foreground">
          Loading products...
        </div>
      }
    >
      <StoreManagementPage />
    </Suspense>
  )
}
