"use server"

import { revalidatePath } from "next/cache"
import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"
import type {
  PreorderRow,
  PreorderAssignee,
  PreorderStats,
  PreorderStatusHistoryRow,
} from "@/lib/admin/preorder-types"

/**
 * Admin-only server actions for the Phase 2 Preorders management page
 * and the Customer Lookup console.
 *
 * Every export is gated by `withAdmin()`, which re-runs `requireAdmin()`
 * server-side even though the parent page and layout have already done
 * so. That's intentional -- layouts and pages are independently
 * cacheable, so each action re-authorizes to prevent a poisoned
 * request from ever reaching the service-role Supabase client.
 *
 * Status semantics (after migration 017):
 *   pending          - legacy pre-Stripe rows (frozen)
 *   pending_payment  - Stripe Checkout created, awaiting payment
 *   payment_failed   - async payment failed
 *   paid             - $49 reservation fee collected
 *   invoiced         - HCP full-install invoice sent
 *   fulfilled        - install complete
 *   refunded         - money returned
 *   cancelled        - cancelled pre-install
 */

// ---------------------------------------------------------------------------
// Allowed status values. Kept in sync with the CHECK constraint in
// migration 017. Declared here (not in a shared module) so we only need
// to update one list when a new status is introduced.
// ---------------------------------------------------------------------------
const ALLOWED_STATUSES = new Set([
  "pending",
  "pending_payment",
  "payment_failed",
  "paid",
  "invoiced",
  "fulfilled",
  "refunded",
  "cancelled",
])

// NOTE: Row shapes (PreorderRow, PreorderAssignee, PreorderStats,
// PreorderStatusHistoryRow) live in `@/lib/admin/preorder-types`. They
// USED to be defined and exported here, but Next.js requires every
// export of a "use server" file to be a callable async server action,
// which made the build fail. The types are imported above for use in
// this file's return signatures.

// ---------------------------------------------------------------------------
// READ: list every preorder with the assignee already joined. One call
// returns everything the table AND the kanban need; both views slice
// the same source array client-side.
// ---------------------------------------------------------------------------
export async function listPreorders(): Promise<
  AdminActionResult<PreorderRow[]>
> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("preorders")
      .select(
        [
          "id",
          "user_id",
          "email",
          "full_name",
          "first_name",
          "last_name",
          "phone",
          "address",
          "city",
          "state",
          "zip",
          "amount_cents",
          "status",
          "source",
          "hcp_customer_id",
          "hcp_invoice_id",
          "stripe_session_id",
          "stripe_payment_intent_id",
          "assigned_to",
          "internal_notes",
          "install_target_start",
          "install_target_end",
          "tags",
          "metadata",
          "created_at",
          "updated_at",
          "paid_at",
        ].join(", "),
      )
      .order("created_at", { ascending: false })
    if (error) throw new Error(error.message)

    // Collect unique assignee ids and fetch their profiles in one go so
    // the table can show "Assigned: Jane K." without N+1 queries.
    const assigneeIds = Array.from(
      new Set(
        (data ?? [])
          .map((r: Record<string, unknown>) => r.assigned_to as string | null)
          .filter((v): v is string => typeof v === "string" && v.length > 0),
      ),
    )
    const profileById = new Map<
      string,
      { full_name: string | null; email: string | null }
    >()
    if (assigneeIds.length > 0) {
      const { data: profiles } = await admin
        .from("users")
        .select("id, full_name, email")
        .in("id", assigneeIds)
      for (const p of profiles ?? []) {
        profileById.set(p.id as string, {
          full_name: (p.full_name as string | null) ?? null,
          email: (p.email as string | null) ?? null,
        })
      }
    }

    const rows: PreorderRow[] = (data ?? []).map((r: Record<string, unknown>) => {
      const assignedTo = (r.assigned_to as string | null) ?? null
      const assignee = assignedTo ? profileById.get(assignedTo) : undefined
      return {
        id: r.id as string,
        user_id: (r.user_id as string | null) ?? null,
        email: (r.email as string) ?? "",
        full_name: (r.full_name as string) ?? "",
        first_name: (r.first_name as string | null) ?? null,
        last_name: (r.last_name as string | null) ?? null,
        phone: (r.phone as string | null) ?? null,
        address: (r.address as string | null) ?? null,
        city: (r.city as string | null) ?? null,
        state: (r.state as string | null) ?? null,
        zip: (r.zip as string | null) ?? null,
        amount_cents: (r.amount_cents as number) ?? 0,
        status: (r.status as string) ?? "pending",
        source: (r.source as string) ?? "preorder_funnel",
        hcp_customer_id: (r.hcp_customer_id as string | null) ?? null,
        hcp_invoice_id: (r.hcp_invoice_id as string | null) ?? null,
        stripe_session_id: (r.stripe_session_id as string | null) ?? null,
        stripe_payment_intent_id:
          (r.stripe_payment_intent_id as string | null) ?? null,
        assigned_to: assignedTo,
        assigned_to_name: assignee?.full_name ?? null,
        assigned_to_email: assignee?.email ?? null,
        internal_notes: (r.internal_notes as string | null) ?? null,
        install_target_start:
          (r.install_target_start as string | null) ?? null,
        install_target_end:
          (r.install_target_end as string | null) ?? null,
        tags: (r.tags as string[] | null) ?? [],
        metadata: (r.metadata as Record<string, unknown> | null) ?? {},
        created_at: (r.created_at as string) ?? "",
        updated_at: (r.updated_at as string) ?? "",
        paid_at: (r.paid_at as string | null) ?? null,
      }
    })
    return rows
  })
}

