/**
 * Phase 7.5 — Job assignment types.
 *
 * A single small module so both admin server actions
 * (assign/unassign) and the tech "My Jobs" page share the row
 * shape without pulling from each other's files.
 */

/**
 * A row from public.job_assignments enriched with the tech's
 * display name + email. Admin drawer and tech-side views both
 * render these as chips.
 */
export type JobAssignmentRow = {
  id: string
  user_id: string
  hcp_job_id: string
  assigned_by: string | null
  assigned_at: string
  // Enriched from employees (preferred) or auth.users (fallback).
  tech_full_name: string | null
  tech_email: string | null
  // Who initiated the assignment — rendered as "assigned by X · 2h ago".
  assigned_by_name: string | null
}

/**
 * Options presented in the admin "assign a tech" picker. These
 * come from employees joined to public.users so we only offer
 * techs that have a real auth identity to bind the assignment to.
 */
export type AssignableTech = {
  // employees.id — NOT the user id. Assign action resolves the
  // linked auth user server-side to avoid the client ever having
  // to pass a raw user id.
  employee_id: string
  full_name: string
  email: string | null
  title: string | null
  // True when the tech has an active auth identity we can bind to.
  // Employees without linked_user_id are filtered out of the picker
  // server-side, but we surface the flag for future UI needs.
  has_auth_user: boolean
}
