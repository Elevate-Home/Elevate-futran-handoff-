/**
 * /admin/controls — Phase 5 Admin Controls route.
 *
 * Shell mirrors the other admin routes. requireAdmin() is re-invoked
 * here so a direct URL navigation stays gated even if the admin
 * layout guard is ever relaxed.
 */

import { Suspense } from "react"
import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { ControlsManagementPage } from "@/components/admin/controls-management-page"

export const dynamic = "force-dynamic"

export default async function AdminControlsPage() {
  try {
    await requireAdmin()
  } catch (err) {
    if (err instanceof AdminGateError) {
      redirect(err.status === 401 ? "/auth" : "/")
    }
    throw err
  }

  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center rounded-xl border border-border bg-background/50 p-12 text-xs text-muted-foreground">
          Loading controls…
        </div>
      }
    >
      <ControlsManagementPage />
    </Suspense>
  )
}
