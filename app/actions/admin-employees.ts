"use server"

import { revalidatePath } from "next/cache"
import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"
import {
  ROLE_TEMPLATES,
  SECTION_KEYS,
  type AccessLevel,
  type EmployeeAuditRow,
  type EmployeePermissionRow,
  type EmployeeRow,
  type EmployeeStats,
  type EmployeeStatus,
  type SectionKey,
  type TemplateKey,
} from "@/lib/admin/employee-types"

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

async function resolveUserNames(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  ids: Array<string | null | undefined>,
): Promise<Map<string, { full_name: string | null; email: string | null }>> {
  const unique = Array.from(
    new Set(ids.filter((v): v is string => typeof v === "string" && v.length > 0)),
  )
  const map = new Map<string, { full_name: string | null; email: string | null }>()
  if (unique.length === 0) return map
  const { data } = await admin
    .from("users")
    .select("id, full_name, email")
    .in("id", unique)
  for (const u of data ?? []) {
    map.set(u.id as string, {
      full_name: (u.full_name as string | null) ?? null,
      email: (u.email as string | null) ?? null,
    })
  }
  return map
}

// Materialize a template's permissions into rows suitable for INSERT.
function templateToPermissionInserts(
  employeeId: string,
  template: TemplateKey,
  actorId: string | null,
): Array<{
  employee_id: string
  section_key: SectionKey
  access_level: AccessLevel
  granted_by: string | null
}> {
  const tpl = ROLE_TEMPLATES[template]
  return SECTION_KEYS.map((key) => ({
    employee_id: employeeId,
    section_key: key,
    access_level: tpl.permissions[key],
    granted_by: actorId,
  }))
}

async function writeAudit(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  row: {
    employee_id: string | null
    actor_user_id: string | null
    action: string
    changes?: Record<string, unknown>
    note?: string | null
  },
) {
  try {
    await admin.from("employee_audit").insert({
      employee_id: row.employee_id,
      actor_user_id: row.actor_user_id,
      action: row.action,
      changes: row.changes ?? {},
      note: row.note ?? null,
    })
  } catch {
    // Audit failures are never fatal to the underlying action.
  }
}

/**
 * Reconcile a given auth user's `public.users.tier` against the
 * current state of `employees` rows pointing at them.
 *
 * Rules (mirror scripts/033_backfill_employee_tiers_v2.sql):
 *   - If the user has ANY active (status='active', deleted_at IS NULL)
 *     employees row whose linked_user_id equals their auth id, their
 *     tier must be 'employee' — unless it's already 'admin', which we
 *     never downgrade.
 *   - Otherwise, if their tier is currently 'employee', we drop it
 *     back to 'free'. 'admin' and other tiers are left untouched.
 *   - A no-op if the user is already at the correct tier, so calling
 *     this on every mutation path is cheap.
 *
 * This function is the single source of truth for employee-tier sync
 * on the write path. Every action that can change whether a user is
 * an active linked employee (create, update, status, delete) calls
 * this helper for each affected user id.
 */
async function syncLinkedUserTier(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  authUserId: string | null | undefined,
): Promise<void> {
  if (!authUserId) return

  // Is there an active employees row linking this user right now?
  const { data: activeLinks, error: linkErr } = await admin
    .from("employees")
    .select("id")
    .eq("linked_user_id", authUserId)
    .eq("status", "active")
    .is("deleted_at", null)
    .limit(1)
  if (linkErr) throw new Error(linkErr.message)
  const isActiveEmployee = (activeLinks ?? []).length > 0

  // Read current tier so we can no-op when already correct.
  const { data: userRow, error: userErr } = await admin
    .from("users")
    .select("tier")
    .eq("id", authUserId)
    .maybeSingle()
  if (userErr) throw new Error(userErr.message)
  if (!userRow) return // Linked to an auth id with no public.users row.

  const currentTier = userRow.tier as string | null

  // Never downgrade an admin. Admins outrank "employee" for routing.
  if (currentTier === "admin") return

  if (isActiveEmployee) {
    if (currentTier === "employee") return
    const { error } = await admin
      .from("users")
      .update({ tier: "employee" })
      .eq("id", authUserId)
    if (error) throw new Error(error.message)
  } else {
    // Only clean up OUR tier — leave 'free', 'paid', etc. alone so
    // this helper never interferes with billing-driven tier changes.
    if (currentTier !== "employee") return
    const { error } = await admin
      .from("users")
      .update({ tier: "free" })
      .eq("id", authUserId)
    if (error) throw new Error(error.message)
  }
}

