/**
 * /admin/content — Phase 4 Content Manager route.
 *
 * Shell mirrors /admin/store. requireAdmin() is re-invoked here (not
 * just in the layout) so a direct navigation is still gated even if
 * the layout guard is ever relaxed.
 */

import { Suspense } from "react"
import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { ContentManagementPage } from "@/components/admin/content-management-page"

export const dynamic = "force-dynamic"

export default async function AdminContentPage() {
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
          Loading content…
        </div>
      }
    >
      <ContentManagementPage />
    </Suspense>
  )
}
