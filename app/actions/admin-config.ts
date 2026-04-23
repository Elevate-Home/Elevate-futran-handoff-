"use server"

import { revalidatePath } from "next/cache"
import { withSection } from "@/lib/admin/with-section"
import type { AdminActionResult } from "@/lib/admin/with-admin"
import type {
  FeatureFlagRow,
  FeatureFlagCreateInput,
  FeatureFlagUpdateInput,
  TierEntitlementRow,
  TierEntitlementUpdateInput,
  AppConfigRow,
  AppConfigUpdateInput,
  AdminControlsStats,
  ConfigAuditRow,
} from "@/lib/admin/config-types"

// ---------------------------------------------------------------------------
// Shared audit helper
// ---------------------------------------------------------------------------
// Every mutating action writes a row to admin_config_audit so the
// unified admin_audit_feed view picks it up automatically.
async function writeConfigAudit(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  actorUserId: string,
  entityType: "feature_flag" | "tier_entitlement" | "app_config" | "admin_setting",
  entityId: string | null,
  action: string,
  changes: Record<string, unknown>,
  note?: string,
) {
  try {
    await admin.from("admin_config_audit").insert({
      entity_type: entityType,
      entity_id: entityId,
      actor_user_id: actorUserId,
      action,
      changes,
      note: note ?? null,
    })
  } catch (err) {
    // Audit write failures must not roll back the primary mutation.
    // Log them so ops sees the pattern but do not surface to user.
    console.error("[v0] admin_config_audit insert failed:", err)
  }
}

// ===========================================================================
// Feature Flags
// ===========================================================================

