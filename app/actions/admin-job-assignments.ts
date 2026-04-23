"use server"

/**
 * Phase 7.5 — Admin-side job assignments.
 *
 * Admin surfaces (matched-customer drawer → Overview tab) list and
 * mutate assignments. These actions are gated by withSection(
 * "matched_customers", "edit") so only admins with matched-customer
 * edit rights can assign or unassign techs.
 *
 * Tech-side reads live in app/actions/tech-jobs.ts under
 * withSection("tech", "view").
 *
 * Design decisions:
 *   - The picker enumerates EMPLOYEES (not auth users) with
 *     role_template='tech' and a linked_user_id. This keeps the
 *     UI labelled with the tech's employee display name + title,
 *     and the server resolves to the bound user_id itself — the
 *     client never needs to pass a raw auth user id.
 *   - UNIQUE(user_id, hcp_job_id) from the migration is load-bearing:
 *     we UPSERT to make the assign action idempotent.
 *   - Audit rows are written under entity_type='hcp_job' so an
 *     assignment change shows up in the admin audit feed alongside
 *     other job-scoped operations.
 */

import { revalidatePath } from "next/cache"
import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"
import { writeAdminAudit } from "@/lib/admin/audit"
import type {
  AssignableTech,
  JobAssignmentRow,
} from "@/lib/admin/job-assignments-types"
import { getJob, HcpApiError } from "@/lib/hcp/client"
import { hydrateCustomer } from "@/lib/hcp/sync"

// Shared name-resolution helper. Admin-side only; tech-side version
// lives in tech-jobs.ts to avoid cross-gate imports.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resolveNames(admin: any, ids: Array<string | null | undefined>) {
  const unique = Array.from(
    new Set(
      ids.filter((v): v is string => typeof v === "string" && v.length > 0),
    ),
  )
  const out = new Map<
    string,
    { full_name: string | null; email: string | null }
  >()
  if (unique.length === 0) return out

  // Prefer the employees record (title, canonical display name) and
  // fall back to public.users for admins / non-employee accounts.
  const [empRes, userRes] = await Promise.all([
    admin
      .from("employees")
      .select("linked_user_id, full_name, email")
      .in("linked_user_id", unique),
    admin.from("users").select("id, full_name, email").in("id", unique),
  ])
  for (const u of (userRes.data ?? []) as Array<{
    id: string
    full_name: string | null
    email: string | null
  }>) {
    out.set(u.id, { full_name: u.full_name, email: u.email })
  }
  // Employee record wins over the plain user row.
  for (const e of (empRes.data ?? []) as Array<{
    linked_user_id: string
    full_name: string
    email: string | null
  }>) {
    out.set(e.linked_user_id, {
      full_name: e.full_name,
      email: e.email,
    })
  }
  return out
}

// ---------------------------------------------------------------------
// READ: who can be assigned?
// ---------------------------------------------------------------------

/**
 * Returns every active employee whose role template is 'tech' AND
 * who has an auth identity (linked_user_id) we can bind to. Sorted
 * by display name.
 */
export async function listAssignableTechs(): Promise<
  AdminActionResult<AssignableTech[]>
> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("employees")
      .select("id, full_name, email, title, linked_user_id, status")
      .eq("role_template", "tech")
      .eq("status", "active")
      .is("deleted_at", null)
      .not("linked_user_id", "is", null)
      .order("full_name", { ascending: true })
    if (error) throw new Error(error.message)

    return (data ?? []).map(
      (e: {
        id: string
        full_name: string
        email: string | null
        title: string | null
        linked_user_id: string | null
      }) => ({
        employee_id: e.id,
        full_name: e.full_name,
        email: e.email,
        title: e.title,
        has_auth_user: Boolean(e.linked_user_id),
      }),
    )
  })
}

// ---------------------------------------------------------------------
// READ: assignments for a single job
// ---------------------------------------------------------------------

export async function listJobAssignments(
  hcpJobId: string,
): Promise<AdminActionResult<JobAssignmentRow[]>> {
  return withAdmin(async ({ admin }) => {
    if (!hcpJobId || hcpJobId.trim() === "") {
      throw new Error("hcpJobId is required")
    }
    const { data, error } = await admin
      .from("job_assignments")
      .select("id, user_id, hcp_job_id, assigned_by, assigned_at")
      .eq("hcp_job_id", hcpJobId)
      .order("assigned_at", { ascending: true })
    if (error) throw new Error(error.message)

    const rows = (data ?? []) as Array<{
      id: string
      user_id: string
      hcp_job_id: string
      assigned_by: string | null
      assigned_at: string
    }>

    const names = await resolveNames(admin, [
      ...rows.map((r) => r.user_id),
      ...rows.map((r) => r.assigned_by),
    ])

    return rows.map((r) => {
      const tech = names.get(r.user_id)
      const by = r.assigned_by ? names.get(r.assigned_by) : null
      return {
        id: r.id,
        user_id: r.user_id,
        hcp_job_id: r.hcp_job_id,
        assigned_by: r.assigned_by,
        assigned_at: r.assigned_at,
        tech_full_name: tech?.full_name ?? null,
        tech_email: tech?.email ?? null,
        assigned_by_name: by?.full_name ?? by?.email ?? null,
      } satisfies JobAssignmentRow
    })
  })
}

// ---------------------------------------------------------------------
// MUTATE: assign
// ---------------------------------------------------------------------