// ---------------------------------------------------------------------------
// WRITE: patch editable preorder fields. Intentionally narrow so a
// client-side bug can't accidentally overwrite the payment columns
// (stripe_*, paid_at, amount_cents) managed by the Stripe webhook.
// ---------------------------------------------------------------------------
export async function updatePreorder(args: {
  preorderId: string
  fields: Partial<{
    status: string
    assigned_to: string | null
    internal_notes: string | null
    install_target_start: string | null
    install_target_end: string | null
    tags: string[]
    phone: string | null
    address: string | null
    city: string | null
    state: string | null
    zip: string | null
    first_name: string | null
    last_name: string | null
    email: string
  }>
}): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    const patch: Record<string, unknown> = {}

    if (args.fields.status !== undefined) {
      if (!ALLOWED_STATUSES.has(args.fields.status)) {
        throw new Error(`Invalid preorder status "${args.fields.status}"`)
      }
      patch.status = args.fields.status
      // Mirror paid_at so the dashboard's revenue aggregation stays
      // consistent even when the admin flips status manually (e.g.
      // a cash deposit recorded outside Stripe).
      if (args.fields.status === "paid") {
        patch.paid_at = new Date().toISOString()
      }
    }

    if ("assigned_to" in args.fields) {
      patch.assigned_to = args.fields.assigned_to
    }
    if ("internal_notes" in args.fields) {
      patch.internal_notes = args.fields.internal_notes
    }
    if ("install_target_start" in args.fields) {
      patch.install_target_start = args.fields.install_target_start
    }
    if ("install_target_end" in args.fields) {
      patch.install_target_end = args.fields.install_target_end
    }
    if (args.fields.tags !== undefined) {
      patch.tags = args.fields.tags
    }
    if ("phone" in args.fields) patch.phone = args.fields.phone
    if ("address" in args.fields) patch.address = args.fields.address
    if ("city" in args.fields) patch.city = args.fields.city
    if ("state" in args.fields) {
      if (
        args.fields.state !== null &&
        args.fields.state !== undefined &&
        !/^[A-Z]{2}$/.test(args.fields.state)
      ) {
        throw new Error("State must be a 2-letter USPS code")
      }
      patch.state = args.fields.state
    }
    if ("zip" in args.fields) {
      if (
        args.fields.zip !== null &&
        args.fields.zip !== undefined &&
        !/^\d{5}(-\d{4})?$/.test(args.fields.zip)
      ) {
        throw new Error("ZIP must be 5 digits or 5+4")
      }
      patch.zip = args.fields.zip
    }
    if ("first_name" in args.fields) patch.first_name = args.fields.first_name
    if ("last_name" in args.fields) patch.last_name = args.fields.last_name
    if (args.fields.email !== undefined) {
      const email = args.fields.email.trim().toLowerCase()
      if (!email.includes("@")) throw new Error("Invalid email")
      patch.email = email
    }

    if (Object.keys(patch).length === 0) return null

    const { error } = await admin
      .from("preorders")
      .update(patch)
      .eq("id", args.preorderId)
    if (error) throw new Error(error.message)

    // Attribute the status change to the acting admin.
    //
    // The trigger in migration 016 auto-inserts a status_history row
    // on every status UPDATE, but it can't see who the caller is
    // because PostgREST doesn't let us set session GUCs via RPC
    // without a custom SECURITY DEFINER wrapper. The pragmatic
    // workaround: find the trigger-inserted row (most recent NULL-actor
    // row for this preorder with matching to_status) and stamp the
    // actor on it. Two extra round-trips, but correctness trumps
    // saving 20ms on a write that happens a few times an hour.
    //
    // Only runs when status was actually part of the patch; avoids
    // unnecessary work on pure notes/assignee edits.
    if (patch.status !== undefined) {
      const { data: recent } = await admin
        .from("preorder_status_history")
        .select("id, actor_user_id")
        .eq("preorder_id", args.preorderId)
        .eq("to_status", patch.status as string)
        .is("actor_user_id", null)
        .order("created_at", { ascending: false })
        .limit(1)
      const historyRowId = recent?.[0]?.id as string | undefined
      if (historyRowId) {
        await admin
          .from("preorder_status_history")
          .update({ actor_user_id: actorId })
          .eq("id", historyRowId)
      }
    }

    revalidatePath("/admin")
    revalidatePath("/admin/preorders")
    revalidatePath("/admin/customers")
    return null
  })
}

