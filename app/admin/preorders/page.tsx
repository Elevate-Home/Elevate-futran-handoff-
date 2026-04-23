/**
 * /admin/preorders — Phase 2 Preorder Management route.
 *
 * The layout (app/admin/layout.tsx) already runs requireAdmin() for the
 * entire /admin tree. We still call it again here so a direct navigation
 * to this URL gets the same gate (defense-in-depth: every page enforces
 * the admin contract, not just the shell).
 *
 * The heavy lifting lives in the client component PreorderManagementPage.
 * We intentionally don't pre-fetch preorder data on the server: the
 * management surface needs interactive filtering, refresh, and mutation
 * responses anyway, so a client-side first fetch keeps one code path.
 */

import { Suspense } from "react"
import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { PreorderManagementPage } from "@/components/admin/preorder-management-page"

export const dynamic = "force-dynamic"

export default async function AdminPreordersPage() {
  try {
    await requireAdmin()
  } catch (err) {
    if (err instanceof AdminGateError) {
      // Unauthenticated gets bounced to sign-in; authenticated-but-not-admin
      // lands back at the root so they don't see a bare error.
      redirect(err.code === "UNAUTHENTICATED" ? "/auth" : "/")
    }
    throw err
  }

  // Suspense boundary is required because PreorderManagementPage uses
  // useSearchParams() for deep-link support (?focus=<preorder_id>);
  // Next wants the boundary even under force-dynamic so the CSR bail-
  // out is explicit.
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center rounded-xl border border-border bg-background/50 p-12 text-xs text-muted-foreground">
          Loading preorders...
        </div>
      }
    >
      <PreorderManagementPage />
    </Suspense>
  )
}
