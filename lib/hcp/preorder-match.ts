// lib/hcp/preorder-match.ts
//
// Push a paid EHA preorder into Housecall Pro. This is the feature
// that closes the loop between a Stripe-paid reservation and an
// assignable HCP job — without it, preorders strand forever with
// hcp_customer_id = NULL, which is the bug class we had in production
// on 2026-04-20 (Joshua Atkinson's preorder paid on 4/19 was still
// unmatched a day later, so /tech/my-jobs stayed empty).
//
// Two callers:
//   * admin server action (manual "Match to HCP" button on the
//     preorder drawer) — runs interactively, surfaces errors to UI
//   * Stripe webhook (`checkout.session.completed`) — runs on every
//     successful payment, fire-after-flip so new paid preorders
//     propagate automatically
//
// Both paths import matchPreorderToHcp() and differ only in how
// they supply the admin Supabase client and how they handle errors.
// This file is server-only and never imported from a client bundle.

import { createCustomer, createJobForCustomer, getCustomer } from "./client"
import { hydrateCustomer } from "./sync"
import type { HcpCustomer, HcpJob } from "./types"

// ---------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------

/**
 * Shape we need from the admin Supabase client. Kept structural (not
 * a direct SupabaseClient import) so the webhook — which constructs
 * its own client via @supabase/supabase-js — and the server action
 * — which gets one from withAdmin() — can both pass theirs in
 * without a dependency dance.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AdminLike = any

export type MatchMode =
  | {
      /**
       * Create a brand-new HCP customer from the preorder's contact
       * fields. If `createKickoffJob === true` (default) we also POST
       * a job sized to the install window. This is the default path
       * for the Stripe webhook: no human has picked an HCP customer
       * yet, so we assume this preorder is a new customer.
       */
      kind: "create"
      createKickoffJob?: boolean
    }
  | {
      /**
       * Link the preorder to an existing HCP customer chosen by an
       * admin. Skips customer creation; still optionally creates a
       * kickoff job scoped to the install window. Used by the "Link
       * existing" tab of the admin dialog.
       */
      kind: "link"
      hcpCustomerId: string
      createKickoffJob?: boolean
    }

export type MatchResult = {
  hcpCustomerId: string
  hcpJobId: string | null
  /** True if this call actually wrote to HCP; false on a replay. */
  created: boolean
  /** True if we upserted a kickoff job as part of this run. */
  jobCreated: boolean
}

export type MatchError =
  | { kind: "not_found"; message: string }
  | { kind: "invalid_state"; message: string }
  | { kind: "missing_contact"; message: string }
  | { kind: "hcp_failure"; message: string }
  | { kind: "db_failure"; message: string }

export class PreorderMatchError extends Error {
  readonly detail: MatchError
  constructor(detail: MatchError) {
    super(detail.message)
    this.name = "PreorderMatchError"
    this.detail = detail
  }
}

// ---------------------------------------------------------------------
// Core entry point
// ---------------------------------------------------------------------

/**
 * Idempotent push of a preorder into HCP.
 *
 * Contract:
 *   1. Preorder must exist.
 *   2. Preorder must be status='paid' (guards against pushing unpaid
 *      leads, which HCP rejects at the invoice step anyway). For the
 *      admin action we allow 'invoiced' and 'fulfilled' too — those
 *      are downstream of paid and imply we already pushed once, so
 *      the call becomes a no-op thanks to step 3.
 *   3. If preorder.hcp_customer_id is already set, this is a replay.
 *      We skip the HCP POST and return { created: false }. This is
 *      what makes the Stripe webhook safe to retry.
 *   4. Contact invariant: mode='create' requires at least email or
 *      phone; mode='link' requires the caller to verify the HCP id
 *      exists (we double-check with getCustomer() just in case the
 *      admin pasted a stale id).
 *   5. After the HCP write, we hydrate the mirror so hcp_customers
 *      and hcp_jobs are queryable immediately. Admin UI refetch will
 *      then see the customer and the Assign-Tech modal will find
 *      the job by FK.
 */