// ---------------------------------------------------------------------------
// CREATE: manually insert a preorder from the admin console (e.g. the
// customer called the office and the agent is typing it in). Bypasses
// Stripe entirely -- amount_cents defaults to $49 but the admin may
// override. Status defaults to 'paid' because the common use case is
// recording a check or cash payment the admin already took.
// ---------------------------------------------------------------------------
export async function createPreorderAsAdmin(args: {
  email: string
  firstName: string
  lastName: string
  phone: string
  address: string
  city: string
  state: string
  zip: string
  status?: string
  amountCents?: number
  assignedTo?: string | null
  internalNotes?: string | null
  tags?: string[]
}): Promise<AdminActionResult<{ preorderId: string }>> {
  return withAdmin(async ({ admin, userId: actorId }) => {
    const email = args.email.trim().toLowerCase()
    const firstName = args.firstName.trim()
    const lastName = args.lastName.trim()
    const phone = args.phone.trim()
    const address = args.address.trim()
    const city = args.city.trim()
    const state = args.state.trim().toUpperCase()
    const zip = args.zip.trim()
    const status = args.status ?? "paid"

    if (!email.includes("@")) throw new Error("Invalid email")
    if (!firstName || !lastName) throw new Error("First + last name required")
    if (!/^[A-Z]{2}$/.test(state)) throw new Error("State must be 2-letter code")
    if (!/^\d{5}(-\d{4})?$/.test(zip)) throw new Error("Invalid ZIP")
    if (!ALLOWED_STATUSES.has(status)) throw new Error("Invalid status")

    const amount = args.amountCents ?? 4900
    if (!Number.isFinite(amount) || amount < 0) {
      throw new Error("Amount must be a non-negative integer (cents)")
    }

    // Attempt to link to an existing user by email so the new preorder
    // shows up on that account's drawer immediately.
    const { data: existingUser } = await admin
      .from("users")
      .select("id")
      .eq("email", email)
      .maybeSingle()

    const { data: inserted, error } = await admin
      .from("preorders")
      .insert({
        user_id: (existingUser?.id as string | undefined) ?? null,
        email,
        first_name: firstName,
        last_name: lastName,
        full_name: `${firstName} ${lastName}`,
        phone,
        address,
        city,
        state,
        zip,
        amount_cents: amount,
        status,
        source: "preorder_funnel",
        assigned_to: args.assignedTo ?? null,
        internal_notes: args.internalNotes ?? null,
        tags: args.tags ?? [],
        paid_at: status === "paid" ? new Date().toISOString() : null,
      })
      .select("id")
      .single()

    if (error || !inserted) throw new Error(error?.message ?? "Insert failed")

    // Stamp the actor on the trigger-inserted history row for the
    // initial INSERT. Same pattern as updatePreorder -- the trigger
    // auto-inserts a NULL-actor row because we can't pass session
    // GUCs through PostgREST.
    const { data: recent } = await admin
      .from("preorder_status_history")
      .select("id")
      .eq("preorder_id", inserted.id as string)
      .is("actor_user_id", null)
      .order("created_at", { ascending: false })
      .limit(1)
    const historyRowId = recent?.[0]?.id as string | undefined
    if (historyRowId) {
      await admin
        .from("preorder_status_history")
        .update({ actor_user_id: actorId })
        .eq("id", historyRowId)
    }

    revalidatePath("/admin")
    revalidatePath("/admin/preorders")
    return { preorderId: inserted.id as string }
  })
}

