/**
 * Shared types for the Audit Logs section (/admin/audit).
 *
 * Everything flows through the admin_audit_feed VIEW (scripts/026).
 * The view already normalizes the underlying *_audit tables into the
 * common row shape below, so the read side never has to know which
 * domain table supplied a row.
 */

/** Entity kinds emitted by the admin_audit_feed view. */
export const AUDIT_ENTITY_TYPES = [
  "product",
  "coupon",
  "content_block",
  "employee",
  "preorder",
  "feature_flag",
  "tier_entitlement",
  "app_config",
  "admin_setting",
  // Phase 6.5 — customer/HCP write-paths. These rows live in
  // admin_config_audit (free-form entity_type) and flow into the
  // unified feed automatically; see lib/admin/audit.ts.
  "customer_document",
  "customer_note",
  "hcp_upgrade",
  // Phase 6.9 — queue-row mutations from the write-back queue viewer
  // (cancel / retry). Entity id is the queue row uuid; the row itself
  // carries the full payload + last_error for diagnosis.
  "hcp_writeback",
  // Phase 7D — EHA-private customer health profile upserts.
  // Entity id is the customer_health_profiles row uuid. Changes
  // payload carries a shallow diff of the fields that moved; we
  // intentionally do NOT audit the full condition / notes text to
  // keep PHI off the audit feed. Field names only.
  "customer_health",
  // Phase 7.5 — per-tech job assignment / unassignment. Entity id
  // is the hcp_jobs.hcp_id. Changes payload carries employee_id and
  // tech display name only — no raw auth user id leaks into the feed.
  "hcp_job",
] as const
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number]

export type AuditFeedRow = {
  id: string
  entity_type: AuditEntityType | string
  entity_id: string | null
  actor_user_id: string | null
  action: string
  changes: Record<string, unknown>
  note: string | null
  created_at: string
}

export type AuditFeedFilters = {
  entity_type?: AuditEntityType | null
  actor_email?: string | null
  since?: string | null // ISO
  until?: string | null // ISO
  search?: string | null // matches against action + note
  page?: number
  page_size?: number
}

export type AuditFeedStats = {
  total_24h: number
  total_7d: number
  total_30d: number
  by_entity_type: Record<string, number>
  top_actor_email: string | null
  top_actor_count: number
  most_recent_at: string | null
}

/** Label map for entity_type chips in the UI. */
export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  product: "Product",
  coupon: "Coupon",
  content_block: "Content",
  employee: "Employee",
  preorder: "Preorder",
  feature_flag: "Feature Flag",
  tier_entitlement: "Entitlement",
  app_config: "App Config",
  admin_setting: "Setting",
  customer_document: "Document",
  customer_note: "Note",
  hcp_upgrade: "HCP Upgrade",
  hcp_writeback: "HCP Writeback",
  customer_health: "Health Profile",
  hcp_job: "Job Assignment",
}
