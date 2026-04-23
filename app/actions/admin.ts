"use server"

import { revalidatePath } from "next/cache"
import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"

// NOTE: `AdminActionResult` is intentionally NOT re-exported from this
// file. Next.js's "use server" directive requires every top-level export
// to be a callable server action, and the current compiler mis-handles
// `export type { ... }` re-exports by treating them as runtime exports —
// which 500s every route that loads this module with:
//   "Export AdminActionResult doesn't exist in target module"
// Consumers that need the type import it directly from
// `@/lib/admin/with-admin` (the canonical home for it).

// ---------------------------------------------------------------------------
// Types shared with the client UI
// ---------------------------------------------------------------------------
export type AdminUserRow = {
  id: string
  email: string | null
  full_name: string | null
  tier: string | null
  phone: string | null
  credits: number | null
  happy_number: number | null
  created_at: string | null
  updated_at: string | null
  last_sign_in_at: string | null
  avatar_url: string | null
}

export type ErrorLogRow = {
  id: string
  user_id: string | null
  user_email: string | null
  context: string
  message: string
  metadata: Record<string, unknown> | null
  created_at: string
}

// ---------------------------------------------------------------------------
// READ: list every user in the system with auth + profile data joined.
// ---------------------------------------------------------------------------
/**
 * Options for {@link listUsers}.
 *
 * @property includeStaff
 *   When `false` (default), rows with `tier IN ('admin', 'employee')` are
 *   excluded so the admin User Management view shows consumer accounts
 *   only. Staff live on their own surface (/admin/employees for the
 *   employees table + permission matrix, and the admin list is tied to
 *   Supabase `auth.users` role metadata — not `public.users.tier` — so
 *   there's nothing consumer-facing to manage for them anyway).
 *
 *   When `true`, the full raw list is returned. Used by the "Show staff"
 *   toggle in the User Management UI when an admin genuinely needs to
 *   inspect a staff row's profile (e.g. fixing a stale Happy Number or
 *   resetting credits for an employee's personal account).
 *
 *   Dashboard KPIs that count "all consumers" always pass false; debug
 *   + support tooling that needs a 1:1 reflection of public.users passes
 *   true.
 */
export type ListUsersOptions = {
  includeStaff?: boolean
}

export async function listUsers(
  options: ListUsersOptions = {},
): Promise<AdminActionResult<AdminUserRow[]>> {
  const { includeStaff = false } = options
  return withAdmin(async ({ admin }) => {
    // Pull the application profile rows first. RLS is bypassed because
    // we're on the service-role admin client.
    //
    // Staff filter: drop rows whose tier marks them as internal so the
    // consumer-facing admin list stops commingling employees and
    // customers. `normalizeTier()` collapses the legacy 'vip' value into
    // 'paid' on read, so the staff predicate only needs to cover the two
    // genuinely-staff tiers. When `includeStaff` is true we skip the
    // filter entirely rather than trying to add/remove it fluently,
    // because the supabase-js query builder doesn't ergonomically support
    // conditional predicate chaining without branching at the call site.
    let query = admin
      .from("users")
      .select(
        "id, email, full_name, tier, phone, credits, happy_number, created_at, updated_at, avatar_url",
      )
      .order("created_at", { ascending: false })

    if (!includeStaff) {
      // Use `.not("tier", "in", ...)` rather than two `.neq()` calls so
      // null-tier rows (unassigned accounts created via the signup flow
      // before tier columns existed in 010) still come through — .neq
      // against a set including null in some supabase-js builds has
      // been flaky. The string form matches the DB CHECK set.
      query = query.not("tier", "in", '("admin","employee")')
    }

    const { data: profileRows, error: pErr } = await query
    if (pErr) throw new Error(pErr.message)

    // Join last-sign-in from auth.users. listUsers paginates at 50 by
    // default; bumping perPage to 1000 covers every realistic scenario
    // for this product. If it ever needs more, switch to cursor-paging.
    const { data: authData, error: aErr } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    })
    if (aErr) throw new Error(aErr.message)
    const lastSignInById = new Map(
      authData.users.map((u) => [u.id, u.last_sign_in_at ?? null]),
    )

    const rows: AdminUserRow[] = (profileRows ?? []).map((r) => ({
      id: r.id as string,
      email: (r.email as string | null) ?? null,
      full_name: (r.full_name as string | null) ?? null,
      tier: (r.tier as string | null) ?? null,
      phone: (r.phone as string | null) ?? null,
      credits: (r.credits as number | null) ?? null,
      happy_number: (r.happy_number as number | null) ?? null,
      created_at: (r.created_at as string | null) ?? null,
      updated_at: (r.updated_at as string | null) ?? null,
      last_sign_in_at: lastSignInById.get(r.id as string) ?? null,
      avatar_url: (r.avatar_url as string | null) ?? null,
    }))

    return rows
  })
}

