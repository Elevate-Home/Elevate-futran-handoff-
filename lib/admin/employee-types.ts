/**
 * Public types + role-template catalog for the Phase 4 Employee Access
 * feature. This file has NO "use server" directive so it is safe to
 * import from both client components and server actions.
 *
 * Scope reminder:
 *   - Phase 4 RECORDS employee rows + per-section permissions.
 *   - Phase 4 does NOT enforce them — admin-guard.ts is still the only
 *     gate on every admin server action today.
 *   - Phase 5 will enforce, using the same SectionKey + AccessLevel
 *     vocabulary defined here.
 */

// ---------------------------------------------------------------------------
// Row shapes (mirror public.employees / employee_permissions / employee_audit)
// ---------------------------------------------------------------------------

export type EmployeeStatus = "active" | "suspended" | "terminated"

export type EmployeeRow = {
  id: string
  linked_user_id: string | null
  full_name: string
  email: string
  phone: string | null
  title: string | null
  role_template: TemplateKey
  status: EmployeeStatus
  internal_notes: string
  deleted_at: string | null
  created_at: string
  updated_at: string
  created_by: string | null
  updated_by: string | null

  // Optional denormalized fields attached by the server action so
  // the list view can render without a follow-up fetch.
  linked_user_email?: string | null
  linked_user_full_name?: string | null
  created_by_name?: string | null
  updated_by_name?: string | null
  permissions?: EmployeePermissionRow[]
}

export type AccessLevel = "none" | "view" | "edit" | "manage" | "admin"

export type EmployeePermissionRow = {
  id: string
  employee_id: string
  section_key: SectionKey
  access_level: AccessLevel
  granted_at: string
  granted_by: string | null
}

export type EmployeeAuditRow = {
  id: string
  employee_id: string | null
  actor_user_id: string | null
  action: string
  changes: Record<string, unknown>
  note: string | null
  created_at: string

  // Denormalized for the drawer History tab.
  actor_name?: string | null
  actor_email?: string | null
}

export type EmployeeStats = {
  totalActive: number
  totalSuspended: number
  totalTerminated: number
  byTemplate: Record<TemplateKey, number>
  linkedToAuth: number
  unlinked: number
}

// ---------------------------------------------------------------------------
// Section keys — match admin sidebar nav hrefs.
// ---------------------------------------------------------------------------
// Keep this list in sync with lib/admin/nav.ts. We repeat the labels
// rather than importing because nav.ts also pulls in lucide icons,
// which we don't want polluting client bundles that only need the
// permission matrix.

export const SECTION_KEYS = [
  "dashboard",
  "users",
  "preorders",
  "customers",
  "store",
  "coupons",
  "content",
  "employees",
  "controls",
  "audit",
  "settings",
  // Phase 6 seam: gates tech-tier routes (shipped in Phase 7). Having
  // the key here now means the permission matrix, role-template
  // seeders, and withSection() wrapper all already know about it.
  // Phase 6 itself never renders tech UI; the key exists to make
  // Phase 7's slot-in clean.
  "tech",
] as const

export type SectionKey = (typeof SECTION_KEYS)[number]

export const SECTION_LABELS: Record<SectionKey, string> = {
  dashboard: "Dashboard",
  users: "User Management",
  preorders: "Preorders",
  customers: "Customer Lookup",
  store: "IAQ Store Manager",
  coupons: "Coupons & Promotions",
  content: "Content Manager",
  employees: "Employee Access",
  controls: "Admin Controls",
  audit: "Audit Logs",
  settings: "Settings",
  tech: "Tech Console",
}

// ---------------------------------------------------------------------------
// Role templates.
// ---------------------------------------------------------------------------
// Every template defines a baseline AccessLevel for each SectionKey.
// Admins can override individual cells per employee; the template is
// just a starting point. Keeping this in TypeScript rather than the
// DB means adding a new template is a code change, not a migration.

// All values the DB may legally contain in employees.role_template.
// TEMPLATE_KEYS remains the full historical vocabulary so existing
// rows seeded with 'tech' or 'support' (Phase 4 seed data) continue
// to type-check and render their label.
export const TEMPLATE_KEYS = [
  "manager",
  "dispatcher",
  "tech",
  "support",
  "viewer",
] as const

export type TemplateKey = (typeof TEMPLATE_KEYS)[number]

// The only templates the current UI lets admins *assign*. New
// employees and drawer edits choose from this list. Existing rows
// with a legacy template still render correctly via ROLE_TEMPLATES
// below, which continues to carry definitions for every historical
// key so nothing in the drawer or table goes blank.
//
// Phase 5 directive locked {support, tech} as the two assignable
// employee templates ("admin" is a user-tier concern handled via
// auth.users + requireAdmin, not an employee template). The
// prior arrays had these inverted; Phase 6A.0 swapped them back.
export const ACTIVE_TEMPLATE_KEYS = ["support", "tech"] as const
export type ActiveTemplateKey = (typeof ACTIVE_TEMPLATE_KEYS)[number]

