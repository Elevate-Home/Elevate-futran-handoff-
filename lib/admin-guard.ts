import "server-only"
import { createClient as createServerClient } from "@/lib/supabase/server"
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js"
import {
  ACCESS_LEVEL_ORDER,
  type AccessLevel,
  type SectionKey,
} from "@/lib/admin/employee-types"

/**
 * Centralized admin-only gate used by every admin route and server action.
 *
 * Returns the caller's auth user plus a service-role Supabase client that
 * can bypass RLS once the tier check has passed. Throws a tagged Error if
 * the caller is not signed in OR if their public.users.tier is anything
 * other than 'admin'. Callers translate that into either a redirect (for
 * pages) or a structured JSON error (for server actions / route handlers).
 *
 * The session check is cookie-bound; the tier lookup then uses the service
 * role client because we don't want a compromised RLS policy to also be
 * able to compromise the admin gate. Two independent trust boundaries.
 */
export type AdminContext = {
  userId: string
  userEmail: string | null
  admin: ReturnType<typeof createSupabaseAdminClient>
  // Phase 6.5: callers that need to distinguish admin-tier users from
  // employee-tier users (e.g. tech employees reaching /admin/tech)
  // can branch on this. For existing admin-tier callers nothing
  // changes — `tier === 'admin'` remains the norm.
  tier: "admin" | "employee"
}

export class AdminGateError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
    this.name = "AdminGateError"
  }
}

export async function requireAdmin(): Promise<AdminContext> {
  const supabase = await createServerClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    throw new AdminGateError("Not authenticated", 401)
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    throw new AdminGateError("Server configuration error", 500)
  }

  const admin = createSupabaseAdminClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // Tier lookup via admin client to bypass RLS. We cannot rely on the
  // user's own session because an attacker with a compromised cookie
  // for any user (not just admin) should not be able to impersonate an
  // admin just because they self-report tier='admin' somewhere.
  const { data: row, error: tierError } = await admin
    .from("users")
    .select("tier, email")
    .eq("id", user.id)
    .maybeSingle()

  if (tierError) {
    throw new AdminGateError(`Admin lookup failed: ${tierError.message}`, 500)
  }
  if (!row || row.tier !== "admin") {
    throw new AdminGateError("Forbidden", 403)
  }

  return {
    userId: user.id,
    userEmail: row.email ?? user.email ?? null,
    admin,
    tier: "admin",
  }
}

/**
 * Soft variant used by the root router page to decide whether to redirect
 * to /admin. Does not throw — returns `null` for non-admins.
 */
export async function getAdminContextOrNull(): Promise<AdminContext | null> {
  try {
    return await requireAdmin()
  } catch {
    return null
  }
}

/**
 * Phase 6.5 — section-aware gate.
 *
 * Unlike `requireAdmin`, this lets two classes of caller through:
 *
 *   1. Any user whose public.users.tier = 'admin'. Admins bypass every
 *      (section, required) check and receive the same AdminContext they
 *      always have. Existing `withSection` call-sites therefore keep
 *      working without code changes.
 *
 *   2. Any user whose public.users row is linked to an ACTIVE employee
 *      row AND whose employee_permissions.access_level for the given
 *      `section` meets or exceeds `required` (via ACCESS_LEVEL_ORDER).
 *      These
 *      callers also receive an AdminContext carrying the same
 *      service-role admin client — the gate itself is the security
 *      boundary, not the client. Downstream server actions that need
 *      to scope data to "this employee's customers" should key off
 *      ctx.userId and ctx.tier === 'employee'.
 *
 * Throws AdminGateError(401) if unauthenticated, AdminGateError(403)
 * if the caller doesn't qualify under either rule.
 *
 * Phase 7 rests on this: the tech console mounts under /admin/tech,
 * calls server actions wrapped in withSection("tech", "view"|"edit", ...),
 * and every tech employee seeded with the "tech" role template passes
 * without being promoted to admin tier.
 */
export async function requireSectionAccess(
  section: SectionKey,
  required: AccessLevel,
): Promise<AdminContext> {
  const supabase = await createServerClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    throw new AdminGateError("Not authenticated", 401)
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    throw new AdminGateError("Server configuration error", 500)
  }

  const admin = createSupabaseAdminClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // Single admin lookup: tier + email + linked employee id (if any).
  const { data: userRow, error: userErr } = await admin
    .from("users")
    .select("tier, email")
    .eq("id", user.id)
    .maybeSingle()
  if (userErr) {
    throw new AdminGateError(`Admin lookup failed: ${userErr.message}`, 500)
  }
  if (!userRow) {
    throw new AdminGateError("Forbidden", 403)
  }

  const baseEmail = (userRow.email as string | null) ?? user.email ?? null

  // Admins short-circuit the permission matrix.
  if (userRow.tier === "admin") {
    return {
      userId: user.id,
      userEmail: baseEmail,
      admin,
      tier: "admin",
    }
  }

  // Non-admin path: look up the linked employee row. If there is no
  // linked employee (or it is suspended/terminated), 403.
  const { data: empRow, error: empErr } = await admin
    .from("employees")
    .select("id, status, deleted_at")
    .eq("linked_user_id", user.id)
    .maybeSingle()
  if (empErr) {
    throw new AdminGateError(`Employee lookup failed: ${empErr.message}`, 500)
  }
  if (!empRow || empRow.deleted_at || empRow.status !== "active") {
    throw new AdminGateError("Forbidden", 403)
  }

  // Pull the permission row for this (employee, section). A missing row
  // is equivalent to access_level = 'none'.
  const { data: permRow, error: permErr } = await admin
    .from("employee_permissions")
    .select("access_level")
    .eq("employee_id", empRow.id as string)
    .eq("section_key", section)
    .maybeSingle()
  if (permErr) {
    throw new AdminGateError(
      `Permission lookup failed: ${permErr.message}`,
      500,
    )
  }

  const granted = ((permRow?.access_level as AccessLevel | undefined) ??
    "none") as AccessLevel
  // ACCESS_LEVEL_ORDER is an ordered array ["none","view",...,"admin"];
  // index position encodes seniority, so indexOf() is the comparator.
  // An unknown value falls through to -1 < n, which correctly denies.
  if (
    ACCESS_LEVEL_ORDER.indexOf(granted) < ACCESS_LEVEL_ORDER.indexOf(required)
  ) {
    throw new AdminGateError("Forbidden", 403)
  }

  return {
    userId: user.id,
    userEmail: baseEmail,
    admin,
    tier: "employee",
  }
}
