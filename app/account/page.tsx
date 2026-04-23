import { redirect } from "next/navigation"
import { createClient as createServerClient } from "@/lib/supabase/server"
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js"

import {
  ROLE_TEMPLATES,
  SECTION_LABELS,
  ACCESS_LEVEL_LABELS,
  type AccessLevel,
  type SectionKey,
  type TemplateKey,
} from "@/lib/admin/employee-types"
import { AccountView, type AccountViewData } from "@/components/account/account-view"
import { normalizeTier } from "@/lib/tier-label"

/**
 * Shared /account page.
 *
 * One route, tier-aware content:
 *
 *   - Staff (tier = 'admin' or 'employee') see profile + role/permissions
 *     summary + assigned-jobs counter + app info + sign-out. The
 *     assigned-jobs block is only meaningful for employees with a tech
 *     permission; admins see the same number (always zero unless they
 *     also happen to be linked as a tech employee), and we surface a
 *     direct link back to the appropriate console.
 *
 *   - Consumers (tier = 'free' | 'paid' | 'vip') see profile + membership
 *     status + sign-out. No role/permission view — they don't have a
 *     permissions matrix.
 *
 *   - Signed-out visitors are bounced to /. We never render a stub that
 *     asks them to sign in; the root landing already handles that.
 *
 * Trust boundary:
 *   The page runs on the server, reads the session via the cookie-bound
 *   Supabase SSR client, then uses a service-role client for the follow-
 *   up lookups (employees, employee_permissions, job_assignments count).
 *   That mirrors the /tech layout and /admin layout patterns — a single
 *   trust model, so there's no confusion about which client is allowed
 *   to read which table.
 */

export const dynamic = "force-dynamic"

export default async function AccountPage() {
  // --- Step 1: session + auth user ------------------------------------
  //
  // Cookie-bound SSR client. Using getUser() (not getSession()) so we
  // re-validate the JWT on every request; getSession() can return a
  // stale session cached in the cookie until next refresh.
  const supabase = await createServerClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) redirect("/")

  // --- Step 2: service-role client for follow-up lookups --------------
  //
  // Same pattern as requireSectionAccess(): we keep the tier check on
  // a privileged client so a compromised RLS policy can't leak wrong
  // data into the account summary.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    // Fall back to a minimal, consumer-shaped view rather than crashing.
    // This is a misconfigured-env scenario — the rest of the app would
    // also be broken — but rendering nothing is friendlier than a 500.
    return (
      <AccountView
        data={{
          kind: "consumer",
          userId: user.id,
          fullName: null,
          email: user.email ?? null,
          phone: null,
          avatarUrl: null,
          tier: "free",
          commitSha: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
        }}
      />
    )
  }
  const admin = createSupabaseAdminClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // --- Step 3: load the users row -------------------------------------
  const { data: userRow } = await admin
    .from("users")
    .select("tier, full_name, email, phone, avatar_url")
    .eq("id", user.id)
    .maybeSingle()

  // `normalizeTier` folds the legacy `"vip"` DB value into `"paid"` and
  // maps staff tiers (admin/employee) through as-is. This is the single
  // place where raw `users.tier` enters the AccountView, so normalizing
  // here means every downstream branch (consumer kind vs staff kind) sees
  // the narrow `UserTier` set.
  const tier = normalizeTier(userRow?.tier as string | null | undefined)
  const email = (userRow?.email as string | null) ?? user.email ?? null
  const fullName = (userRow?.full_name as string | null) ?? null
  const phone = (userRow?.phone as string | null) ?? null
  const avatarUrl = (userRow?.avatar_url as string | null) ?? null
  const commitSha =
    process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null

  // --- Step 4: consumer branch ----------------------------------------
  if (tier !== "admin" && tier !== "employee") {
    return (
      <AccountView
        data={{
          kind: "consumer",
          userId: user.id,
          fullName,
          email,
          phone,
          avatarUrl,
          tier,
          commitSha,
        }}
      />
    )
  }

  // --- Step 5: staff branch — enrich with employee + jobs context -----
  //
  // Admins who are ALSO linked as an employee (rare but possible when
  // the CEO is also on the tech roster) will get the fuller employee
  // view; pure admins just see their role as "Platform admin" with a
  // blank permissions matrix and a link back to /admin.

  // 5a. Employee row (if any).
  const { data: empRow } = await admin
    .from("employees")
    .select("id, role_template, title, status, deleted_at")
    .eq("linked_user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle()

  const employeeId = (empRow?.id as string | null) ?? null
  const roleTemplate = (empRow?.role_template as TemplateKey | null) ?? null
  const jobTitle = (empRow?.title as string | null) ?? null

  // 5b. Permissions matrix — only meaningful when a linked employee
  //     row exists. Admins without a linked employee row get a
  //     synthetic "admin of everything" permissions list built from
  //     SECTION_LABELS so the matrix isn't empty.
  let permissions: Array<{ section: SectionKey; level: AccessLevel }> = []
  if (tier === "admin" && !employeeId) {
    permissions = (Object.keys(SECTION_LABELS) as SectionKey[]).map((s) => ({
      section: s,
      level: "admin" as AccessLevel,
    }))
  } else if (employeeId) {
    // Prefer the stored override rows; fall back to the role template
    // defaults for any section without an explicit row. This matches
    // how requireSectionAccess resolves a missing row to 'none' — we
    // just render 'none' too, which is honest.
    const { data: permRows } = await admin
      .from("employee_permissions")
      .select("section_key, access_level")
      .eq("employee_id", employeeId)

    const byKey = new Map<SectionKey, AccessLevel>()
    for (const r of permRows ?? []) {
      byKey.set(
        r.section_key as SectionKey,
        (r.access_level as AccessLevel) ?? "none",
      )
    }
    // Build the full matrix in a stable order (SECTION_LABELS iteration).
    permissions = (Object.keys(SECTION_LABELS) as SectionKey[]).map((s) => ({
      section: s,
      level: byKey.get(s) ?? "none",
    }))
  }

  // 5c. Assigned jobs counter. Wrapped in try/catch so a missing
  //     migration (e.g., scripts/033 not yet applied) shows "—" in
  //     the UI instead of 500'ing the whole account page. The error
  //     will surface where it belongs: on /tech/my-jobs.
  let assignedActiveCount: number | null = null
  try {
    const { count, error } = await admin
      .from("job_assignments")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
    assignedActiveCount = error ? null : (count ?? 0)
  } catch {
    assignedActiveCount = null
  }

  const data: AccountViewData = {
    kind: "staff",
    userId: user.id,
    fullName,
    email,
    phone,
    avatarUrl,
    tier: tier as "admin" | "employee",
    jobTitle,
    roleTemplate,
    roleLabel:
      tier === "admin" && !employeeId
        ? "Platform administrator"
        : (roleTemplate && ROLE_TEMPLATES[roleTemplate]?.label) || "Employee",
    roleDescription:
      tier === "admin" && !employeeId
        ? "Full access to every admin section. Permissions checks are short-circuited by the admin tier gate."
        : (roleTemplate && ROLE_TEMPLATES[roleTemplate]?.description) ||
          "No role template on file for this employee. Contact an admin to assign one.",
    permissions,
    assignedActiveCount,
    commitSha,
    // Admin-or-admin-override employees get a link back to /admin; a
    // pure tech employee gets a link to /tech/console. The button text
    // differs in the client view.
    primaryConsoleHref: tier === "admin" ? "/admin" : "/tech/console",
  }

  return <AccountView data={data} />
}
