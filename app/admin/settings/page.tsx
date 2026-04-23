import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { SettingsManagementPage } from "@/components/admin/settings-management-page"

/**
 * /admin/settings — global site configuration. Distinct from the
 * customer-profile settings handled by app/actions/settings.ts.
 *
 * Phase 5 narrow scope: admin-only, gated by requireAdmin().
 * Phase 6 may open this to support-role employees with a
 * `settings:view` permission via withSection's currently-stubbed
 * evaluator.
 */
export default async function AdminSettingsPage() {
  try {
    await requireAdmin()
  } catch (err) {
    if (err instanceof AdminGateError) {
      redirect(err.status === 401 ? "/auth" : "/")
    }
    throw err
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <SettingsManagementPage />
    </main>
  )
}
