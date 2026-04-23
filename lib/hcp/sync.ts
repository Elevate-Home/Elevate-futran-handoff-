// lib/hcp/sync.ts
//
// Read-side HCP <-> EHA mirror operations. Every function here is
// server-only and uses the service-role Supabase client.
//
// Public surface:
//   - hydrateCustomer(hcpId)      — fetch from HCP + upsert mirror rows
//   - hydrateCustomerByEmail(email) — HCP search, used for the
//                                     duplicate-profile banner
//   - invalidateCustomer(hcpId)   — flip mirror_stale = TRUE
//   - getMirror(hcpId)            — read mirror from our DB
//
// Callers:
//   - Backfill worker (scripts/028b_hcp_backfill.ts)
//   - Webhook handler (app/api/hcp/webhook/route.ts)
//   - Admin customer drawer (app/actions/admin-customers.ts)
//   - HCP-only search page (app/actions/admin-upgrade.ts)
//
// Design notes:
//   - Upserts use ON CONFLICT (hcp_id) DO UPDATE so the backfill and
//     webhook paths share one code path. There's no race between
//     backfill rows and webhook updates — the later write wins.
//   - Timestamp comparison against `hcp_updated_at` happens at the
//     webhook handler, NOT here. This layer trusts its input; the
//     caller decides whether an event is worth applying.
//   - We never DELETE mirror rows on sync errors. Errors flip
//     `mirror_stale = TRUE` so the UI can still render last-known
//     state and show a subtle "updating…" affordance.

import { getCustomer, getCustomerJobs, searchCustomersByEmail } from "./client"
import { getHcpDb } from "./db"
import type {
  HcpCustomer,
  HcpCustomerMirror,
  HcpJob,
  HcpJobMirror,
} from "./types"

// ---------------------------------------------------------------------
// Field mapping: HCP wire -> mirror row
// ---------------------------------------------------------------------

function customerToMirrorRow(c: HcpCustomer): Omit<HcpCustomerMirror, "mirror_fetched_at" | "mirror_stale"> {
  return {
    hcp_id: c.id,
    first_name: c.first_name ?? null,
    last_name: c.last_name ?? null,
    email: c.email ?? null,
    // HCP splits "phone" into home/work/mobile. We collapse the
    // landline channels into `phone` and surface mobile separately
    // because the tech console's primary action is "call the mobile."
    phone: c.home_number ?? c.work_number ?? null,
    mobile_phone: c.mobile_number ?? null,
    addresses: Array.isArray(c.addresses) ? c.addresses : [],
    company: c.company ?? null,
    notes: c.notes ?? null,
    tags: Array.isArray(c.tags) ? c.tags : [],
    hcp_created_at: c.created_at ?? null,
    hcp_updated_at: c.updated_at ?? null,
    raw: c as unknown as Record<string, unknown>,
  }
}

function jobToMirrorRow(
  j: HcpJob,
  // Caller-known customer id. When `hydrateCustomer` fetches jobs via
  // `/jobs?customer_id=X`, every row in that response belongs to X by
  // definition — but HCP's list shape nests customer info as
  // `customer: { id }` instead of the flat `customer_id` the single-
  // job endpoint returns. Rather than guess HCP's shape variance,
  // the caller passes its known id as the authoritative value and we
  // fall back through both wire shapes only when no explicit id is
  // provided (e.g. webhook payloads where the envelope owns it).
  explicitCustomerId?: string,
): Omit<HcpJobMirror, "mirror_fetched_at"> {
  // HCP sends dollars (or cents depending on endpoint). Our column
  // is cents. We take `total_amount` if present; if it looks like
  // a dollar value (decimal), we multiply. Defensive, because HCP's
  // shape has shifted in the past.
  let totalCents: number | null = null
  const raw = (j.total_amount ?? j.invoice_amount) as number | null | undefined
  if (typeof raw === "number" && Number.isFinite(raw)) {
    totalCents = Number.isInteger(raw) ? raw : Math.round(raw * 100)
  }

  const nestedCustomerId = (j as { customer?: { id?: string } }).customer?.id
  const resolvedCustomerId =
    explicitCustomerId ?? j.customer_id ?? nestedCustomerId ?? null

  if (!resolvedCustomerId) {
    // Belt-and-braces: if we still can't resolve it, throw with
    // context rather than letting Postgres reject the row with a
    // less-actionable message.
    throw new Error(
      `jobToMirrorRow: cannot resolve hcp_customer_id for job ${j.id}. ` +
        `HCP payload keys: ${Object.keys(j).join(", ")}`,
    )
  }

  return {
    hcp_id: j.id,
    hcp_customer_id: resolvedCustomerId,
    work_status: j.work_status ?? null,
    job_type: j.job_type ?? null,
    description: j.description ?? null,
    scheduled_start: j.schedule?.scheduled_start ?? null,
    scheduled_end: j.schedule?.scheduled_end ?? null,
    completed_at: j.completed_at ?? null,
    assigned_employees: Array.isArray(j.assigned_employees)
      ? j.assigned_employees
      : [],
    total_amount_cents: totalCents,
    notes: j.notes ?? null,
    line_items: Array.isArray(j.line_items) ? j.line_items : [],
    hcp_created_at: j.created_at ?? null,
    hcp_updated_at: j.updated_at ?? null,
    raw: j as unknown as Record<string, unknown>,
  }
}

