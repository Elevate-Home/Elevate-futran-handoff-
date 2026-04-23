"use server"

/**
 * Admin Customer Lookup — fast office-support console backend.
 *
 * This is intentionally a SINGLE action: `searchCustomers(query)`.
 * Keeping the surface small is the point -- a CSR on a phone call
 * should type a name, email, phone, or zip and see results in one
 * call, not juggle three endpoints.
 *
 * Strategy:
 *   1. Search `public.users` for any field hit (name, email).
 *   2. Search `public.preorders` for any field hit (name, email,
 *      phone, address lines, zip). Preorders without a user_id link
 *      still surface -- they're leads we may not have promoted to a
 *      full account yet, and that's exactly who CSR looks up.
 *   3. Merge by (user_id OR email) so a single customer with an
 *      account AND a preorder shows up as one result card.
 *
 * The merged shape includes enough context for the UI to render a
 * card without a second round-trip: tier, credits, last sign-in,
 * count of preorders, most-recent preorder status, and assigned rep.
 */

import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"
import type { CustomerLookupResult } from "@/lib/admin/customer-types"

// NOTE: CustomerLookupResult USED to be defined here, but Next.js's
// "use server" transformer trips on client-side type imports from
// server-action files (it emits a runtime proxy export for the type
// identifier, which then fails at build time). The type was relocated
// to `lib/admin/customer-types.ts`; this file now imports it so the
// function signatures below stay expressive.

// Hard cap to protect the UI from runaway result sets on broad
// single-character queries. 50 is enough to cover a duplicate-lookup
// scenario ("I think we have two Smiths") without overwhelming the
// list view.
const RESULT_LIMIT = 50

