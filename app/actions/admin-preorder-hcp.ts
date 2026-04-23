"use server"

// app/actions/admin-preorder-hcp.ts
//
// Server actions that drive the preorder→HCP match dialog on the
// admin preorder drawer. Two user-facing flows and one utility:
//
//   matchPreorderToHcpAction  — POST the preorder into HCP (create
//                               new or link existing), push a kickoff
//                               job if an install window is set, then
//                               hydrate the mirror so downstream reads
//                               see the data immediately.
//   searchHcpForMatchAction   — live HCP search used by the "Link
//                               existing" tab; returns a flattened
//                               list of candidate customers.
//   resyncPreorderHcpMirror   — for an already-matched preorder, pull
//                               the latest HCP customer + jobs into
//                               the mirror. Called by the "Resync"
//                               button on the drawer.
//
// All three are gated by withAdmin() and revalidate the admin surfaces
// so the table + drawer + customer lookup all refresh together.

import { revalidatePath } from "next/cache"
import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"
import {
  matchPreorderToHcp,
  PreorderMatchError,
  type MatchResult,
} from "@/lib/hcp/preorder-match"
import { searchCustomers } from "@/lib/hcp/client"
import { hydrateCustomer } from "@/lib/hcp/sync"
import { writeAdminAudit } from "@/lib/admin/audit"
import type { HcpCustomer } from "@/lib/hcp/types"

// ---------------------------------------------------------------------------
// Trimmed candidate shape sent back to the browser for the "Link
// existing" result list. We deliberately strip HCP's giant response
// down to what the UI renders so the server action payload stays
// small even when HCP returns dozens of candidates.
// ---------------------------------------------------------------------------
export type HcpMatchCandidate = {
  id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  mobile_number: string | null
  home_number: string | null
  street: string | null
  city: string | null
  state: string | null
  zip: string | null
}

function toCandidate(c: HcpCustomer): HcpMatchCandidate {
  const firstAddr = Array.isArray(c.addresses) ? c.addresses[0] : null
  return {
    id: c.id,
    first_name: c.first_name ?? null,
    last_name: c.last_name ?? null,
    email: c.email ?? null,
    mobile_number: c.mobile_number ?? null,
    home_number: c.home_number ?? null,
    street: firstAddr?.street ?? null,
    city: firstAddr?.city ?? null,
    state: firstAddr?.state ?? null,
    zip: firstAddr?.zip ?? null,
  }
}

// ---------------------------------------------------------------------------
// MATCH: create-or-link + optional kickoff job
// ---------------------------------------------------------------------------
export async function matchPreorderToHcpAction(args: {
  preorderId: string
  mode: "create" | "link"
  hcpCustomerId?: string
  createKickoffJob?: boolean
}): Promise<AdminActionResult<MatchResult>> {
  return withAdmin(async ({ admin, userId }) => {
    if (args.mode === "link" && !args.hcpCustomerId?.trim()) {
      throw new Error("Link mode requires an HCP customer id")
    }

    let result: MatchResult
    try {
      result = await matchPreorderToHcp(
        admin,
        args.preorderId,
        args.mode === "create"
          ? {
              kind: "create",
              createKickoffJob: args.createKickoffJob ?? true,
            }
          : {
              kind: "link",
              hcpCustomerId: args.hcpCustomerId!.trim(),
              createKickoffJob: args.createKickoffJob ?? true,
            },
      )
    } catch (e) {
      // Unwrap the structured error so the UI can render the right
      // message class (missing-contact vs HCP API vs invalid-state).
      if (e instanceof PreorderMatchError) {
        throw new Error(e.detail.message)
      }
      throw new Error(e instanceof Error ? e.message : String(e))
    }

    // Audit — only when we actually wrote to HCP. Replays (already
    // matched) skip the audit entry so the log doesn't fill with
    // duplicate rows every time the admin reopens the drawer.
    if (result.created) {
      await writeAdminAudit(admin, {
        actorUserId: userId,
        entityType: "preorder",
        entityId: args.preorderId,
        action: args.mode === "create" ? "hcp_match_create" : "hcp_match_link",
        changes: {
          hcp_customer_id: result.hcpCustomerId,
          hcp_job_id: result.hcpJobId,
          job_created: result.jobCreated,
        },
      })
    }

    // Every admin surface that renders hcp_customer_id needs to
    // refetch.
    revalidatePath("/admin")
    revalidatePath("/admin/preorders")
    revalidatePath("/admin/customers")
    return result
  })
}

// ---------------------------------------------------------------------------
// SEARCH: live HCP query for the "Link existing" tab
// ---------------------------------------------------------------------------
export async function searchHcpForMatchAction(args: {
  query: string
}): Promise<AdminActionResult<HcpMatchCandidate[]>> {
  return withAdmin(async () => {
    const q = args.query.trim()
    if (q.length < 2) return []
    const results = await searchCustomers(q)
    // Cap at 25 candidates — HCP's pagination can return hundreds
    // and the admin only scans the top few anyway. An admin who
    // needs more should refine the query.
    return results.slice(0, 25).map(toCandidate)
  })
}

// ---------------------------------------------------------------------------
// RESYNC: pull latest HCP state for an already-matched preorder
// ---------------------------------------------------------------------------
export async function resyncPreorderHcpMirrorAction(args: {
  preorderId: string
}): Promise<AdminActionResult<{ jobCount: number }>> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("preorders")
      .select("hcp_customer_id")
      .eq("id", args.preorderId)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (!data?.hcp_customer_id) {
      throw new Error(
        "Preorder is not matched to HCP yet — use Match to HCP first.",
      )
    }
    const res = await hydrateCustomer(String(data.hcp_customer_id))
    revalidatePath("/admin/preorders")
    revalidatePath("/admin/customers")
    return { jobCount: res.jobCount }
  })
}
