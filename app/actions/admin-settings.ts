"use server"

import { withSection } from "@/lib/admin/with-section"
import type { AdminActionResult } from "@/lib/admin/with-admin"
import {
  ADMIN_SETTING_KEYS,
  DEFAULT_BRANDING,
  DEFAULT_LEGAL,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_SUPPORT,
  type AdminSettingKey,
  type AdminSettingRow,
  type AdminSettingUpdateInput,
  type AdminSettingValue,
} from "@/lib/admin/settings-types"

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DEFAULTS_BY_KEY: Record<AdminSettingKey, AdminSettingValue> = {
  branding: DEFAULT_BRANDING,
  support: DEFAULT_SUPPORT,
  legal: DEFAULT_LEGAL,
  notifications: DEFAULT_NOTIFICATIONS,
}

// Validate the shape of an incoming setting value against the
// expected key. Cheap structural validation — we don't want a
// branding form accidentally writing notifications-shaped data
// into the wrong row.
function validateSettingShape(
  key: AdminSettingKey,
  value: unknown,
): { ok: true } | { ok: false; reason: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, reason: "Setting value must be an object." }
  }
  const v = value as Record<string, unknown>

  switch (key) {
    case "branding":
      if (typeof v.site_title !== "string") return { ok: false, reason: "Missing site_title" }
      if (typeof v.logo_url !== "string") return { ok: false, reason: "Missing logo_url" }
      if (typeof v.primary_color !== "string") return { ok: false, reason: "Missing primary_color" }
      if (typeof v.footer_blurb !== "string") return { ok: false, reason: "Missing footer_blurb" }
      return { ok: true }
    case "support":
      if (typeof v.email !== "string") return { ok: false, reason: "Missing email" }
      if (typeof v.phone !== "string") return { ok: false, reason: "Missing phone" }
      if (typeof v.hours !== "string") return { ok: false, reason: "Missing hours" }
      if (typeof v.contact_cta_label !== "string")
        return { ok: false, reason: "Missing contact_cta_label" }
      return { ok: true }
    case "legal":
      if (typeof v.privacy_url !== "string") return { ok: false, reason: "Missing privacy_url" }
      if (typeof v.terms_url !== "string") return { ok: false, reason: "Missing terms_url" }
      if (typeof v.cookie_banner_enabled !== "boolean")
        return { ok: false, reason: "Missing cookie_banner_enabled" }
      return { ok: true }
    case "notifications":
      if (typeof v.preorder_confirmation_enabled !== "boolean")
        return { ok: false, reason: "Missing preorder_confirmation_enabled" }
      if (typeof v.preorder_admin_notify_email !== "string")
        return { ok: false, reason: "Missing preorder_admin_notify_email" }
      if (
        v.low_stock_threshold_override !== null &&
        typeof v.low_stock_threshold_override !== "number"
      )
        return {
          ok: false,
          reason: "low_stock_threshold_override must be a number or null",
        }
      return { ok: true }
    default:
      return { ok: false, reason: `Unknown setting key: ${key}` }
  }
}

async function logSettingAudit(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  args: {
    actorId: string
    settingId: string
    settingKey: string
    action: string
    changes: Record<string, unknown>
    note?: string | null
  },
) {
  try {
    await admin.from("admin_config_audit").insert({
      entity_type: "admin_setting",
      entity_id: args.settingId,
      actor_user_id: args.actorId,
      action: args.action,
      changes: { key: args.settingKey, ...args.changes },
      note: args.note ?? null,
    })
  } catch (err) {
    // Audit failure must not block a setting write. Log and move on.
    console.error("[v0] admin_setting audit insert failed:", err)
  }
}

// ---------------------------------------------------------------------------
// READ
// ---------------------------------------------------------------------------

export async function listAdminSettings(): Promise<
  AdminActionResult<AdminSettingRow[]>
> {
  return withSection("settings", "view", async ({ admin }) => {
    const { data, error } = await admin
      .from("admin_settings")
      .select("*")
      .order("key", { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? []) as AdminSettingRow[]
  })
}

export async function getAdminSetting(
  key: AdminSettingKey,
): Promise<AdminActionResult<AdminSettingRow | null>> {
  return withSection("settings", "view", async ({ admin }) => {
    const { data, error } = await admin
      .from("admin_settings")
      .select("*")
      .eq("key", key)
      .maybeSingle()
    if (error) throw new Error(error.message)
    return (data as AdminSettingRow | null) ?? null
  })
}

// ---------------------------------------------------------------------------
// WRITE: upsert one setting bundle
// ---------------------------------------------------------------------------

export async function updateAdminSetting(
  input: AdminSettingUpdateInput,
): Promise<AdminActionResult<AdminSettingRow>> {
  return withSection("settings", "manage", async ({ admin, userId }) => {
    if (!ADMIN_SETTING_KEYS.includes(input.key)) {
      throw new Error(`Unknown setting key: ${input.key}`)
    }
    const validation = validateSettingShape(input.key, input.value)
    if (!validation.ok) throw new Error(validation.reason)

    // Upsert by key (partial unique index on key in the table). The
    // `select()` chain returns the row so the client can refresh
    // without a second round-trip.
    const { data, error } = await admin
      .from("admin_settings")
      .upsert(
        {
          key: input.key,
          value: input.value,
          updated_by: userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" },
      )
      .select()
      .single()
    if (error) throw new Error(error.message)

    const row = data as AdminSettingRow
    await logSettingAudit(admin, {
      actorId: userId,
      settingId: row.id,
      settingKey: input.key,
      action: "update",
      changes: { value: input.value },
    })

    return row
  })
}

// ---------------------------------------------------------------------------
// READ: defaults (used by the UI when a row is missing)
// ---------------------------------------------------------------------------

export async function getAdminSettingDefaults(): Promise<
  AdminActionResult<Record<AdminSettingKey, AdminSettingValue>>
> {
  return withSection("settings", "view", async () => {
    return DEFAULTS_BY_KEY
  })
}