// ---------------------------------------------------------------------------
// WRITE: update a user's editable profile fields. Tier is gated to the
// known enum values from the 010 migration. Email changes are handled
// separately below because they require touching auth.users too.
// ---------------------------------------------------------------------------
// Canonical tier set. The DB CHECK (migration 010) still permits a legacy
// `"vip"` value, but the admin UI now only surfaces `free | paid | admin |
// employee`, and `normalizeTier` collapses any `"vip"` → `"paid"` on read.
// Dropping `"vip"` from the accepted write set means a stale client can't
// re-introduce the legacy value from this codepath.
const ALLOWED_TIERS = new Set(["free", "paid", "admin", "employee"])

export async function updateUser(args: {
  userId: string
  fields: Partial<{
    full_name: string | null
    phone: string | null
    tier: string
    credits: number
    happy_number: number | null
  }>
}): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin }) => {
    const patch: Record<string, unknown> = {}
    if ("full_name" in args.fields) patch.full_name = args.fields.full_name
    if ("phone" in args.fields) patch.phone = args.fields.phone
    if ("credits" in args.fields) patch.credits = args.fields.credits
    if ("happy_number" in args.fields)
      patch.happy_number = args.fields.happy_number
    if (args.fields.tier !== undefined) {
      if (!ALLOWED_TIERS.has(args.fields.tier)) {
        throw new Error(
          `Invalid tier "${args.fields.tier}". Allowed: ${[...ALLOWED_TIERS].join(", ")}`,
        )
      }
      patch.tier = args.fields.tier
    }
    if (Object.keys(patch).length === 0) return null
    patch.updated_at = new Date().toISOString()

    const { error } = await admin
      .from("users")
      .update(patch)
      .eq("id", args.userId)
    if (error) throw new Error(error.message)

    // If tier changed, mirror it into auth user_metadata so any downstream
    // read of the JWT sees the new tier without a full re-fetch.
    if (args.fields.tier !== undefined) {
      const { data: current } = await admin.auth.admin.getUserById(args.userId)
      const existingMeta = current?.user?.user_metadata ?? {}
      await admin.auth.admin.updateUserById(args.userId, {
        user_metadata: { ...existingMeta, tier: args.fields.tier },
      })
    }

    revalidatePath("/admin")
    return null
  })
}

// ---------------------------------------------------------------------------
// WRITE: change a user's email. Touches auth.users AND public.users so the
// two stay in sync (a drift here breaks the profile fetcher later).
// ---------------------------------------------------------------------------
export async function updateUserEmail(args: {
  userId: string
  newEmail: string
}): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin }) => {
    const email = args.newEmail.trim().toLowerCase()
    if (!email || !email.includes("@")) throw new Error("Invalid email")
    const { error: authErr } = await admin.auth.admin.updateUserById(args.userId, {
      email,
      email_confirm: true,
    })
    if (authErr) throw new Error(authErr.message)
    const { error: pErr } = await admin
      .from("users")
      .update({ email, updated_at: new Date().toISOString() })
      .eq("id", args.userId)
    if (pErr) throw new Error(pErr.message)
    revalidatePath("/admin")
    return null
  })
}

// ---------------------------------------------------------------------------
// WRITE: reset a user's password to a new value. Admin supplies the new
// password explicitly (either auto-generated in the UI or typed). We do
// NOT email a reset link -- the admin hands the credential over manually
// via whatever side channel they use (phone call, in-person, etc.).
// ---------------------------------------------------------------------------
export async function resetUserPassword(args: {
  userId: string
  newPassword: string
}): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin }) => {
    if (!args.newPassword || args.newPassword.length < 8) {
      throw new Error("Password must be at least 8 characters")
    }
    const { error } = await admin.auth.admin.updateUserById(args.userId, {
      password: args.newPassword,
    })
    if (error) throw new Error(error.message)
    return null
  })
}