export async function listFeatureFlags(): Promise<AdminActionResult<FeatureFlagRow[]>> {
  return withSection("controls", "view", async ({ admin }) => {
    const { data, error } = await admin
      .from("feature_flags")
      .select("*")
      .order("key", { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? []) as FeatureFlagRow[]
  })
}

export async function createFeatureFlag(
  input: FeatureFlagCreateInput,
): Promise<AdminActionResult<FeatureFlagRow>> {
  return withSection("controls", "manage", async ({ admin, userId }) => {
    const key = input.key.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_")
    if (!key) throw new Error("Flag key is required.")

    const row = {
      key,
      label: input.label?.trim() || key,
      description: input.description ?? "",
      enabled: input.enabled ?? false,
      rollout_percent: input.rollout_percent ?? 100,
      audience: input.audience ?? "all",
      created_by: userId,
      updated_by: userId,
    }

    const { data, error } = await admin
      .from("feature_flags")
      .insert(row)
      .select("*")
      .single()
    if (error) throw new Error(error.message)

    await writeConfigAudit(admin, userId, "feature_flag", key, "create", row)
    revalidatePath("/admin/controls")
    return data as FeatureFlagRow
  })
}

export async function updateFeatureFlag(
  input: FeatureFlagUpdateInput,
): Promise<AdminActionResult<FeatureFlagRow>> {
  return withSection("controls", "manage", async ({ admin, userId }) => {
    const patch = { ...input.patch, updated_by: userId }
    const { data, error } = await admin
      .from("feature_flags")
      .update(patch)
      .eq("key", input.key)
      .select("*")
      .single()
    if (error) throw new Error(error.message)

    await writeConfigAudit(admin, userId, "feature_flag", input.key, "update", input.patch)
    revalidatePath("/admin/controls")
    return data as FeatureFlagRow
  })
}

export async function deleteFeatureFlag(input: {
  key: string
}): Promise<AdminActionResult<{ deleted: true }>> {
  return withSection("controls", "admin", async ({ admin, userId }) => {
    const { error } = await admin.from("feature_flags").delete().eq("key", input.key)
    if (error) throw new Error(error.message)

    await writeConfigAudit(admin, userId, "feature_flag", input.key, "delete", {})
    revalidatePath("/admin/controls")
    return { deleted: true as const }
  })
}

// ===========================================================================
// Tier Entitlements
// ===========================================================================

export async function listTierEntitlements(): Promise<
  AdminActionResult<TierEntitlementRow[]>
> {
  return withSection("controls", "view", async ({ admin }) => {
    const { data, error } = await admin
      .from("tier_entitlements")
      .select("*")
      .order("feature_key", { ascending: true })
      .order("tier", { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? []) as TierEntitlementRow[]
  })
}

export async function updateTierEntitlement(
  input: TierEntitlementUpdateInput,
): Promise<AdminActionResult<TierEntitlementRow>> {
  return withSection("controls", "manage", async ({ admin, userId }) => {
    // Upsert so admins can enable a previously-unseeded (tier, key).
    const row = {
      tier: input.tier,
      feature_key: input.feature_key,
      enabled: input.patch.enabled ?? false,
      limit_value: input.patch.limit_value ?? null,
      notes: input.patch.notes ?? "",
      updated_by: userId,
    }
    const { data, error } = await admin
      .from("tier_entitlements")
      .upsert(row, { onConflict: "tier,feature_key" })
      .select("*")
      .single()
    if (error) throw new Error(error.message)

    await writeConfigAudit(
      admin,
      userId,
      "tier_entitlement",
      `${input.tier}:${input.feature_key}`,
      "update",
      input.patch,
    )
    revalidatePath("/admin/controls")
    return data as TierEntitlementRow
  })
}

// ===========================================================================
// App Config
// ===========================================================================

export async function getAppConfig(): Promise<AdminActionResult<AppConfigRow | null>> {
  return withSection("controls", "view", async ({ admin }) => {
    const { data, error } = await admin
      .from("app_config")
      .select("*")
      .eq("id", "global")
      .maybeSingle()
    if (error) throw new Error(error.message)
    return (data as AppConfigRow | null) ?? null
  })
}

export async function updateAppConfig(
  input: AppConfigUpdateInput,
): Promise<AdminActionResult<AppConfigRow>> {
  return withSection("controls", "manage", async ({ admin, userId }) => {
    const patch = { ...input.patch, updated_by: userId }
    const { data, error } = await admin
      .from("app_config")
      .update(patch)
      .eq("id", "global")
      .select("*")
      .single()
    if (error) throw new Error(error.message)

    await writeConfigAudit(admin, userId, "app_config", "global", "update", input.patch)
    // Maintenance mode affects the customer layout — revalidate site root too.
    revalidatePath("/", "layout")
    revalidatePath("/admin/controls")
    return data as AppConfigRow
  })
}

// ===========================================================================
// Aggregate stats
// ===========================================================================

export async function getAdminControlsStats(): Promise<AdminActionResult<AdminControlsStats>> {
  return withSection("controls", "view", async ({ admin }) => {
    const [flagsRes, entitlementsRes, cfgRes, auditRes] = await Promise.all([
      admin.from("feature_flags").select("key, enabled"),
      admin.from("tier_entitlements").select("id", { count: "exact", head: true }),
      admin.from("app_config").select("maintenance_mode, updated_at").eq("id", "global").maybeSingle(),
      admin
        .from("admin_config_audit")
        .select("created_at")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])

    const flagRows = (flagsRes.data ?? []) as Array<{ key: string; enabled: boolean }>
    const enabledCount = flagRows.filter((f) => f.enabled).length

    return {
      feature_flags_total: flagRows.length,
      feature_flags_enabled: enabledCount,
      tier_entitlements_total: entitlementsRes.count ?? 0,
      maintenance_mode: (cfgRes.data?.maintenance_mode as boolean | undefined) ?? false,
      last_config_change_at:
        (auditRes.data?.created_at as string | undefined) ??
        (cfgRes.data?.updated_at as string | undefined) ??
        null,
    }
  })
}

// ===========================================================================
// Audit history (for the Controls page history drawer)
// ===========================================================================

export async function listControlsAudit(
  limit = 50,
): Promise<AdminActionResult<ConfigAuditRow[]>> {
  return withSection("controls", "view", async ({ admin }) => {
    const { data, error } = await admin
      .from("admin_config_audit")
      .select("*")
      .in("entity_type", ["feature_flag", "tier_entitlement", "app_config"])
      .order("created_at", { ascending: false })
      .limit(limit)
    if (error) throw new Error(error.message)
    return (data ?? []) as ConfigAuditRow[]
  })
}
