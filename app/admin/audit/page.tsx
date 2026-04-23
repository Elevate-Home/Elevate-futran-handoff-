/**
 * /admin/audit — Phase 5 Audit Logs route.
 *
 * Reads the admin_audit_feed VIEW (scripts/026). Re-invokes
 * requireAdmin() at the route level for defense in depth.
 */

import { Suspense } from "react"
import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { AuditManagementPage } from "@/components/admin/audit-management-page"

export const dynamic = "force-dynamic"

export default async function AdminAuditPage() {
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
          Loading audit logs…
        </div>
      }
    >
      <AuditManagementPage />
    </Suspense>
  )
}
