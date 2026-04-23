/**
 * TypeScript types for the Rewards Engine tables.
 * Matches the schema created in scripts/030_rewards_schema.sql.
 *
 * ARCHITECTURAL INVARIANT:
 * - users.tier ("free" | "vip") = Access Tier — controls app features/paywall
 * - LoyaltyRank ("bronze"|"silver"|"gold"|"platinum") = Gamification layer
 * These are SEPARATE concepts and must never be merged.
 */

// ─── Program Rules ────────────────────────────────────────────────────────────

export type ProgramRuleFrequency = "one_time" | "weekly" | "monthly" | "recurring"

export type ProgramRuleTrigger =
  | "app_download"
  | "preorder_submitted"
  | "referral_booked"
  | "seasonal_maintenance"
  | "monthly_promo"
  | "push_opt_in"
  | "review_left"
  | "social_share"
  | "iaq_campaign"
  | "custom"

export interface ProgramRule {
  id: string
  name: string
  trigger_type: ProgramRuleTrigger | string
  credits_awarded: number
  frequency: ProgramRuleFrequency
  starts_at: string | null
  ends_at: string | null
  is_active: boolean
  requires_approval: boolean
  notes: string | null
  audience: string | null
  created_at: string
  updated_at: string
}

export type ProgramRuleInput = Omit<ProgramRule, "id" | "created_at" | "updated_at">

// ─── Achievements ─────────────────────────────────────────────────────────────

export interface Achievement {
  id: string
  title: string
  description: string | null
  badge_image_url: string | null
  credits_reward: number
  tier_score_value: number
  qualification_rule: string | null
  is_repeatable: boolean
  is_active: boolean
  sort_order: number
  created_at: string
  updated_at: string
}

export type AchievementInput = Omit<Achievement, "id" | "created_at" | "updated_at">

export interface UserAchievement {
  id: string
  user_id: string
  achievement_id: string
  awarded_at: string
  awarded_by: string | null
  notes: string | null
  // Joined fields
  achievement_title?: string
  user_name?: string
  user_email?: string
}

// ─── Loyalty Tiers ────────────────────────────────────────────────────────────

export interface LoyaltyTierRow {
  id: string
  name: string
  color_hex: string | null
  min_tier_score: number
  reward_multiplier: number
  perks_text: string | null
  auto_upgrade: boolean
  sort_order: number
  created_at: string
  updated_at: string
}

export type LoyaltyTierInput = Omit<LoyaltyTierRow, "id" | "created_at" | "updated_at">

// ─── Credit Store Items ───────────────────────────────────────────────────────

export type CreditStoreCategory =
  | "filters"
  | "iaq"
  | "thermostats"
  | "service_perks"
  | "merchandise"
  | "seasonal_giveaway"
  | "grand_prize"
  | "other"

export interface CreditStoreItem {
  id: string
  title: string
  subtitle: string | null
  description: string | null
  image_url: string | null
  credits_cost: number
  category: CreditStoreCategory | string | null
  inventory_cap: number | null
  redemption_limit_per_user: number | null
  is_featured: boolean
  is_active: boolean
  requires_approval: boolean
  fulfillment_notes: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

export type CreditStoreItemInput = Omit<CreditStoreItem, "id" | "created_at" | "updated_at">

// ─── Redemptions ──────────────────────────────────────────────────────────────

export type RedemptionStatus = "pending" | "approved" | "fulfilled" | "rejected" | "refunded"

export interface Redemption {
  id: string
  user_id: string
  credit_store_item_id: string
  credits_spent: number
  status: RedemptionStatus
  admin_notes: string | null
  actioned_by: string | null
  actioned_at: string | null
  created_at: string
  updated_at: string
  // Joined fields
  user_name?: string
  user_email?: string
  item_title?: string
}

export interface RedemptionStatusUpdate {
  redemption_id: string
  status: RedemptionStatus
  admin_notes?: string
  restore_credits?: boolean
}

// ─── Admin Ledger ─────────────────────────────────────────────────────────────

export interface LedgerEntry {
  id: string
  user_id: string
  credits: number
  type: string
  reason: string | null
  created_at: string
}

export interface ManualCreditAdjustment {
  user_id: string
  amount: number // positive = grant, negative = deduct
  reason: string
}
