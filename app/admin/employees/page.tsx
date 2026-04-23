/**
 * /admin/employees — Phase 4 Employee Access route.
 *
 * Phase 4 scope: CRUD the employees + employee_permissions tables.
 * Permission enforcement is deferred to Phase 5 — today's only gate is
 * still admin-guard.ts (users.role='admin').
 */

import { Suspense } from "react"
import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { EmployeeManagementPage } from "@/components/admin/employee-management-page"

export const dynamic = "force-dynamic"

export default async function AdminEmployeesPage() {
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
          Loading employees…
        </div>
      }
    >
      <EmployeeManagementPage />
    </Suspense>
  )
}