// ---------------------------------------------------------------------------
// CREATE: provision a brand new user directly from the admin console.
// Skips email confirmation so the account is immediately usable.
// ---------------------------------------------------------------------------
export async function createUserAsAdmin(args: {
  email: string
  password: string
  tier: string
  fullName?: string
  phone?: string
}): Promise<AdminActionResult<{ userId: string }>> {
  return withAdmin(async ({ admin }) => {
    const email = args.email.trim().toLowerCase()
    if (!email || !email.includes("@")) throw new Error("Invalid email")
    if (!args.password || args.password.length < 8) {
      throw new Error("Password must be at least 8 characters")
    }
    if (!ALLOWED_TIERS.has(args.tier)) {
      throw new Error(`Invalid tier "${args.tier}"`)
    }

    const { data: created, error: aErr } = await admin.auth.admin.createUser({
      email,
      password: args.password,
      email_confirm: true,
      user_metadata: { tier: args.tier, full_name: args.fullName ?? null },
    })
    if (aErr || !created.user) {
      throw new Error(aErr?.message ?? "Failed to create auth user")
    }

    // Matching public.users row. Upsert so if a trigger already inserted
    // a baseline row we don't double-create.
    const { error: pErr } = await admin.from("users").upsert(
      {
        id: created.user.id,
        email,
        full_name: args.fullName ?? null,
        phone: args.phone ?? null,
        tier: args.tier,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    )
    if (pErr) {
      // Roll back the auth user to keep the two tables in sync. If this
      // second call ALSO fails we've got a dangling auth user, which the
      // admin can clean up from this same UI.
      await admin.auth.admin.deleteUser(created.user.id).catch(() => {})
      throw new Error(pErr.message)
    }

    revalidatePath("/admin")
    return { userId: created.user.id }
  })
}

// ---------------------------------------------------------------------------
// DELETE: remove a user completely (auth + public + cascading FK rows).
// public.users has ON DELETE CASCADE on its children so killing the row
// is sufficient for the app-layer cleanup; then we nuke the auth user.
// ---------------------------------------------------------------------------
export async function deleteUserAsAdmin(args: {
  userId: string
}): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin, userId: callerId }) => {
    if (args.userId === callerId) {
      throw new Error("You cannot delete your own admin account")
    }
    // Delete public.users first so its CASCADE fires. If this fails we
    // haven't touched auth yet.
    const { error: pErr } = await admin
      .from("users")
      .delete()
      .eq("id", args.userId)
    if (pErr) throw new Error(pErr.message)

    const { error: aErr } = await admin.auth.admin.deleteUser(args.userId)
    if (aErr) throw new Error(aErr.message)

    revalidatePath("/admin")
    return null
  })
}

// ---------------------------------------------------------------------------
// READ: recent error logs. Pulls from public.error_logs (created in the
// 010 migration) and joins the user's email for context.
// ---------------------------------------------------------------------------
export async function listErrorLogs(
  limit = 100,
): Promise<AdminActionResult<ErrorLogRow[]>> {
  return withAdmin(async ({ admin }) => {
    const clamped = Math.max(1, Math.min(500, limit))
    const { data, error } = await admin
      .from("error_logs")
      .select("id, user_id, context, message, metadata, created_at")
      .order("created_at", { ascending: false })
      .limit(clamped)
    if (error) throw new Error(error.message)

    // Attach email. Many rows will share the same user so we collect ids
    // first and do a single lookup.
    const ids = Array.from(
      new Set((data ?? []).map((r) => r.user_id).filter(Boolean) as string[]),
    )
    const emailById = new Map<string, string | null>()
    if (ids.length > 0) {
      const { data: userRows } = await admin
        .from("users")
        .select("id, email")
        .in("id", ids)
      for (const r of userRows ?? []) {
        emailById.set(r.id as string, (r.email as string | null) ?? null)
      }
    }

    const rows: ErrorLogRow[] = (data ?? []).map((r) => ({
      id: r.id as string,
      user_id: (r.user_id as string | null) ?? null,
      user_email: r.user_id ? emailById.get(r.user_id as string) ?? null : null,
      context: r.context as string,
      message: r.message as string,
      metadata: (r.metadata as Record<string, unknown> | null) ?? null,
      created_at: r.created_at as string,
    }))
    return rows
  })
}