export async function searchCustomers(
  rawQuery: string,
): Promise<AdminActionResult<CustomerLookupResult[]>> {
  return withAdmin(async ({ admin }) => {
    const q = rawQuery.trim()
    if (q.length < 2) return []

    // Escape commas and parens for PostgREST's or() param syntax.
    // The `ilike` operator is case-insensitive and the `%` wildcards
    // make every query a substring match.
    const escaped = q.replace(/[(),]/g, " ")
    const like = `%${escaped}%`

    // Run user search, preorder search, and an auth.users listing in
    // parallel. The auth listing is how we pick up `last_sign_in_at`
    // (it lives on auth.users, NOT public.users — selecting it from
    // public.users was the bug that produced
    //   "column users.last_sign_in_at does not exist"
    // on the Customer Lookup page). Mirrors the proven pattern in
    // app/actions/admin.ts::listUsers().
    const [usersRes, preordersRes, authRes] = await Promise.all([
      admin
        .from("users")
        .select(
          "id, email, full_name, phone, tier, credits, created_at",
        )
        .or(
          `email.ilike.${like},full_name.ilike.${like},phone.ilike.${like}`,
        )
        .limit(RESULT_LIMIT),
      admin
        .from("preorders")
        .select(
          `id, user_id, email, full_name, phone,
           address, city, state, zip,
           status, created_at, assigned_to,
           hcp_customer_id,
           assignee:users!preorders_assigned_to_fkey (full_name, email)`,
        )
        .or(
          `email.ilike.${like},full_name.ilike.${like},phone.ilike.${like},` +
            `address.ilike.${like},city.ilike.${like},zip.ilike.${like}`,
        )
        .order("created_at", { ascending: false })
        .limit(RESULT_LIMIT * 2),
      // perPage=1000 is plenty for this product; if the user base
      // outgrows that, switch to cursor-paging. Wrapped so a Supabase
      // Auth outage degrades the UX (no last-sign-in shown) instead
      // of blowing up the entire search.
      admin.auth.admin
        .listUsers({ page: 1, perPage: 1000 })
        .catch(() => ({ data: { users: [] }, error: null })),
    ])

    if (usersRes.error) throw new Error(usersRes.error.message)
    if (preordersRes.error) throw new Error(preordersRes.error.message)

    const users = usersRes.data ?? []
    const preorders = preordersRes.data ?? []

    // Build id -> last_sign_in_at map from the auth listing.
    const lastSignInById = new Map<string, string | null>(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ((authRes as any)?.data?.users ?? []).map(
        (u: { id: string; last_sign_in_at: string | null }) => [
          u.id,
          u.last_sign_in_at ?? null,
        ],
      ),
    )

    // Merge strategy: keyed by user_id when present, otherwise by
    // lowercased email. This collapses "same person with account +
    // preorders" into one card while still surfacing pure leads
    // (preorder only, no user row) as their own entry.
    const byKey = new Map<string, CustomerLookupResult>()

    // Seed from users first so account-level fields win over whatever
    // might be denormalized on a preorder row.
    for (const u of users) {
      const key = `uid:${u.id}`
      byKey.set(key, {
        key,
        user_id: u.id as string,
        email: (u.email as string | null) ?? null,
        full_name: (u.full_name as string | null) ?? null,
        phone: (u.phone as string | null) ?? null,
        address: null,
        city: null,
        state: null,
        zip: null,
        tier: (u.tier as string | null) ?? null,
        credits: (u.credits as number | null) ?? null,
        last_sign_in_at: lastSignInById.get(u.id as string) ?? null,
        created_at: (u.created_at as string | null) ?? null,
        preorder_count: 0,
        latest_preorder_status: null,
        latest_preorder_id: null,
        latest_assigned_name: null,
        latest_preorder_hcp_customer_id: null,
      })
    }

    // Layer preorder info on top. Preorders are already sorted newest-
    // first from the query above, so the first one we touch per key is
    // the "latest preorder" answer.
    for (const p of preorders) {
      const primaryKey = p.user_id ? `uid:${p.user_id}` : `email:${(p.email as string).toLowerCase()}`
      let entry = byKey.get(primaryKey)

      if (!entry) {
        // Lead-only case: preorder hit that doesn't match a known user.
        entry = {
          key: primaryKey,
          user_id: (p.user_id as string | null) ?? null,
          email: (p.email as string | null) ?? null,
          full_name: (p.full_name as string | null) ?? null,
          phone: (p.phone as string | null) ?? null,
          address: (p.address as string | null) ?? null,
          city: (p.city as string | null) ?? null,
          state: (p.state as string | null) ?? null,
          zip: (p.zip as string | null) ?? null,
          tier: null,
          credits: null,
          last_sign_in_at: null,
          created_at: (p.created_at as string | null) ?? null,
          preorder_count: 0,
          latest_preorder_status: null,
          latest_preorder_id: null,
          latest_assigned_name: null,
          latest_preorder_hcp_customer_id: null,
        }
        byKey.set(primaryKey, entry)
      }

      // Fill address only if the user row didn't already provide one
      // (it never does today, but we keep the guard for future schema
      // evolution).
      if (!entry.address && p.address) {
        entry.address = p.address as string
        entry.city = (p.city as string | null) ?? null
        entry.state = (p.state as string | null) ?? null
        entry.zip = (p.zip as string | null) ?? null
      }
      // Fill phone if users table was missing it
      if (!entry.phone && p.phone) entry.phone = p.phone as string

      entry.preorder_count += 1

      // First preorder touched per key == latest (sort order above).
      if (entry.latest_preorder_id === null) {
        entry.latest_preorder_id = p.id as string
        entry.latest_preorder_status = p.status as string
        entry.latest_preorder_hcp_customer_id =
          (p.hcp_customer_id as string | null) ?? null
        const assigneeRow = (p.assignee as { full_name: string | null; email: string | null } | null) ?? null
        entry.latest_assigned_name =
          assigneeRow?.full_name ?? assigneeRow?.email ?? null
      }
    }

    // Rank: users with accounts and higher tiers first, then lead-only.
    // Within each band, most-recent activity wins.
    const tierRank: Record<string, number> = {
      admin: 0,
      employee: 1,
      vip: 2,
      paid: 3,
      free: 4,
    }
    const result = Array.from(byKey.values()).sort((a, b) => {
      // Accounts before pure leads.
      if ((a.user_id !== null) !== (b.user_id !== null)) {
        return a.user_id !== null ? -1 : 1
      }
      const aR = tierRank[a.tier ?? ""] ?? 99
      const bR = tierRank[b.tier ?? ""] ?? 99
      if (aR !== bR) return aR - bR
      const aT = a.created_at ? new Date(a.created_at).getTime() : 0
      const bT = b.created_at ? new Date(b.created_at).getTime() : 0
      return bT - aT
    })

    return result.slice(0, RESULT_LIMIT)
  })
}
