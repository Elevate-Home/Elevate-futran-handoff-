/**
 * Shared row shapes for the Customer Lookup console.
 *
 * Lives in a plain (non-"use server") module for the same reason
 * `preorder-types.ts` does: when a client component imports a type
 * from a "use server" file, Next.js's server-action transformer emits
 * a proxy export for that identifier, which fails the build with
 *   `Export CustomerLookupResult doesn't exist in target module`.
 * Keeping the type here (and the action in `app/actions/admin-customers.ts`)
 * sidesteps that entire class of bug.
 */

export type CustomerLookupResult = {
  /** Stable React key -- either user_id or (email + "-lead"). */
  key: string
  /** Link back to a real auth account, if one exists. */
  user_id: string | null
  // Contact identity
  email: string | null
  full_name: string | null
  phone: string | null
  // Address (from most recent preorder; users table doesn't carry it)
  address: string | null
  city: string | null
  state: string | null
  zip: string | null
  // Account-level context
  tier: string | null
  credits: number | null
  last_sign_in_at: string | null
  created_at: string | null
  // Preorder rollup
  preorder_count: number
  latest_preorder_status: string | null
  latest_preorder_id: string | null
  latest_assigned_name: string | null
  // Phase 6: HCP linkage. When the latest paid preorder row already
  // carries an hcp_customer_id (written by the Stripe → Zapier flow),
  // the CSR can open the HCP data drawer. Null on leads and on paid
  // rows where the Zap hasn't completed yet.
  latest_preorder_hcp_customer_id: string | null
}