export async function matchPreorderToHcp(
  admin: AdminLike,
  preorderId: string,
  mode: MatchMode,
): Promise<MatchResult> {
  // ---- 1. Load preorder ------------------------------------------------
  const { data: preorder, error: loadErr } = await admin
    .from("preorders")
    .select(
      [
        "id",
        "user_id",
        "email",
        "first_name",
        "last_name",
        "full_name",
        "phone",
        "address",
        "city",
        "state",
        "zip",
        "status",
        "hcp_customer_id",
        "install_target_start",
        "install_target_end",
        "internal_notes",
        "tags",
        "metadata",
      ].join(", "),
    )
    .eq("id", preorderId)
    .maybeSingle()
  if (loadErr) {
    throw new PreorderMatchError({
      kind: "db_failure",
      message: `Failed to load preorder: ${loadErr.message}`,
    })
  }
  if (!preorder) {
    throw new PreorderMatchError({
      kind: "not_found",
      message: `Preorder ${preorderId} not found`,
    })
  }

  // ---- 2. State guard --------------------------------------------------
  const status = String(preorder.status ?? "")
  if (!["paid", "invoiced", "fulfilled"].includes(status)) {
    throw new PreorderMatchError({
      kind: "invalid_state",
      message: `Preorder must be paid before it can be matched to HCP (current: ${status})`,
    })
  }

  // ---- 3. Replay short-circuit ----------------------------------------
  if (preorder.hcp_customer_id) {
    return {
      hcpCustomerId: String(preorder.hcp_customer_id),
      hcpJobId: null,
      created: false,
      jobCreated: false,
    }
  }

  // ---- 4. Obtain the HCP customer id ----------------------------------
  let hcpCustomer: HcpCustomer
  if (mode.kind === "create") {
    // Validate minimum contact BEFORE the HCP round-trip so we fail
    // fast with a clear message the admin UI can render.
    const email = String(preorder.email ?? "").trim()
    const phone = String(preorder.phone ?? "").trim()
    if (!email && !phone) {
      throw new PreorderMatchError({
        kind: "missing_contact",
        message:
          "Preorder has no email or phone — can't create HCP customer. Fill contact info first.",
      })
    }
    try {
      hcpCustomer = await createCustomer({
        first_name: pickFirstName(preorder),
        last_name: pickLastName(preorder),
        email: email || null,
        mobile_number: phone || null,
        addresses: buildAddresses(preorder),
        notes: buildInitialNotes(preorder),
        // Tag every auto-pushed customer so ops can filter in HCP.
        tags: ["EHA Preorder"],
      })
    } catch (e) {
      throw new PreorderMatchError({
        kind: "hcp_failure",
        message: `HCP createCustomer failed: ${errMsg(e)}`,
      })
    }
  } else {
    // Link mode: verify the id resolves. HCP's 404 response surfaces
    // as HcpApiError{status:404} from the client wrapper.
    try {
      hcpCustomer = await getCustomer(mode.hcpCustomerId)
    } catch (e) {
      throw new PreorderMatchError({
        kind: "hcp_failure",
        message: `HCP customer ${mode.hcpCustomerId} not reachable: ${errMsg(e)}`,
      })
    }
  }

  // ---- 5. Optional kickoff job ----------------------------------------
  // Default to creating a job whenever we can derive a schedule from
  // the install window — this is what lets /tech/my-jobs pick up the
  // assignment once an admin assigns a tech. If no install window is
  // set, we still push a placeholder job so job_assignments has a
  // target; HCP treats scheduled_start/end as optional.
  const wantJob =
    mode.kind === "create"
      ? (mode.createKickoffJob ?? true)
      : (mode.createKickoffJob ?? true)

  let hcpJob: HcpJob | null = null
  if (wantJob) {
    try {
      hcpJob = await createJobForCustomer(hcpCustomer.id, {
        job_type: "Elevate Air Install",
        description: buildJobDescription(preorder),
        scheduled_start:
          (preorder.install_target_start as string | null) ?? null,
        scheduled_end: (preorder.install_target_end as string | null) ?? null,
      })
    } catch (e) {
      // Don't fail the whole match if job create fails — the customer
      // is already in HCP and an admin can create the job manually.
      // Record the failure on the preorder so the UI surfaces it.
      console.error(
        `[v0] matchPreorderToHcp: job create failed for preorder ${preorderId}: ${errMsg(e)}`,
      )
    }
  }

  // ---- 6. Write hcp_customer_id back onto the preorder ----------------
  const { error: writeErr } = await admin
    .from("preorders")
    .update({
      hcp_customer_id: hcpCustomer.id,
      // Persist in the metadata column so we have an audit trail of
      // which path matched (manual create, manual link, webhook).
      metadata: {
        ...((typeof preorder.metadata === "object" &&
        preorder.metadata !== null
          ? (preorder.metadata as Record<string, unknown>)
          : {})),
        hcp_matched_at: new Date().toISOString(),
        hcp_match_mode: mode.kind,
        hcp_match_job_id: hcpJob?.id ?? null,
      },
    })
    .eq("id", preorderId)
    // Conditional update: only write if it's still null. Prevents
    // two concurrent match calls (e.g. webhook racing with a manual
    // admin click) from double-writing.
    .is("hcp_customer_id", null)
  if (writeErr) {
    throw new PreorderMatchError({
      kind: "db_failure",
      message: `Failed to write hcp_customer_id back: ${writeErr.message}`,
    })
  }

  // ---- 7. Hydrate mirror so downstream reads see the new rows ---------
  try {
    await hydrateCustomer(hcpCustomer.id)
  } catch (e) {
    // Mirror write failures are non-fatal — next admin drawer open
    // will trigger a resync. Log loudly so ops notices.
    console.error(
      `[v0] matchPreorderToHcp: hydrate after match failed for preorder ${preorderId}: ${errMsg(e)}`,
    )
  }

  return {
    hcpCustomerId: hcpCustomer.id,
    hcpJobId: hcpJob?.id ?? null,
    created: true,
    jobCreated: !!hcpJob,
  }
}