// ---------------------------------------------------------------------------
// DELETE: remove a preorder. Preferred path is "cancelled" or "refunded"
// status, NOT physical deletion, so the status-history audit stays
// intact. We still support delete for test rows and duplicates.
// ---------------------------------------------------------------------------
export async function deletePreorder(args: {
  preorderId: string
}): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin }) => {
    const { error } = await admin
      .from("preorders")
      .delete()
      .eq("id", args.preorderId)
    if (error) throw new Error(error.message)
    revalidatePath("/admin")
    revalidatePath("/admin/preorders")
    return null
  })
}

// ---------------------------------------------------------------------------
// READ: roster of people who may be assigned a preorder (employees +
// admins). Used by the assignment dropdown in the drawer and the
// kanban card context menu.
// ---------------------------------------------------------------------------
export async function listPreorderAssignees(): Promise<
  AdminActionResult<PreorderAssignee[]>
> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("users")
      .select("id, email, full_name, tier")
      .in("tier", ["employee", "admin"])
      .order("full_name", { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? []).map((r) => ({
      id: r.id as string,
      email: (r.email as string | null) ?? null,
      full_name: (r.full_name as string | null) ?? null,
      tier: r.tier as string,
    }))
  })
}

// ---------------------------------------------------------------------------
// READ: full status-change history for a single preorder. Joins the
// actor's profile for display. Oldest transitions last (DESC by
// created_at) so the drawer shows newest first without re-sorting.
// ---------------------------------------------------------------------------
export async function listPreorderStatusHistory(args: {
  preorderId: string
}): Promise<AdminActionResult<PreorderStatusHistoryRow[]>> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("preorder_status_history")
      .select(
        "id, preorder_id, from_status, to_status, actor_user_id, note, created_at",
      )
      .eq("preorder_id", args.preorderId)
      .order("created_at", { ascending: false })
    if (error) throw new Error(error.message)

    const actorIds = Array.from(
      new Set(
        (data ?? [])
          .map((r: Record<string, unknown>) => r.actor_user_id as string | null)
          .filter((v): v is string => typeof v === "string" && v.length > 0),
      ),
    )
    const actorById = new Map<
      string,
      { full_name: string | null; email: string | null }
    >()
    if (actorIds.length > 0) {
      const { data: actors } = await admin
        .from("users")
        .select("id, full_name, email")
        .in("id", actorIds)
      for (const a of actors ?? []) {
        actorById.set(a.id as string, {
          full_name: (a.full_name as string | null) ?? null,
          email: (a.email as string | null) ?? null,
        })
      }
    }

    return (data ?? []).map((r: Record<string, unknown>) => {
      const actor = r.actor_user_id
        ? actorById.get(r.actor_user_id as string)
        : undefined
      return {
        id: r.id as string,
        preorder_id: r.preorder_id as string,
        from_status: (r.from_status as string | null) ?? null,
        to_status: r.to_status as string,
        actor_user_id: (r.actor_user_id as string | null) ?? null,
        actor_name: actor?.full_name ?? null,
        actor_email: actor?.email ?? null,
        note: (r.note as string | null) ?? null,
        created_at: r.created_at as string,
      }
    })
  })
}

