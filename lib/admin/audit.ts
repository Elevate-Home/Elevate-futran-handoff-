import "server-only"

/**
 * Shared audit-write helper for Phase 6 customer/HCP write-paths.
 *
 * The audit-feed view at scripts/026_admin_audit_feed.sql already
 * UNIONs `public.admin_config_audit` into the unified feed, and the
 * table's `entity_type` column is free-form TEXT (no CHECK constraint).
 * That lets Phase 6.5 piggyback on the existing audit surface without
 * a new migration: we just insert rows with customer/HCP entity types
 * and they show up in /admin/audit alongside flag/setting edits.
 *
 * If the feed later needs to split by source table, this helper is
 * the single place to swap the insert target — every call site goes
 * through writeAdminAudit() rather than hand-rolling an insert.
 *
 * Failure mode: audit writes must never roll back or raise on their
 * caller. If the insert fails we console.error it and return; the
 * primary mutation (document upload, note enqueue, upgrade, …) still
 * succeeds. This matches the pattern used by writeConfigAudit in
 * app/actions/admin-config.ts.
 */

/**
 * Entity kinds emitted by Phase 6.5 customer-scoped write paths.
 * Kept in sync with AUDIT_ENTITY_LABELS in lib/admin/audit-types.ts
 * so the feed UI renders a friendly chip for every new kind.
 */
export type CustomerAuditEntityType =
  | "customer_document"
  | "customer_note"
  | "hcp_upgrade"
  | "hcp_writeback"
  // Phase 7D — health profile upserts. PHI policy: changes payload
  // carries FIELD NAMES ONLY, never raw condition / notes text.
  | "customer_health"
  // Phase 7.5 — per-tech job assignments. entity_id is the hcp_jobs.hcp_id
  // the assignment targets. Changes payload carries the tech's employee_id
  // and display name for the feed, never the raw auth user id.
  | "hcp_job"
  // Phase 7.6 — preorder→HCP match events. entity_id is the preorder uuid;
  // changes payload carries the resulting hcp_customer_id/hcp_job_id and
  // whether a kickoff job was created. Emitted by the manual admin match
  // action; the Stripe-webhook auto-match path skips audit writes because
  // it runs without an actor user.
  | "preorder"

/** Verbs used across the Phase 6 surfaces. Informational, not enforced. */
export type CustomerAuditAction =
  | "upload"
  | "delete"
  | "enqueue_customer_note"
  | "enqueue_job_note"
  | "create"
  // Queue-row mutations from the write-back queue viewer (Phase 6.9).
  | "cancel"
  | "retry"

export async function writeAdminAudit(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  args: {
    actorUserId: string
    entityType: CustomerAuditEntityType
    entityId: string | null
    action: CustomerAuditAction | string
    changes?: Record<string, unknown>
    note?: string | null
  },
): Promise<void> {
  try {
    await admin.from("admin_config_audit").insert({
      entity_type: args.entityType,
      entity_id: args.entityId,
      actor_user_id: args.actorUserId,
      action: args.action,
      changes: args.changes ?? {},
      note: args.note ?? null,
    })
  } catch (err) {
    // Intentional: never let audit failure propagate. The row-of-record
    // is the domain row (document, queue row, preorder); the audit
    // trail is best-effort.
    console.error("[v0] writeAdminAudit insert failed:", err)
  }
}