// ---------------------------------------------------------------------------
// WRITE: delete an individual error log (lets admins clean up noise).
// ---------------------------------------------------------------------------
export async function deleteErrorLog(args: {
  id: string
}): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin }) => {
    const { error } = await admin.from("error_logs").delete().eq("id", args.id)
    if (error) throw new Error(error.message)
    revalidatePath("/admin")
    return null
  })
}

// ---------------------------------------------------------------------------
// WRITE: clear ALL error logs. Confirmation is handled in the UI.
// ---------------------------------------------------------------------------
export async function clearAllErrorLogs(): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin }) => {
    // delete everything — error_logs has a default uuid PK so `.neq('id', '')`
    // is a reliable "match all" without needing a truthy column.
    const { error } = await admin
      .from("error_logs")
      .delete()
      .not("id", "is", null)
    if (error) throw new Error(error.message)
    revalidatePath("/admin")
    return null
  })
}

// ---------------------------------------------------------------------------
// READ: set of user IDs + emails that have at least one preorder row.
// Used by the User Management page's "has preorder" filter. Kept as a
// dedicated action so we can swap it for a lighter query later without
// touching the rest of the UI.
// ---------------------------------------------------------------------------
export async function listPreorderOwnerKeys(): Promise<
  AdminActionResult<{ userIds: string[]; emails: string[] }>
> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("preorders")
      .select("user_id, email")
    if (error) throw new Error(error.message)
    const userIds = new Set<string>()
    const emails = new Set<string>()
    for (const r of data ?? []) {
      if (r.user_id) userIds.add(r.user_id as string)
      if (r.email) emails.add((r.email as string).toLowerCase())
    }
    return { userIds: Array.from(userIds), emails: Array.from(emails) }
  })
}

// ---------------------------------------------------------------------------
// DASHBOARD: aggregate operations metrics in a single server round-trip.
//
// Everything the /admin overview needs — KPI counts, revenue, recent
// signups, recent preorders, alerts — is computed here server-side so
// the client does one fetch instead of N parallel waterfalls. Reads
// existing tables only (users, preorders, error_logs); no new schema
// required for Phase 1. Sections whose backing tables don't exist yet
// (coupons, store) are returned as `0` / `[]` so the UI can render the
// KPI tile in a muted empty state without needing conditional layouts.
// ---------------------------------------------------------------------------

export type AdminDashboardSignup = {
  id: string
  email: string | null
  full_name: string | null
  tier: string | null
  created_at: string | null
}

export type AdminDashboardPreorder = {
  id: string
  email: string
  full_name: string
  amount_cents: number
  status: string
  created_at: string
}

export type AdminDashboardAlert = {
  severity: "info" | "warn" | "error"
  label: string
  count: number
  actionHref?: string
}

export type AdminDashboardStats = {
  counts: {
    totalUsers: number
    free: number
    paid: number
    vip: number
    employees: number
    admins: number
    activePreorders: number
    pendingApprovals: number
    openSupportIssues: number
  }
  revenueCents: number
  couponsRedeemed: number
  recentSignups: AdminDashboardSignup[]
  recentPreorders: AdminDashboardPreorder[]
  alerts: AdminDashboardAlert[]
}

export async function getAdminDashboardStats(): Promise<
  AdminActionResult<AdminDashboardStats>