// ---------------------------------------------------------------------------
// READ: aggregate metrics for the stats strip at the top of /admin/preorders.
// Computed in JS over the already-loaded rows rather than a second DB
// round-trip because the row count is small (dozens to low thousands).
// Taking it off the wire would only help when we exceed ~10k rows, and
// the dashboard action can absorb that split later.
// ---------------------------------------------------------------------------
export async function getPreorderStats(): Promise<
  AdminActionResult<PreorderStats>
> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("preorders")
      .select("status, amount_cents, created_at")
    if (error) throw new Error(error.message)

    const now = Date.now()
    const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000
    const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000
    const fortyEightHoursAgo = now - 48 * 60 * 60 * 1000

    const byStatus: Record<string, number> = {}
    let revenueCents = 0
    let collectedCents = 0
    let refundedCents = 0
    let last7Days = 0
    let last30Days = 0
    let awaitingActionCount = 0

    for (const r of data ?? []) {
      const status = (r.status as string) ?? "unknown"
      const amount = (r.amount_cents as number | null) ?? 0
      const createdAtMs = r.created_at
        ? new Date(r.created_at as string).getTime()
        : 0

      byStatus[status] = (byStatus[status] ?? 0) + 1

      if (
        status === "paid" ||
        status === "invoiced" ||
        status === "fulfilled"
      ) {
        revenueCents += amount
      }
      if (status === "paid" || status === "fulfilled") {
        collectedCents += amount
      }
      if (status === "refunded") {
        refundedCents += amount
      }

      if (createdAtMs >= sevenDaysAgo) last7Days += 1
      if (createdAtMs >= thirtyDaysAgo) last30Days += 1

      if (status === "pending_payment" || status === "payment_failed") {
        awaitingActionCount += 1
      } else if (status === "invoiced" && createdAtMs < fortyEightHoursAgo) {
        // Stalled invoices (no state change in 48h+) are work the admin
        // needs to clear.
        awaitingActionCount += 1
      }
    }

    return {
      total: (data ?? []).length,
      byStatus,
      revenueCents,
      collectedCents,
      refundedCents,
      last7Days,
      last30Days,
      awaitingActionCount,
    }
  })
}

// NOTE: Customer Lookup lives in its own file at
// `app/actions/admin-customers.ts` -- the canonical `searchCustomers`
// action and `CustomerLookupResult` type are defined there. A second
// implementation used to live in this file but caused two problems:
//   1. An `export type CustomerLookupResult` inside a "use server"
//      module triggered Turbopack to attempt to register the type as a
//      server action, failing the build with
//      `Export CustomerLookupResult doesn't exist in target module`.
//   2. Having two divergent implementations of the same action meant
//      bug fixes drifted between them.
// The block below was removed so there is exactly one implementation.
// If you land here expecting to find `searchCustomers`, look in
// `app/actions/admin-customers.ts`.