// ---------------------------------------------------------------------------
// READ: list employees
// ---------------------------------------------------------------------------
export async function listEmployees(): Promise<
  AdminActionResult<EmployeeRow[]>
> {
  return withAdmin(async ({ admin }) => {
    const { data: rows, error } = await admin
      .from("employees")
      .select("*")
      .is("deleted_at", null)
      .order("status", { ascending: true })
      .order("full_name", { ascending: true })
    if (error) throw new Error(error.message)

    const employees = (rows ?? []) as EmployeeRow[]
    if (employees.length === 0) return []

    // Bulk fetch permissions for the returned set.
    const ids = employees.map((e) => e.id)
    const { data: permsData } = await admin
      .from("employee_permissions")
      .select("*")
      .in("employee_id", ids)
    const permsByEmployee = new Map<string, EmployeePermissionRow[]>()
    for (const p of (permsData ?? []) as EmployeePermissionRow[]) {
      const arr = permsByEmployee.get(p.employee_id) ?? []
      arr.push(p)
      permsByEmployee.set(p.employee_id, arr)
    }

    // Resolve every user reference we attach to the row.
    const names = await resolveUserNames(admin, [
      ...employees.map((e) => e.linked_user_id),
      ...employees.map((e) => e.created_by),
      ...employees.map((e) => e.updated_by),
    ])

    return employees.map((e) => {
      const linked = e.linked_user_id ? names.get(e.linked_user_id) : null
      const createdBy = e.created_by ? names.get(e.created_by) : null
      const updatedBy = e.updated_by ? names.get(e.updated_by) : null
      return {
        ...e,
        linked_user_email: linked?.email ?? null,
        linked_user_full_name: linked?.full_name ?? null,
        created_by_name: createdBy?.full_name ?? createdBy?.email ?? null,
        updated_by_name: updatedBy?.full_name ?? updatedBy?.email ?? null,
        permissions: permsByEmployee.get(e.id) ?? [],
      }
    })
  })
}

// ---------------------------------------------------------------------------
// READ: stats strip
// ---------------------------------------------------------------------------
export async function getEmployeeStats(): Promise<
  AdminActionResult<EmployeeStats>
> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("employees")
      .select("status, role_template, linked_user_id")
      .is("deleted_at", null)
    if (error) throw new Error(error.message)

    const stats: EmployeeStats = {
      totalActive: 0,
      totalSuspended: 0,
      totalTerminated: 0,
      byTemplate: {
        manager: 0,
        dispatcher: 0,
        tech: 0,
        support: 0,
        viewer: 0,
      },
      linkedToAuth: 0,
      unlinked: 0,
    }
    for (const row of (data ?? []) as Array<{
      status: EmployeeStatus
      role_template: TemplateKey
      linked_user_id: string | null
    }>) {
      if (row.status === "active") stats.totalActive += 1
      else if (row.status === "suspended") stats.totalSuspended += 1
      else if (row.status === "terminated") stats.totalTerminated += 1

      if (row.role_template in stats.byTemplate) {
        stats.byTemplate[row.role_template] += 1
      }
      if (row.linked_user_id) stats.linkedToAuth += 1
      else stats.unlinked += 1
    }
    return stats
  })
}

