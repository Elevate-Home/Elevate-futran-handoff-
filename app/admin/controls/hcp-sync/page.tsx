import { Suspense } from "react"
import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { HcpMirrorSyncPage } from "@/components/admin/hcp-mirror-sync-page"

/**
 * /admin/controls/hcp-sync — Phase 6.9 HCP Mirror Sync page.
 *
 * Hosts the mirror backfill runner (inbound) and the writeback
 * dry-run pre-flight (outbound hygiene). Split out from the
 * write-back queue page so each surface has a single responsibility.
 */
export const dynamic = "force-dynamic"

export default async function AdminHcpMirrorSyncPage() {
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
          Loading mirror sync…
        </div>
      }
    >
      <HcpMirrorSyncPage />
    </Suspense>
  )
}
