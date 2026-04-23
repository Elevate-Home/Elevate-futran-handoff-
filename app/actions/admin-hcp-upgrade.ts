"use server"

/**
 * Phase 6 — HCP-only upgrade search.
 *
 * Direct HCP API search (not the mirror) for customers who exist in
 * Housecall Pro but do NOT yet have a preorder row in EHA. Lets the
 * admin bring a legacy HCP customer into EHA as a matched preorder:
 *
 *   1. searchHcpOnly(q) — free-text search against GET /customers.
 *      Filters results to those whose id is NOT already on any
 *      preorder row (matched-in-EHA customers are surfaced via the
 *      main Customer Lookup search, not here).
 *
 *   2. upgradeHcpCustomerToEha({ hcpId, ... }) — inserts a preorder
 *      row with source='in_app_upgrade', status='paid',
 *      hcp_customer_id=hcpId. Copies name/email/phone from HCP.
 *      Then hydrates the mirror so the drawer has data on first open.
 *      Returns the new preorder_id for navigation.
 *
 * What this does NOT do:
 *   - It never charges or re-invoices. The $49 was already paid
 *     (or didn't apply — upgrades are a conversion pathway, not a
 *     sale). Stripe is not involved.
 *   - It never creates a new HCP customer. The HCP customer must
 *     already exist; that's the whole point of this surface.
 */

import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"
import { writeAdminAudit } from "@/lib/admin/audit"
import { hydrateCustomer } from "@/lib/hcp/sync"
import { searchCustomers as hcpSearchCustomers } from "@/lib/hcp/client"

export type HcpUpgradeCandidate = {
  hcp_id: string
  full_name: string | null
  email: string | null
  phone: string | null
  company: string | null
  tags: string[]
  primary_address: string | null
  hcp_updated_at: string | null
}

export type HcpUpgradeSearchResult = {
  candidates: HcpUpgradeCandidate[]
  // Number of HCP results that were filtered out because they already
  // have a preorder row (i.e., they'd show up in the normal lookup).
  filtered_already_matched: number
}

/**
 * Search HCP directly. Returns only candidates that are NOT already
 * matched to an EHA preorder row.
 */
export async function searchHcpOnly(
  q: string,
): Promise<AdminActionResult<HcpUpgradeSearchResult>> {
  return withAdmin(async ({ admin }) => {
    const trimmed = q.trim()
    if (trimmed.length < 2) {
      return { candidates: [], filtered_already_matched: 0 }
    }

    const hits = await hcpSearchCustomers(trimmed)
    if (hits.length === 0) {
      return { candidates: [], filtered_already_matched: 0 }
    }

    // Filter: anyone with a preorder row already on file is not an
    // "HCP-only" candidate — they'd show up in the normal customer
    // lookup. We only want net-new EHA matches from here.
    const hcpIds = Array.from(
      new Set(hits.map((h) => h.id).filter((x): x is string => typeof x === "string")),
    )
    const existingRes = await admin
      .from("preorders")
      .select("hcp_customer_id")
      .in("hcp_customer_id", hcpIds)
    if (existingRes.error) throw new Error(existingRes.error.message)
    const alreadyMatched = new Set(
      (existingRes.data ?? [])
        .map((r) => (r as { hcp_customer_id: string | null }).hcp_customer_id)
        .filter((x): x is string => typeof x === "string"),
    )

    const candidates: HcpUpgradeCandidate[] = []
    let filtered = 0
    for (const h of hits) {
      if (typeof h.id !== "string") continue
      if (alreadyMatched.has(h.id)) {
        filtered += 1
        continue
      }
      const addressLine =
        h.addresses && h.addresses.length > 0
          ? [
              h.addresses[0].street,
              h.addresses[0].city,
              h.addresses[0].state,
              h.addresses[0].zip,
            ]
              .filter(Boolean)
              .join(", ") || null
          : null
      candidates.push({
        hcp_id: h.id,
        full_name:
          [h.first_name, h.last_name].filter(Boolean).join(" ").trim() || null,
        email: h.email ?? null,
        phone: h.mobile_number ?? h.home_number ?? h.work_number ?? null,
        company: h.company ?? null,
        tags: h.tags ?? [],
        primary_address: addressLine,
        hcp_updated_at: h.updated_at ?? null,
      })
    }

    return {
      candidates: candidates.slice(0, 25),
      filtered_already_matched: filtered,
    }
  })
}