// ---------------------------------------------------------------------------
// READ: audit timeline for one employee
// ---------------------------------------------------------------------------
export async function listEmployeeAudit(
  employeeId: string,
): Promise<AdminActionResult<EmployeeAuditRow[]>> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("employee_audit")
      .select("*")
      .eq("employee_id", employeeId)
      .order("created_at", { ascending: false })
      .limit(100)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as EmployeeAuditRow[]

    const names = await resolveUserNames(admin, rows.map((r) => r.actor_user_id))
    return rows.map((r) => {
      const n = r.actor_user_id ? names.get(r.actor_user_id) : null
      return {
        ...r,
        actor_name: n?.full_name ?? null,
        actor_email: n?.email ?? null,
      }
    })
  })
}

// ---------------------------------------------------------------------------
// READ: candidate auth users for linking
// ---------------------------------------------------------------------------
// Used by the drawer's "Link to auth user" picker. Returns every
// public.users row that isn't already linked to another employee,
// sorted by full_name.
export async function listLinkableAuthUsers(
  excludeEmployeeId: string | null,
): Promise<
  AdminActionResult<
    Array<{ id: string; email: string | null; full_name: string | null }>
  >
> {
  return withAdmin(async ({ admin }) => {
    const { data: takenRows } = await admin
      .from("employees")
      .select("id, linked_user_id")
      .not("linked_user_id", "is", null)
      .is("deleted_at", null)

    const takenIds = new Set<string>()
    for (const r of (takenRows ?? []) as Array<{
      id: string
      linked_user_id: string | null
    }>) {
      if (r.linked_user_id && r.id !== excludeEmployeeId) takenIds.add(r.linked_user_id)
    }

    const { data, error } = await admin
      .from("users")
      .select("id, email, full_name")
      .order("full_name", { ascending: true })
      .limit(500)
    if (error) throw new Error(error.message)

    return (data ?? [])
      .filter((u: { id: string }) => !takenIds.has(u.id))
      .map((u: { id: string; email: string | null; full_name: string | null }) => ({
        id: u.id,
        email: u.email,
        full_name: u.full_name,
      }))
  })
}

// ---------------------------------------------------------------------------
// CREATE
// ---------------------------------------------------------------------------

export type CreateEmployeeInput = {
  full_name: string
  email: string
  phone?: string | null
  title?: string | null
  role_template: TemplateKey
  linked_user_id?: string | null
  internal_notes?: string
}

export async function createEmployee(
  input: CreateEmployeeInput,
): Promise<AdminActionResult<EmployeeRow>> {
  return withAdmin(async ({ admin, userId }) => {
    const name = (input.full_name ?? "").trim()
    const email = (input.email ?? "").trim().toLowerCase()
    if (!name) throw new Error("Full name is required")
    if (!email) throw new Error("Email is required")
    if (!ROLE_TEMPLATES[input.role_template]) {
      throw new Error(`Unknown role template: ${input.role_template}`)
    }

    const { data: inserted, error } = await admin
      .from("employees")
      .insert({
        full_name: name,
        email,
        phone: input.phone?.trim() || null,
        title: input.title?.trim() || null,
        role_template: input.role_template,
        linked_user_id: input.linked_user_id || null,
        internal_notes: (input.internal_notes ?? "").trim(),
        status: "active",
        created_by: userId,
        updated_by: userId,
      })
      .select("*")
      .single()

    if (error || !inserted) {
      throw new Error(error?.message ?? "Failed to create employee")
    }

    const row = inserted as EmployeeRow

    // Materialize template permissions as their own rows so admins can
    // override individual cells later without touching the template.
    const permInserts = templateToPermissionInserts(
      row.id,
      input.role_template,
      userId,
    )
    const { error: permErr } = await admin
      .from("employee_permissions")
      .insert(permInserts)
    if (permErr) {
      // If permissions failed to seed, roll back the employee row so we
      // don't leave a half-configured seat.
      await admin.from("employees").delete().eq("id", row.id)
      throw new Error(`Failed to seed permissions: ${permErr.message}`)
    }

    await writeAudit(admin, {
      employee_id: row.id,
      actor_user_id: userId,
      action: "created",
      changes: {
        email: row.email,
        role_template: row.role_template,
        linked_user_id: row.linked_user_id,
      },
    })

    // New employee is created with status='active' by default, so any
    // linked auth user needs to be bumped to tier='employee' for the
    // app router at app/page.tsx to route them to /tech/console.
    await syncLinkedUserTier(admin, row.linked_user_id)

    revalidatePath("/admin/employees")
    return row
  })
}

