import { Suspense } from "react"
import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { HcpWritebackQueuePage } from "@/components/admin/hcp-writeback-queue-page"

/**
 * /admin/controls/hcp-writebacks — Phase 6 HCP write-back queue viewer.
 *
 * Surface for inspecting rows in public.hcp_writeback_queue, retrying
 * failed rows, and cancelling pending ones. The worker that drains
 * this queue shipped in Phase 7A (lib/hcp/writeback.ts::processWritebackBatch);
 * its kill switch and manual-tick controls live at /admin/controls/hcp-sync.
 */
export const dynamic = "force-dynamic"

export default async function AdminHcpWritebacksPage() {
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
          Loading write-back queue…
        </div>
      }
    >
      <HcpWritebackQueuePage />
    </Suspense>
  )
}