export type UpgradeHcpCustomerArgs = {
  hcpId: string
  // Optional overrides — the UI prefills these from the HCP record
  // but the admin may correct them before converting.
  fullName?: string | null
  email?: string | null
  phone?: string | null
  address?: string | null
  city?: string | null
  state?: string | null
  zip?: string | null
}

export type UpgradeHcpCustomerResult = {
  preorder_id: string
  hcp_customer_id: string
  mirror_hydrated: boolean
}

/**
 * Convert an HCP-only customer into an EHA-matched preorder.
 *
 * Idempotent by hcp_customer_id: if a preorder row already carries
 * this HCP id, we return that row instead of inserting a duplicate.
 * This protects against double-clicks and against the admin running
 * the action twice on a borderline candidate.
 */
export async function upgradeHcpCustomerToEha(
  args: UpgradeHcpCustomerArgs,
): Promise<AdminActionResult<UpgradeHcpCustomerResult>> {
  return withAdmin(async ({ admin, userId }) => {
    const hcpId = args.hcpId?.trim()
    if (!hcpId) throw new Error("hcpId is required")

    // Idempotency guard.
    const existingRes = await admin
      .from("preorders")
      .select("id")
      .eq("hcp_customer_id", hcpId)
      .limit(1)
    if (existingRes.error) throw new Error(existingRes.error.message)
    if ((existingRes.data ?? []).length > 0) {
      const row = existingRes.data![0] as { id: string }
      // No audit on the idempotent pass — nothing changed. The
      // original upgrade already emitted its own audit row.
      return {
        preorder_id: row.id,
        hcp_customer_id: hcpId,
        mirror_hydrated: false,
      }
    }

    // Insert the preorder row. No Stripe session, no welcome email.
    //
    // paid_at is NULL on purpose (Phase 6.9 / option D5): this row is
    // a CSR-initiated import of an existing HCP customer, not a real
    // paid preorder event. Mixing these into "paid today" counters
    // would distort revenue dashboards. The `source = 'in_app_upgrade'`
    // column is the clean discriminator for any counter that does
    // need to include upgrades — filtering on paid_at IS NOT NULL is
    // sufficient for funnel metrics to stay accurate.
    const insertRes = await admin
      .from("preorders")
      .insert({
        email: args.email ?? null,
        full_name: args.fullName ?? null,
        phone: args.phone ?? null,
        address: args.address ?? null,
        city: args.city ?? null,
        state: args.state ?? null,
        zip: args.zip ?? null,
        status: "paid",
        source: "in_app_upgrade",
        hcp_customer_id: hcpId,
        paid_at: null,
      })
      .select("id")
      .maybeSingle()
    if (insertRes.error) throw new Error(insertRes.error.message)
    if (!insertRes.data) throw new Error("Insert returned no row")

    // Hydrate the mirror. Failure here is non-fatal — the preorder
    // row is already written, and the drawer will lazy-hydrate on
    // first open.
    let hydrated = false
    try {
      await hydrateCustomer(hcpId)
      hydrated = true
    } catch (err) {
      console.warn(
        "[v0] upgradeHcpCustomerToEha: hydrate failed (non-fatal):",
        err instanceof Error ? err.message : err,
      )
    }

    const preorderId = (insertRes.data as { id: string }).id
    await writeAdminAudit(admin, {
      actorUserId: userId,
      entityType: "hcp_upgrade",
      entityId: preorderId,
      action: "create",
      changes: {
        hcp_customer_id: hcpId,
        email: args.email ?? null,
        full_name: args.fullName ?? null,
        mirror_hydrated: hydrated,
      },
    })

    return {
      preorder_id: preorderId,
      hcp_customer_id: hcpId,
      mirror_hydrated: hydrated,
    }
  })
}