// ---------------------------------------------------------------------------
// UPDATE: core fields
// ---------------------------------------------------------------------------

export type UpdateEmployeeInput = {
  id: string
  full_name?: string
  email?: string
  phone?: string | null
  title?: string | null
  linked_user_id?: string | null
  internal_notes?: string
}

export async function updateEmployee(
  input: UpdateEmployeeInput,
): Promise<AdminActionResult<EmployeeRow>> {
  return withAdmin(async ({ admin, userId }) => {
    // Capture the OLD linked_user_id before the update so we can
    // reconcile that user's tier too if the link is being reassigned.
    // Example: moving the link from user A to user B means A must be
    // demoted to 'free' and B promoted to 'employee' in one pass.
    let previousLinkedUserId: string | null = null
    if ("linked_user_id" in input) {
      const { data: before } = await admin
        .from("employees")
        .select("linked_user_id")
        .eq("id", input.id)
        .maybeSingle()
      previousLinkedUserId = (before?.linked_user_id as string | null) ?? null
    }

    const patch: Record<string, unknown> = { updated_by: userId }

    if (typeof input.full_name === "string") {
      const v = input.full_name.trim()
      if (!v) throw new Error("Full name cannot be empty")
      patch.full_name = v
    }
    if (typeof input.email === "string") {
      const v = input.email.trim().toLowerCase()
      if (!v) throw new Error("Email cannot be empty")
      patch.email = v
    }
    if ("phone" in input) patch.phone = input.phone?.trim() || null
    if ("title" in input) patch.title = input.title?.trim() || null
    if ("linked_user_id" in input) patch.linked_user_id = input.linked_user_id || null
    if (typeof input.internal_notes === "string") {
      patch.internal_notes = input.internal_notes
    }

    const { data, error } = await admin
      .from("employees")
      .update(patch)
      .eq("id", input.id)
      .select("*")
      .single()
    if (error || !data) throw new Error(error?.message ?? "Employee not found")

    await writeAudit(admin, {
      employee_id: input.id,
      actor_user_id: userId,
      action: "updated",
      changes: patch,
    })

    // Reconcile tiers on both sides of the link change. If the link
    // didn't change, we still call sync for the current user (which
    // no-ops when already correct) so any drift from direct DB edits
    // gets healed opportunistically.
    const updatedRow = data as EmployeeRow
    if ("linked_user_id" in input) {
      if (previousLinkedUserId && previousLinkedUserId !== updatedRow.linked_user_id) {
        await syncLinkedUserTier(admin, previousLinkedUserId)
      }
    }
    await syncLinkedUserTier(admin, updatedRow.linked_user_id)

    revalidatePath("/admin/employees")
    return updatedRow
  })
}

// ---------------------------------------------------------------------------
// UPDATE: status (suspend / reactivate / terminate)
// ---------------------------------------------------------------------------

export async function setEmployeeStatus(
  input: { id: string; status: EmployeeStatus; note?: string | null },
): Promise<AdminActionResult<EmployeeRow>> {
  return withAdmin(async ({ admin, userId }) => {
    const { data, error } = await admin
      .from("employees")
      .update({ status: input.status, updated_by: userId })
      .eq("id", input.id)
      .select("*")
      .single()
    if (error || !data) throw new Error(error?.message ?? "Employee not found")

    await writeAudit(admin, {
      employee_id: input.id,
      actor_user_id: userId,
      action: `status_${input.status}`,
      changes: { status: input.status },
      note: input.note ?? null,
    })

    // Status transitions are the most common reason a linked user
    // should flip between 'employee' and 'free' (suspend/terminate
    // drops them; reactivate promotes them again).
    const updatedRow = data as EmployeeRow
    await syncLinkedUserTier(admin, updatedRow.linked_user_id)

    revalidatePath("/admin/employees")
    return updatedRow
  })
}