export async function assignTechToJob(input: {
  hcpJobId: string
  employeeId: string
}): Promise<AdminActionResult<JobAssignmentRow>> {
  return withAdmin(async ({ admin, userId }) => {
      const { hcpJobId, employeeId } = input
      if (!hcpJobId?.trim()) throw new Error("hcpJobId is required")
      if (!employeeId?.trim()) throw new Error("employeeId is required")

      // Resolve employee → linked_user_id and validate eligibility.
      // Inlined check avoids a second roundtrip for the common case.
      const empRes = await admin
        .from("employees")
        .select("id, linked_user_id, role_template, status, full_name, email")
        .eq("id", employeeId)
        .is("deleted_at", null)
        .maybeSingle()
      if (empRes.error) throw new Error(empRes.error.message)
      if (!empRes.data) throw new Error("Employee not found")
      const emp = empRes.data as {
        linked_user_id: string | null
        role_template: string
        status: string
        full_name: string
        email: string | null
      }
      if (emp.role_template !== "tech") {
        throw new Error("Only tech-role employees can be assigned to jobs")
      }
      if (emp.status !== "active") {
        throw new Error("Cannot assign a non-active employee")
      }
      if (!emp.linked_user_id) {
        throw new Error(
          "Employee has no linked auth user; assign an auth user on their profile first",
        )
      }

      // Existence check on the job. If the mirror row is missing we
      // do a just-in-time hydrate from HCP before giving up. This is
      // the load-bearing change for tenants whose backfill hasn't
      // run or whose webhook stream has gaps — the admin should be
      // able to assign a tech to any job HCP knows about, whether or
      // not we've cached it yet. Without this, an empty hcp_jobs
      // mirror makes EVERY assignment click fail silently with
      // "Job not found".
      let jobMirrored = false
      const jobRes = await admin
        .from("hcp_jobs")
        .select("hcp_id")
        .eq("hcp_id", hcpJobId)
        .maybeSingle()
      if (jobRes.error) throw new Error(jobRes.error.message)
      if (jobRes.data) {
        jobMirrored = true
      } else {
        try {
          // Fetch the job from HCP so we learn its customer id, then
          // hydrate the customer — that upserts both the customer
          // mirror AND all of that customer's jobs (including this
          // one). After this, hcp_jobs has the row we need for the
          // FK on job_assignments.hcp_job_id.
          const liveJob = await getJob(hcpJobId)
          if (!liveJob?.customer_id) {
            throw new Error(
              "Job found in HCP but has no customer_id; cannot hydrate",
            )
          }
          await hydrateCustomer(liveJob.customer_id)
          jobMirrored = true
        } catch (e) {
          // HCP returned 404 → job genuinely doesn't exist. Every
          // other failure (rate limit, config, network) surfaces the
          // underlying message so the operator can act on it instead
          // of staring at a generic "Job not found".
          if (e instanceof HcpApiError && e.status === 404) {
            throw new Error("Job not found in HCP")
          }
          const msg = e instanceof Error ? e.message : String(e)
          throw new Error(
            `Unable to verify job with HCP (mirror empty): ${msg}`,
          )
        }
      }
      if (!jobMirrored) throw new Error("Job not found")

      // Idempotent upsert on the UNIQUE(user_id, hcp_job_id) pair.
      // onConflict is a no-op that still returns the existing row.
      const upsertRes = await admin
        .from("job_assignments")
        .upsert(
          {
            user_id: emp.linked_user_id,
            hcp_job_id: hcpJobId,
            assigned_by: userId,
          },
          { onConflict: "user_id,hcp_job_id", ignoreDuplicates: false },
        )
        .select("id, user_id, hcp_job_id, assigned_by, assigned_at")
        .single()
      if (upsertRes.error) throw new Error(upsertRes.error.message)
      const row = upsertRes.data as {
        id: string
        user_id: string
        hcp_job_id: string
        assigned_by: string | null
        assigned_at: string
      }

      await writeAdminAudit(admin, {
        actorUserId: userId,
        entityType: "hcp_job",
        entityId: hcpJobId,
        action: "assign_tech",
        changes: {
          employee_id: employeeId,
          tech_name: emp.full_name,
        },
      })

      revalidatePath(`/admin/customers/matched`)
      revalidatePath(`/tech/my-jobs`)

      const names = await resolveNames(admin, [row.user_id, row.assigned_by])
      const tech = names.get(row.user_id)
      const by = row.assigned_by ? names.get(row.assigned_by) : null
      return {
        ...row,
        tech_full_name: tech?.full_name ?? emp.full_name,
        tech_email: tech?.email ?? emp.email,
        assigned_by_name: by?.full_name ?? by?.email ?? null,
      } satisfies JobAssignmentRow
  })
}

// ---------------------------------------------------------------------
// MUTATE: unassign
// ---------------------------------------------------------------------

export async function unassignTechFromJob(input: {
  assignmentId: string
}): Promise<AdminActionResult<{ id: string }>> {
  return withAdmin(async ({ admin, userId }) => {
      const { assignmentId } = input
      if (!assignmentId?.trim()) throw new Error("assignmentId is required")

      // Fetch before delete so the audit row carries context.
      const preRes = await admin
        .from("job_assignments")
        .select("id, user_id, hcp_job_id")
        .eq("id", assignmentId)
        .maybeSingle()
      if (preRes.error) throw new Error(preRes.error.message)
      if (!preRes.data) throw new Error("Assignment not found")
      const pre = preRes.data as {
        id: string
        user_id: string
        hcp_job_id: string
      }

      const delRes = await admin
        .from("job_assignments")
        .delete()
        .eq("id", assignmentId)
      if (delRes.error) throw new Error(delRes.error.message)

      await writeAdminAudit(admin, {
        actorUserId: userId,
        entityType: "hcp_job",
        entityId: pre.hcp_job_id,
        action: "unassign_tech",
        changes: { user_id: pre.user_id },
      })

      revalidatePath(`/admin/customers/matched`)
      revalidatePath(`/tech/my-jobs`)
      return { id: assignmentId }
  })
}
