// Shared row shapes for Coupons & Promotions.
// Lives in a plain module for the same "use server" compatibility
// reason documented in product-types.ts.

export type CouponDiscountType = "percent" | "flat" | "free_service"

export type CouponAppliesTo = "all" | "products" | "categories"

export const COUPON_DISCOUNT_TYPE_LABEL: Record<CouponDiscountType, string> = {
  percent: "Percent Off",
  flat: "Flat Amount",
  free_service: "Free Service",
}

export type CouponRow = {
  id: string
  code: string
  title: string
  description: string

  // Discount math
  discount_type: CouponDiscountType
  /**
   * Meaning depends on discount_type:
   *   - 'percent'       basis points (1500 = 15.00%)
   *   - 'flat'          cents
   *   - 'free_service'  ignored
   */
  discount_value: number
  discount_display_text: string

  // Lifecycle
  starts_at: string | null
  expires_at: string | null
  is_active: boolean

  // Targeting
  is_exclusive: boolean
  applies_to: CouponAppliesTo
  product_ids: string[]
  category_filters: string[]

  // Rules
  min_subtotal_cents: number
  max_uses_total: number | null
  max_uses_per_user: number | null
  stackable: boolean

  // Notes
  internal_notes: string

  // Provenance
  created_at: string
  updated_at: string
  created_by: string | null
  updated_by: string | null

  // Aggregates (populated by list queries)
  redemption_count: number
  total_discount_applied_cents: number
}

export type CouponRedemptionRow = {
  id: string
  coupon_id: string
  user_id: string | null
  user_email: string | null
  user_name: string | null
  order_ref: string | null
  discount_applied_cents: number
  metadata: Record<string, unknown>
  created_at: string
}

export type CouponAuditRow = {
  id: string
  coupon_id: string | null
  actor_user_id: string | null
  actor_name: string | null
  actor_email: string | null
  action: string
  changes: Record<string, unknown>
  note: string | null
  created_at: string
}

export type CouponStats = {
  total: number
  active: number
  inactive: number
  expired: number
  expiringSoon: number // within 30 days
  exclusiveCount: number
  totalRedemptions: number
  totalDiscountAppliedCents: number
}
