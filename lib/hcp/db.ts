// lib/hcp/db.ts
//
// Service-role Supabase client for the Phase 6 HCP layer.
//
// Every Phase 6 table (hcp_customers, hcp_jobs, customer_health_profiles,
// customer_documents, hcp_writeback_queue) has RLS enabled with zero
// permissive policies. Only the service role can read or write. This
// helper is the single place the HCP code constructs that client, so
// there's one authoritative env-var check.
//
// Never imported from a client component. Callers live in:
//   - lib/hcp/sync.ts
//   - lib/hcp/writeback.ts
//   - app/api/hcp/webhook/route.ts
//   - app/api/admin/customer-documents/[id]/route.ts
//   - scripts/028b_hcp_backfill.ts
//
// The same pattern used by app/actions/preorders.ts — we don't share a
// module-level singleton because serverless invocations are cheap to
// construct and a singleton would outlive env-var rotations.

import { createClient as createSupabaseAdmin } from "@supabase/supabase-js"

export function getHcpDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    throw new Error(
      "lib/hcp/db.ts: missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY",
    )
  }
  return createSupabaseAdmin(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}