export const LEGACY_TEMPLATE_KEYS = ["manager", "dispatcher", "viewer"] as const
export type LegacyTemplateKey = (typeof LEGACY_TEMPLATE_KEYS)[number]

export function isLegacyTemplate(key: string): key is LegacyTemplateKey {
  return (LEGACY_TEMPLATE_KEYS as readonly string[]).includes(key)
}

export type RoleTemplate = {
  key: TemplateKey
  label: string
  description: string
  permissions: Record<SectionKey, AccessLevel>
}

// Convenience: build a permissions record by specifying only the
// non-'none' cells. Anything unspecified defaults to 'none'.
function perms(
  overrides: Partial<Record<SectionKey, AccessLevel>>,
): Record<SectionKey, AccessLevel> {
  const base: Record<SectionKey, AccessLevel> = {
    dashboard: "none",
    users: "none",
    preorders: "none",
    customers: "none",
    store: "none",
    coupons: "none",
    content: "none",
    employees: "none",
    controls: "none",
    audit: "none",
    settings: "none",
    tech: "none",
  }
  return { ...base, ...overrides }
}

export const ROLE_TEMPLATES: Record<TemplateKey, RoleTemplate> = {
  manager: {
    key: "manager",
    label: "Manager",
    description:
      "Full operational access to every customer-facing section. Cannot edit other employees' roles or system settings without admin override.",
    permissions: perms({
      dashboard: "view",
      users: "manage",
      preorders: "manage",
      customers: "manage",
      store: "manage",
      coupons: "manage",
      content: "manage",
      employees: "view",
      controls: "view",
      audit: "view",
      settings: "view",
    }),
  },
  dispatcher: {
    key: "dispatcher",
    label: "Dispatcher",
    description:
      "Scheduling-focused role. Can edit preorders and customers, view store inventory, no content or employee access.",
    permissions: perms({
      dashboard: "view",
      users: "view",
      preorders: "edit",
      customers: "edit",
      store: "view",
      coupons: "view",
    }),
  },
  tech: {
    key: "tech",
    label: "Technician",
    description:
      "Field-facing access. Can view assigned customers and preorders, read the HCP-synced mirror (jobs, tags, health profiles), and edit the tech console (write notes, upload docs, queue HCP write-backs). No admin modifications.",
    permissions: perms({
      dashboard: "view",
      preorders: "view",
      customers: "view",
      store: "view",
      // Phase 7 will render the actual tech console behind this key.
      // Granting "edit" here today means the permission seeds are
      // correct for every tech employee the moment that UI ships.
      tech: "edit",
    }),
  },
  support: {
    key: "support",
    label: "Customer Support",
    description:
      "Read-heavy role for front-desk staff. Can search customers, see preorders, apply existing coupons but not create new ones.",
    permissions: perms({
      dashboard: "view",
      users: "view",
      preorders: "view",
      customers: "edit",
      store: "view",
      coupons: "view",
    }),
  },
  viewer: {
    key: "viewer",
    label: "Viewer",
    description:
      "Dashboard-only read access. Useful for stakeholders who need visibility without any ability to change data.",
    permissions: perms({
      dashboard: "view",
    }),
  },
}

/**
 * Filter helpers used by the admin list view.
 */
export type EmployeeListFilter = {
  search: string
  status: "all" | EmployeeStatus
  template: "all" | TemplateKey
  linked: "all" | "linked" | "unlinked"
}

export const DEFAULT_EMPLOYEE_FILTER: EmployeeListFilter = {
  search: "",
  status: "active",
  template: "all",
  linked: "all",
}

// ---------------------------------------------------------------------------
// UI labels for AccessLevel — used by the drawer permissions matrix.
// ---------------------------------------------------------------------------

export const ACCESS_LEVEL_LABELS: Record<AccessLevel, string> = {
  none: "No access",
  view: "View",
  edit: "Edit",
  manage: "Manage",
  admin: "Admin",
}

export const ACCESS_LEVEL_DESCRIPTIONS: Record<AccessLevel, string> = {
  none: "Section hidden in sidebar",
  view: "Read-only access",
  edit: "Can edit existing rows",
  manage: "Full CRUD within this section",
  admin: "Manage + grant permissions to others",
}

export const ACCESS_LEVEL_ORDER: AccessLevel[] = [
  "none",
  "view",
  "edit",
  "manage",
  "admin",
]