> {
  return withAdmin(async ({ admin }) => {
    // Run all reads in parallel — no dependencies between them.
    const [
      usersRes,
      preordersRes,
      errorsLast24Res,
      errorsLast7Res,
      stalledInvoicedRes,
      missingContactRes,
      missingTierRes,
    ] = await Promise.all([
      admin
        .from("users")
        .select("id, email, full_name, tier, created_at")
        .order("created_at", { ascending: false }),
      admin
        .from("preorders")
        .select("id, email, full_name, amount_cents, status, created_at")
        .order("created_at", { ascending: false }),
      admin
        .from("error_logs")
        .select("id", { count: "exact", head: true })
        .gte(
          "created_at",
          new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        ),
      admin
        .from("error_logs")
        .select("id", { count: "exact", head: true })
        .gte(
          "created_at",
          new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
        ),
      admin
        .from("preorders")
        .select("id", { count: "exact", head: true })
        .eq("status", "invoiced")
        .lt(
          "created_at",
          new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
        ),
      admin
        .from("preorders")
        .select("id", { count: "exact", head: true })
        .or("phone.is.null,phone.eq."),
      admin
        .from("users")
        .select("id", { count: "exact", head: true })
        .is("tier", null),
    ])

    if (usersRes.error) throw new Error(usersRes.error.message)
    if (preordersRes.error) throw new Error(preordersRes.error.message)

    const users = usersRes.data ?? []
    const preorders = preordersRes.data ?? []

    // Tier rollup.
    const tierCounts: Record<string, number> = {}
    for (const u of users) {
      const k = (u.tier as string | null) ?? "unknown"
      tierCounts[k] = (tierCounts[k] ?? 0) + 1
    }

    // Preorder lifecycle rollups.
    const ACTIVE_PREORDER_STATUSES = new Set(["pending", "invoiced", "paid"])
    const activePreorders = preorders.filter((p) =>
      ACTIVE_PREORDER_STATUSES.has(p.status as string),
    ).length
    const revenueCents = preorders
      .filter((p) => p.status === "paid")
      .reduce((sum, p) => sum + ((p.amount_cents as number | null) ?? 0), 0)

    // Recent slices (top 5 of the already-sorted arrays).
    const recentSignups: AdminDashboardSignup[] = users.slice(0, 5).map((u) => ({
      id: u.id as string,
      email: (u.email as string | null) ?? null,
      full_name: (u.full_name as string | null) ?? null,
      tier: (u.tier as string | null) ?? null,
      created_at: (u.created_at as string | null) ?? null,
    }))
    const recentPreorders: AdminDashboardPreorder[] = preorders
      .slice(0, 5)
      .map((p) => ({
        id: p.id as string,
        email: p.email as string,
        full_name: p.full_name as string,
        amount_cents: (p.amount_cents as number | null) ?? 0,
        status: p.status as string,
        created_at: p.created_at as string,
      }))

    // Alerts — only surface when count > 0 so the panel stays quiet
    // when there's nothing to act on.
    const alerts: AdminDashboardAlert[] = []
    const errorsLast24 = errorsLast24Res.count ?? 0
    if (errorsLast24 > 0) {
      alerts.push({
        severity: errorsLast24 >= 10 ? "error" : "warn",
        label: "Errors logged in the last 24 hours",
        count: errorsLast24,
      })
    }
    const stalledInvoiced = stalledInvoicedRes.count ?? 0
    if (stalledInvoiced > 0) {
      alerts.push({
        severity: "warn",
        label: "Invoiced preorders stalled over 48 hours",
        count: stalledInvoiced,
      })
    }
    const missingContact = missingContactRes.count ?? 0
    if (missingContact > 0) {
      alerts.push({
        severity: "warn",
        label: "Preorders missing a phone number",
        count: missingContact,
      })
    }
    const missingTier = missingTierRes.count ?? 0
    if (missingTier > 0) {
      alerts.push({
        severity: "info",
        label: "Users with no tier assigned",
        count: missingTier,
        actionHref: "/admin/users",
      })
    }

    // `totalUsers` is the CONSUMER headline — free + paid + vip + any
    // row with a null/unknown tier. Staff (admin + employee) are
    // broken out as their own KPI cards on the dashboard, so rolling
    // them into the "Total users" card double-counts operations
    // headcount and inflates the top-of-funnel number every time we
    // onboard an employee. Subtracting them here keeps the card
    // aligned with what it visually claims to measure.
    const staffCount = (tierCounts.employee ?? 0) + (tierCounts.admin ?? 0)

    return {
      counts: {
        totalUsers: users.length - staffCount,
        free: tierCounts.free ?? 0,
        paid: tierCounts.paid ?? 0,
        vip: tierCounts.vip ?? 0,
        employees: tierCounts.employee ?? 0,
        admins: tierCounts.admin ?? 0,
        activePreorders,
        pendingApprovals: 0, // Phase 2: wired when coupons/approvals ship.
        openSupportIssues: errorsLast7Res.count ?? 0,
      },
      revenueCents,
      couponsRedeemed: 0, // Phase 2: wired when coupons table ships.
      recentSignups,
      recentPreorders,
      alerts,
    }
  })
}
