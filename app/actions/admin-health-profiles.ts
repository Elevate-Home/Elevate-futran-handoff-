"use server"

/**
 * Phase 7D — customer health profile mutations.
 *
 * PHI posture (also see scripts/030 header):
 *   - health data stays EHA-only. It never round-trips into HCP via
 *     the writeback queue, never flows into audit-row change blobs
 *     as raw text, and the underlying table is default-deny RLS.
 *   - all reads/writes go through server actions that service-role
 *     the DB directly; the Supabase anon client never sees this table.
 *
 * Gating:
 *   - wrapped with withSection("customers","edit"). That's the same
 *     level required to push a customer note via the drawer, so the
 *     editor surface doesn't introduce a new access tier.
 *   - when Phase 7.5 ships a tech-side editor, that will call
 *     withSection("tech","edit") on its own wrapper. For now, tech
 *     console is READ-ONLY against this table.
 *
 * Auditing:
 *   - every upsert emits a `customer_health` audit row. The `changes`
 *     blob lists FIELD NAMES that moved (e.g. { fields:
 *     ["sensitivities","preferred_humidity_max"] }). It does NOT
 *     carry the raw values — PHI stays off the feed.
 */

import { revalidatePath } from "next/cache"
import { withSection } from "@/lib/admin/with-section"
import { writeAdminAudit } from "@/lib/admin/audit"
import {
  HEALTH_TEMPLATE_KEYS,
  type HealthTemplateKey,
} from "@/lib/health-profile-templates"

// ---------------------------------------------------------------------
// Input shape
// ---------------------------------------------------------------------

export type HealthProfileUpsertInput = {
  preorderId: string

  // null = "clear to no template picked" (valid; the editor's Custom
  // preset maps to a literal "custom" key, not null).
  templateKey: HealthTemplateKey | null

  // Conditions as simple labeled tags. The DB column is JSONB with no
  // schema; we normalize to { label, severity? } on the way in so
  // every reader sees a predictable shape.
  conditions: Array<{ label: string; severity?: string | null }>

  // Free-form string tags. Trimmed + deduped before write.
  sensitivities: string[]

  // Threshold ranges. null = "unset"; the DB column permits NULL.
  preferredHumidityMin: number | null
  preferredHumidityMax: number | null
  preferredTempMin: number | null
  preferredTempMax: number | null
  airQualityThreshold: number | null

  notes: string | null
}

// ---------------------------------------------------------------------
// Validation — ranges and coercion. Defensive; the UI already guards
// most of this, but server actions are the trust boundary.
// ---------------------------------------------------------------------

function normalizeConditions(
  input: HealthProfileUpsertInput["conditions"],
): Array<{ label: string; severity: string | null }> {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const out: Array<{ label: string; severity: string | null }> = []
  for (const c of input) {
    const label = (c?.label ?? "").trim()
    if (!label) continue
    const key = label.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    const severity =
      typeof c.severity === "string" && c.severity.trim() !== ""
        ? c.severity.trim()
        : null
    out.push({ label, severity })
    if (out.length >= 20) break
  }
  return out
}

function normalizeSensitivities(input: string[]): string[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of input) {
    if (typeof raw !== "string") continue
    const v = raw.trim().toLowerCase().replace(/\s+/g, "_")
    if (!v) continue
    if (seen.has(v)) continue
    seen.add(v)
    out.push(v)
    if (out.length >= 30) break
  }
  return out
}

function clampPct(n: number | null): number | null {
  if (n === null || Number.isNaN(n)) return null
  return Math.max(0, Math.min(100, Math.round(n)))
}

function clampTempF(n: number | null): number | null {
  if (n === null || Number.isNaN(n)) return null
  // Sanity bounds: HVAC-set-point realism. Anyone outside 40–110°F
  // is either entering garbage or using Celsius by accident.
  return Math.max(40, Math.min(110, Math.round(n)))
}

function clampAqi(n: number | null): number | null {
  if (n === null || Number.isNaN(n)) return null
  return Math.max(0, Math.min(500, Math.round(n)))
}

/** Return just the names of fields that moved, for the audit blob. */
function diffFieldNames(
  before: Record<string, unknown> | null,
  after: Record<string, unknown>,
): string[] {
  if (!before) return Object.keys(after)
  const moved: string[] = []
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  for (const k of keys) {
    if (JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null)) {
      moved.push(k)
    }
  }
  return moved
}

// ---------------------------------------------------------------------
// Upsert
// ---------------------------------------------------------------------

