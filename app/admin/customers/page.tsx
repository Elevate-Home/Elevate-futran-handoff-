/**
 * /admin/customers — Phase 2 Customer Lookup console.
 *
 * Thin server wrapper: enforces the admin gate and renders the client
 * component that owns all the interactive search logic. No pre-fetch
 * because the page starts empty by design -- a CSR picks up a call
 * and types the customer's info in live.
 */

import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import { CustomerLookupPage } from "@/components/admin/customer-lookup-page"

export const dynamic = "force-dynamic"

export default async function AdminCustomersPage() {
  try {
    await requireAdmin()
  } catch (err) {
    if (err instanceof AdminGateError) {
      redirect(err.code === "UNAUTHENTICATED" ? "/auth" : "/")
    }
    throw err
  }

  return <CustomerLookupPage />
}