// ---------------------------------------------------------------------
// Core hydration
// ---------------------------------------------------------------------

export type HydrateResult = {
  customer: HcpCustomerMirror
  jobCount: number
}

/**
 * Fetch a customer + their jobs from HCP and upsert into the mirror.
 * Idempotent. Safe to call concurrently for different hcpIds; safe to
 * call repeatedly for the same hcpId.
 */
export async function hydrateCustomer(hcpId: string): Promise<HydrateResult> {
  const db = getHcpDb()
  const now = new Date().toISOString()

  // 1) Fetch profile
  const hcpCustomer = await getCustomer(hcpId)
  const customerRow = {
    ...customerToMirrorRow(hcpCustomer),
    mirror_fetched_at: now,
    mirror_stale: false,
  }

  const { data: upserted, error: custErr } = await db
    .from("hcp_customers")
    .upsert(customerRow, { onConflict: "hcp_id" })
    .select()
    .single()

  if (custErr) {
    throw new Error(
      `hydrateCustomer(${hcpId}): failed to upsert hcp_customers: ${custErr.message}`,
    )
  }

  // 2) Fetch jobs. Must happen AFTER the customer upsert so the FK
  //    constraint on hcp_jobs.hcp_customer_id is satisfied.
  const hcpJobs = await getCustomerJobs(hcpId)
  let jobCount = 0

  if (hcpJobs.length > 0) {
    // Pass hcpId explicitly — this is the filter we sent to HCP, so
    // every returned job belongs to this customer regardless of how
    // the wire shape names the relationship.
    const jobRows = hcpJobs.map((j) => ({
      ...jobToMirrorRow(j, hcpId),
      mirror_fetched_at: now,
    }))
    const { error: jobErr } = await db
      .from("hcp_jobs")
      .upsert(jobRows, { onConflict: "hcp_id" })
    if (jobErr) {
      throw new Error(
        `hydrateCustomer(${hcpId}): failed to upsert hcp_jobs: ${jobErr.message}`,
      )
    }
    jobCount = jobRows.length
  }

  return { customer: upserted as HcpCustomerMirror, jobCount }
}

/**
 * HCP-search a customer by email. Used by the duplicate-profile banner
 * (given an email, how many HCP profiles exist?) and by the HCP-only
 * admin search page. Does NOT write to the mirror — this is a live
 * lookup against HCP, read-only.
 */
export async function hydrateCustomerByEmail(
  email: string,
): Promise<HcpCustomer[]> {
  if (!email || email.trim() === "") return []
  return searchCustomersByEmail(email.trim())
}

/**
 * Flip mirror_stale = TRUE without fetching from HCP. Called by the
 * webhook handler when an event arrives but we want the re-fetch to
 * happen asynchronously (e.g. a burst of tag changes on one customer).
 */
export async function invalidateCustomer(hcpId: string): Promise<void> {
  const db = getHcpDb()
  const { error } = await db
    .from("hcp_customers")
    .update({ mirror_stale: true })
    .eq("hcp_id", hcpId)
  if (error) {
    // Not fatal — the next hydrate will correct it. Log for ops.
    console.error(
      `[v0] invalidateCustomer(${hcpId}): ${error.message}`,
    )
  }
}

/**
 * Read the current mirror row without touching HCP. Used by the admin
 * drawer's server action — cheap, single-row query.
 */
export async function getMirror(
  hcpId: string,
): Promise<HcpCustomerMirror | null> {
  const db = getHcpDb()
  const { data, error } = await db
    .from("hcp_customers")
    .select("*")
    .eq("hcp_id", hcpId)
    .maybeSingle()
  if (error) {
    throw new Error(`getMirror(${hcpId}): ${error.message}`)
  }
  return (data as HcpCustomerMirror | null) ?? null
}

/**
 * Read the mirror rows for all jobs belonging to a customer, newest
 * scheduled first. Used by the Service History and Repairs tabs.
 */
export async function getJobMirror(
  hcpCustomerId: string,
): Promise<HcpJobMirror[]> {
  const db = getHcpDb()
  const { data, error } = await db
    .from("hcp_jobs")
    .select("*")
    .eq("hcp_customer_id", hcpCustomerId)
    .order("scheduled_start", { ascending: false, nullsFirst: false })
  if (error) {
    throw new Error(`getJobMirror(${hcpCustomerId}): ${error.message}`)
  }
  return (data as HcpJobMirror[] | null) ?? []
}

/**
 * Returns `true` if another hcp_customers row shares this email
 * (case-insensitive) with the given hcp_id. Used by the duplicate-
 * profile banner — cheap local check before the live HCP search.
 * The live HCP search still runs separately because HCP may have
 * profiles we've never mirrored (non-matched EHA customers).
 */
export async function mirrorHasDuplicateEmail(
  email: string,
  excludeHcpId: string,
): Promise<boolean> {
  if (!email || email.trim() === "") return false
  const db = getHcpDb()
  const { data, error } = await db
    .from("hcp_customers")
    .select("hcp_id")
    .ilike("email", email.trim())
    .neq("hcp_id", excludeHcpId)
    .limit(1)
  if (error) return false
  return (data?.length ?? 0) > 0
}