export async function upsertCustomerHealthProfile(
  input: HealthProfileUpsertInput,
) {
  return withSection("customers", "edit", async ({ admin, userId }) => {
    if (!input.preorderId) {
      throw new Error("preorderId is required")
    }
    if (
      input.templateKey !== null &&
      !HEALTH_TEMPLATE_KEYS.includes(input.templateKey)
    ) {
      throw new Error(`Unknown templateKey: ${input.templateKey}`)
    }

    // Confirm the preorder exists before we insert. Avoids creating a
    // dangling health row against a typo'd id.
    const preorderCheck = await admin
      .from("preorders")
      .select("id")
      .eq("id", input.preorderId)
      .maybeSingle()
    if (preorderCheck.error) {
      throw new Error(`Preorder lookup failed: ${preorderCheck.error.message}`)
    }
    if (!preorderCheck.data) {
      throw new Error("Preorder not found")
    }

    // Read the existing row (if any) so we can compute a field diff
    // for the audit entry. The table is keyed on preorder_id (UNIQUE).
    const existing = await admin
      .from("customer_health_profiles")
      .select("*")
      .eq("preorder_id", input.preorderId)
      .maybeSingle()
    if (existing.error) {
      throw new Error(`Existing profile lookup failed: ${existing.error.message}`)
    }

    const before = existing.data as Record<string, unknown> | null

    const normalizedConditions = normalizeConditions(input.conditions)
    const normalizedSensitivities = normalizeSensitivities(input.sensitivities)
    const trimmedNotes =
      input.notes !== null && input.notes.trim() !== ""
        ? input.notes.trim().slice(0, 8000)
        : null

    const row = {
      preorder_id: input.preorderId,
      template_key: input.templateKey,
      conditions: normalizedConditions,
      sensitivities: normalizedSensitivities,
      preferred_humidity_min: clampPct(input.preferredHumidityMin),
      preferred_humidity_max: clampPct(input.preferredHumidityMax),
      preferred_temp_min: clampTempF(input.preferredTempMin),
      preferred_temp_max: clampTempF(input.preferredTempMax),
      air_quality_threshold: clampAqi(input.airQualityThreshold),
      notes: trimmedNotes,
      updated_by: userId,
      ...(before ? {} : { created_by: userId }),
    }

    // Range sanity: if both min/max are set and reversed, swap them
    // server-side so we don't reject the write over an admin UI quirk.
    if (
      row.preferred_humidity_min !== null &&
      row.preferred_humidity_max !== null &&
      row.preferred_humidity_min > row.preferred_humidity_max
    ) {
      const { preferred_humidity_min: a, preferred_humidity_max: b } = row
      row.preferred_humidity_min = b
      row.preferred_humidity_max = a
    }
    if (
      row.preferred_temp_min !== null &&
      row.preferred_temp_max !== null &&
      row.preferred_temp_min > row.preferred_temp_max
    ) {
      const { preferred_temp_min: a, preferred_temp_max: b } = row
      row.preferred_temp_min = b
      row.preferred_temp_max = a
    }

    // Upsert on preorder_id. The UNIQUE index on preorder_id
    // (script 030) gives us this for free.
    const up = await admin
      .from("customer_health_profiles")
      .upsert(row, { onConflict: "preorder_id" })
      .select("id")
      .single()
    if (up.error || !up.data) {
      throw new Error(`Upsert failed: ${up.error?.message ?? "no id returned"}`)
    }

    // Audit: field names only. PHI policy documented at the top of
    // this file and at the audit entity declaration.
    const movedFields = diffFieldNames(before, row)
    await writeAdminAudit(admin, {
      actorUserId: userId,
      entityType: "customer_health",
      entityId: (up.data.id as string) ?? input.preorderId,
      action: before ? "update" : "create",
      changes: {
        preorder_id: input.preorderId,
        template_key: row.template_key,
        fields: movedFields,
      },
    })

    revalidatePath("/admin/preorders")
    revalidatePath("/admin/customer-lookup")

    return { id: up.data.id as string, created: !before }
  })
}

// ---------------------------------------------------------------------
// Delete — admin utility for undo/clear scenarios. Not surfaced in
// the v1 editor UI; lives here so we have a single auditable entry
// point whenever the drawer (or a future admin tool) needs it.
// ---------------------------------------------------------------------

export async function deleteCustomerHealthProfile(preorderId: string) {
  return withSection("customers", "edit", async ({ admin, userId }) => {
    if (!preorderId) throw new Error("preorderId is required")

    const existing = await admin
      .from("customer_health_profiles")
      .select("id")
      .eq("preorder_id", preorderId)
      .maybeSingle()
    if (existing.error) {
      throw new Error(`Lookup failed: ${existing.error.message}`)
    }
    if (!existing.data) return { deleted: false }

    const del = await admin
      .from("customer_health_profiles")
      .delete()
      .eq("preorder_id", preorderId)
    if (del.error) {
      throw new Error(`Delete failed: ${del.error.message}`)
    }

    await writeAdminAudit(admin, {
      actorUserId: userId,
      entityType: "customer_health",
      entityId: (existing.data.id as string) ?? preorderId,
      action: "delete",
      changes: { preorder_id: preorderId },
    })

    revalidatePath("/admin/preorders")
    revalidatePath("/admin/customer-lookup")

    return { deleted: true }
  })
}
