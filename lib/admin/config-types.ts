/**
 * Shared types for Admin Controls (/admin/controls).
 *
 * Covers three underlying tables (all created by scripts/024):
 *   - feature_flags        (key-addressed)
 *   - tier_entitlements    ((tier, feature_key)-addressed)
 *   - app_config           (singleton row, id='global')
 *
 * Plus admin_config_audit for the History surface.
 */

// -----------------------------------------------------------------------------
// Feature flags
// -----------------------------------------------------------------------------

/** Audience targets available on the feature_flags table. */
export const FEATURE_FLAG_AUDIENCES = ["all", "paid", "free", "internal"] as const
export type FeatureFlagAudience = (typeof FEATURE_FLAG_AUDIENCES)[number]

export type FeatureFlagRow = {
  key: string
  label: string
  description: string
  enabled: boolean
  rollout_percent: number
  audience: FeatureFlagAudience
  created_at: string
  updated_at: string
  created_by: string | null
  updated_by: string | null
}

export type FeatureFlagCreateInput = {
  key: string
  label: string
  description?: string
  enabled?: boolean
  rollout_percent?: number
  audience?: FeatureFlagAudience
}

export type FeatureFlagUpdateInput = {
  key: string
  patch: Partial<Omit<FeatureFlagRow, "key" | "created_at" | "updated_at" | "created_by" | "updated_by">>
}

// -----------------------------------------------------------------------------
// Tier entitlements
// -----------------------------------------------------------------------------

export const ENTITLEMENT_TIERS = ["free", "paid"] as const
export type EntitlementTier = (typeof ENTITLEMENT_TIERS)[number]

export type TierEntitlementRow = {
  id: string
  tier: EntitlementTier
  feature_key: string
  enabled: boolean
  limit_value: number | null
  notes: string
  updated_at: string
  updated_by: string | null
}

export type TierEntitlementUpdateInput = {
  tier: EntitlementTier
  feature_key: string
  patch: Partial<Pick<TierEntitlementRow, "enabled" | "limit_value" | "notes">>
}

// -----------------------------------------------------------------------------
// App config (singleton)
// -----------------------------------------------------------------------------

export type AppConfigRow = {
  id: "global"
  config: Record<string, unknown>
  maintenance_mode: boolean
  maintenance_message: string
  updated_at: string
  updated_by: string | null
}

export type AppConfigUpdateInput = {
  patch: Partial<Pick<AppConfigRow, "config" | "maintenance_mode" | "maintenance_message">>
}

// -----------------------------------------------------------------------------
// Aggregate stats surface (for the ControlsStatsStrip)
// -----------------------------------------------------------------------------

export type AdminControlsStats = {
  feature_flags_total: number
  feature_flags_enabled: number
  tier_entitlements_total: number
  maintenance_mode: boolean
  last_config_change_at: string | null
}

// -----------------------------------------------------------------------------
// Audit shape (subset — full shape lives in audit-types.ts)
// -----------------------------------------------------------------------------

export type ConfigAuditRow = {
  id: string
  entity_type: string
  entity_id: string | null
  actor_user_id: string | null
  action: string
  changes: Record<string, unknown>
  note: string | null
  created_at: string
}