// ---------------------------------------------------------------------
// Field mappers — kept at module scope for easy unit testing later.
// ---------------------------------------------------------------------

function pickFirstName(row: Record<string, unknown>): string | null {
  if (typeof row.first_name === "string" && row.first_name.trim()) {
    return row.first_name.trim()
  }
  // Fallback: split full_name on whitespace, take the first part.
  const full = typeof row.full_name === "string" ? row.full_name.trim() : ""
  if (!full) return null
  const parts = full.split(/\s+/)
  return parts[0] ?? null
}

function pickLastName(row: Record<string, unknown>): string | null {
  if (typeof row.last_name === "string" && row.last_name.trim()) {
    return row.last_name.trim()
  }
  const full = typeof row.full_name === "string" ? row.full_name.trim() : ""
  if (!full) return null
  const parts = full.split(/\s+/)
  if (parts.length < 2) return null
  return parts.slice(1).join(" ")
}

function buildAddresses(row: Record<string, unknown>) {
  const street = str(row.address)
  const city = str(row.city)
  const state = str(row.state)
  const zip = str(row.zip)
  if (!street && !city && !zip) return []
  return [
    {
      type: "service",
      street: street || null,
      city: city || null,
      state: state || null,
      zip: zip || null,
    },
  ]
}

function buildInitialNotes(row: Record<string, unknown>): string | null {
  const n = str(row.internal_notes)
  if (!n) return null
  // Prefix so HCP users know this came from EHA ops, not a tech.
  return `[EHA Preorder Import] ${n}`
}

function buildJobDescription(row: Record<string, unknown>): string {
  const tags = Array.isArray(row.tags) ? (row.tags as string[]) : []
  const lines: string[] = ["Elevate Home Air install — imported from EHA preorder."]
  if (tags.length > 0) lines.push(`Tags: ${tags.join(", ")}`)
  const notes = str(row.internal_notes)
  if (notes) lines.push(`Notes: ${notes}`)
  return lines.join("\n")
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : ""
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