// ---------------------------------------------------------------------------
// UPDATE: role template (reseeds permissions)
// ---------------------------------------------------------------------------

export async function applyRoleTemplate(input: {
  id: string
  template: TemplateKey
}): Promise<AdminActionResult<EmployeeRow>> {
  return withAdmin(async ({ admin, userId }) => {
    if (!ROLE_TEMPLATES[input.template]) {
      throw new Error(`Unknown role template: ${input.template}`)
    }

    const { data: updated, error } = await admin
      .from("employees")
      .update({ role_template: input.template, updated_by: userId })
      .eq("id", input.id)
      .select("*")
      .single()
    if (error || !updated) throw new Error(error?.message ?? "Employee not found")

    // Overwrite permissions with the new template. We delete-then-insert
    // rather than upsert so any custom cells an admin had tweaked get
    // cleanly reset to the new template's defaults.
    await admin.from("employee_permissions").delete().eq("employee_id", input.id)
    const permInserts = templateToPermissionInserts(
      input.id,
      input.template,
      userId,
    )
    const { error: permErr } = await admin
      .from("employee_permissions")
      .insert(permInserts)
    if (permErr) throw new Error(permErr.message)

    await writeAudit(admin, {
      employee_id: input.id,
      actor_user_id: userId,
      action: "template_applied",
      changes: { role_template: input.template },
    })

    revalidatePath("/admin/employees")
    return updated as EmployeeRow
  })
}

// ---------------------------------------------------------------------------
// UPDATE: per-cell permission override
// ---------------------------------------------------------------------------

export async function setEmployeePermission(input: {
  employee_id: string
  section_key: SectionKey
  access_level: AccessLevel
}): Promise<AdminActionResult<EmployeePermissionRow>> {
  return withAdmin(async ({ admin, userId }) => {
    const { data, error } = await admin
      .from("employee_permissions")
      .upsert(
        {
          employee_id: input.employee_id,
          section_key: input.section_key,
          access_level: input.access_level,
          granted_by: userId,
          granted_at: new Date().toISOString(),
        },
        { onConflict: "employee_id,section_key" },
      )
      .select("*")
      .single()
    if (error || !data) throw new Error(error?.message ?? "Permission update failed")

    await writeAudit(admin, {
      employee_id: input.employee_id,
      actor_user_id: userId,
      action: "permission_set",
      changes: {
        section_key: input.section_key,
        access_level: input.access_level,
      },
    })

    revalidatePath("/admin/employees")
    return data as EmployeePermissionRow
  })
}

// ---------------------------------------------------------------------------
// DELETE (soft)
// ---------------------------------------------------------------------------

export async function deleteEmployee(input: {
  id: string
}): Promise<AdminActionResult<{ id: string }>> {
  return withAdmin(async ({ admin, userId }) => {
    // Capture linked_user_id before soft-deleting so we can reconcile
    // their tier afterward (the deleted row will be filtered out by
    // deleted_at IS NULL inside syncLinkedUserTier, which is what we
    // want — it'll see no active links and drop the tier back).
    const { data: before } = await admin
      .from("employees")
      .select("linked_user_id")
      .eq("id", input.id)
      .maybeSingle()
    const linkedUserId =
      (before?.linked_user_id as string | null | undefined) ?? null

    const { error } = await admin
      .from("employees")
      .update({
        deleted_at: new Date().toISOString(),
        updated_by: userId,
      })
      .eq("id", input.id)
    if (error) throw new Error(error.message)

    await writeAudit(admin, {
      employee_id: input.id,
      actor_user_id: userId,
      action: "deleted",
      changes: {},
    })

    await syncLinkedUserTier(admin, linkedUserId)

    revalidatePath("/admin/employees")
    return { id: input.id }
  })
}
