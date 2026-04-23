/**
 * Single source of truth for Elevate loyalty tiers.
 *
 * All tier calculations across the app (rewards page, loyalty page,
 * profile header, etc.) MUST go through these helpers. Do NOT
 * re-derive tiers inline — duplication is what caused the two
 * mismatched calculators we just deleted in Phase 3.
 */

export type LoyaltyTierId = "bronze" | "silver" | "gold" | "platinum"

export interface LoyaltyTier {
  id: LoyaltyTierId
  name: string
  threshold: number
  /** Tailwind class for the tier's identity color swatch. */
  color: string
}

/**
 * Tier thresholds in ascending order. Index 0 is the default tier
 * for any user with 0 credits (i.e., brand-new signups before their
 * Welcome Bonus lands — unlikely, but handled).
 */
export const LOYALTY_TIERS: readonly LoyaltyTier[] = [
  { id: "bronze",   name: "Bronze",   threshold: 0,    color: "bg-amber-600" },
  { id: "silver",   name: "Silver",   threshold: 2000, color: "bg-gray-400"  },
  { id: "gold",     name: "Gold",     threshold: 5000, color: "bg-amber-400" },
  { id: "platinum", name: "Platinum", threshold: 9000, color: "bg-blue-400"  },
] as const

/**
 * Returns the highest tier the user currently qualifies for based on
 * their lifetime credits balance. Never returns null — a user with 0
 * credits still gets Bronze.
 */
export function getTierFromCredits(credits: number): LoyaltyTier {
  const safe = Number.isFinite(credits) ? Math.max(0, credits) : 0
  // Walk high → low so we return the top tier that matches.
  for (let i = LOYALTY_TIERS.length - 1; i >= 0; i--) {
    if (safe >= LOYALTY_TIERS[i].threshold) return LOYALTY_TIERS[i]
  }
  return LOYALTY_TIERS[0]
}

/**
 * Returns the next tier up, or null if the user is already at the
 * top tier.
 */
export function getNextTier(credits: number): LoyaltyTier | null {
  const safe = Number.isFinite(credits) ? Math.max(0, credits) : 0
  return LOYALTY_TIERS.find((t) => t.threshold > safe) ?? null
}

/**
 * Progress toward the next tier, as a 0–1 fraction. Returns 1 when
 * the user is at the top tier (UI can render a full bar with a
 * "max tier" label).
 */
export function getTierProgress(credits: number): number {
  const current = getTierFromCredits(credits)
  const next = getNextTier(credits)
  if (!next) return 1
  const span = next.threshold - current.threshold
  if (span <= 0) return 1
  return Math.min(1, Math.max(0, (credits - current.threshold) / span))
}

/**
 * Credits needed to reach the next tier, or 0 if at the top.
 */
export function getCreditsToNextTier(credits: number): number {
  const next = getNextTier(credits)
  return next ? Math.max(0, next.threshold - credits) : 0
}
