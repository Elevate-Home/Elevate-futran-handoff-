'use server'

import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { isPaidTier } from '@/lib/tier-label'

export interface LoyaltyBadge {
  id: 'early' | 'profile' | 'vip-sensors' | 'referrer'
  name: string
  description: string
  /** Short emoji used in UI. Per house style we normally avoid emojis
   *  but for badge mini-icons inside the Rewards page they're fine. */
  icon: string
  unlocked: boolean
}

export interface LoyaltyTransaction {
  id: string
  credits: number
  type: string
  reason: string
  created_at: string
}

export interface LoyaltyData {
  success: boolean
  error?: string
  credits: number
  tier: string
  transactions: LoyaltyTransaction[]
  badges: LoyaltyBadge[]
  referralCount: number
}

export async function getLoyaltyData(): Promise<LoyaltyData> {
  const supabase = await createClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    redirect('/login')
  }

  // Run user + ledger + comfort-profile existence queries in parallel.
  const [userRes, ledgerRes, comfortRes] = await Promise.all([
    supabase
      .from('users')
      .select('credits, tier')
      .eq('id', session.user.id)
      .single(),
    supabase
      .from('loyalty_ledger')
      .select('*')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('comfort_profiles')
      .select('id, happy_number')
      .eq('user_id', session.user.id)
      .maybeSingle(),
  ])

  if (userRes.error) {
    return {
      success: false,
      error: userRes.error.message,
      credits: 0,
      tier: 'free',
      transactions: [],
      badges: [],
      referralCount: 0,
    }
  }

  if (ledgerRes.error) {
    return {
      success: false,
      error: ledgerRes.error.message,
      credits: userRes.data?.credits ?? 0,
      tier: userRes.data?.tier ?? 'free',
      transactions: [],
      badges: [],
      referralCount: 0,
    }
  }

  const transactions = (ledgerRes.data ?? []) as LoyaltyTransaction[]
  const credits = userRes.data?.credits ?? 0
  const tier = userRes.data?.tier ?? 'free'

  // --- Badge unlock rules (real DB conditions) ---
  // Early Believer: any non-free tier. `isPaidTier` handles the legacy
  // `vip` DB value and also admits admin/employee accounts so test/QA
  // flows see the badge they expect.
  const earlyBeliever = isPaidTier(tier as string | null | undefined)

  // Know Thyself: user has a comfort_profiles row AND a calculated happy number.
  const knowThyself = !!comfortRes.data && comfortRes.data.happy_number !== null

  // Community Builder: 3+ successful referral credit rows in the ledger.
  const referralCount = transactions.filter(
    (t) => t.type === 'referral' || /referral/i.test(t.reason ?? ''),
  ).length
  const communityBuilder = referralCount >= 3

  // VIP Sensors Installed: placeholder until we have a hardware-linkage
  // table. Keep locked for now — no honest signal exists in the DB.
  const sensorsInstalled = false

  const badges: LoyaltyBadge[] = [
    {
      id: 'early',
      name: 'Early Believer',
      description: 'VIP preorder customer',
      icon: '🚀',
      unlocked: earlyBeliever,
    },
    {
      id: 'profile',
      name: 'Know Thyself',
      description: 'Completed comfort profile',
      icon: '🎯',
      unlocked: knowThyself,
    },
    {
      id: 'vip-sensors',
      name: 'VIP Sensors Installed',
      description: 'Hardware installed & active',
      icon: '👁️',
      unlocked: sensorsInstalled,
    },
    {
      id: 'referrer',
      name: 'Community Builder',
      description: '3+ successful referrals',
      icon: '🤝',
      unlocked: communityBuilder,
    },
  ]

  return {
    success: true,
    credits,
    tier,
    transactions,
    badges,
    referralCount,
  }
}

/**
 * Spend credits on a redemption request.
 *
 * Credits move out of the user's balance and a negative-signed row lands in
 * loyalty_ledger with type='spend'. The reason string should describe what
 * the user is redeeming (e.g. "Redeem: $5 off next service").
 *
 * Honesty note: this records a *request*. Elevate's reward fulfillment
 * process happens out-of-band (a team member reaches out). The ledger is
 * the source of truth for how many credits were committed.
 */
export async function spendCredits(
  amount: number,
  reason: string,
): Promise<{ success: true; newCredits: number } | { success: false; error: string }> {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, error: 'Redemption amount must be positive' }
  }
  if (!reason || typeof reason !== 'string') {
    return { success: false, error: 'Redemption reason is required' }
  }

  const supabase = await createClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    redirect('/login')
  }

  // Read current credits so we can refuse when the user can't afford it.
  const { data: userData, error: readError } = await supabase
    .from('users')
    .select('credits')
    .eq('id', session.user.id)
    .single()

  if (readError) {
    return { success: false, error: readError.message }
  }

  const current = userData?.credits ?? 0
  if (current < amount) {
    return {
      success: false,
      error: `Not enough credits. You have ${current}, need ${amount}.`,
    }
  }

  const newCredits = current - amount

  // Deduct from users.credits
  const { error: updateError } = await supabase
    .from('users')
    .update({ credits: newCredits })
    .eq('id', session.user.id)

  if (updateError) {
    return { success: false, error: updateError.message }
  }

  // Record the redemption in the ledger (negative credits, type='spend').
  const { error: logError } = await supabase
    .from('loyalty_ledger')
    .insert({
      user_id: session.user.id,
      credits: -Math.abs(amount),
      type: 'spend',
      reason,
    })

  if (logError) {
    // Best-effort rollback of the balance so the ledger stays consistent.
    // If this rollback fails we surface the original insert error since
    // that's the actionable problem.
    await supabase
      .from('users')
      .update({ credits: current })
      .eq('id', session.user.id)
    return { success: false, error: logError.message }
  }

  return { success: true, newCredits }
}

// ─── Consumer Credits Store ───────────────────────────────────────────────────

export interface CreditStoreItemPublic {
  id: string
  title: string
  subtitle: string | null
  description: string | null
  image_url: string | null
  credits_cost: number
  category: string | null
  is_featured: boolean
  requires_approval: boolean
}

/**
 * Fetch active credit store items for the consumer redemption modal.
 * Returns items sorted by sort_order. Falls back to empty array on error.
 */
export async function getCreditStoreItemsForConsumer(): Promise<{
  success: true
  items: CreditStoreItemPublic[]
} | { success: false; error: string }> {
  const supabase = await createClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) redirect('/login')

  const { data, error } = await supabase
    .from('credit_store_items')
    .select('id, title, subtitle, description, image_url, credits_cost, category, is_featured, requires_approval')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })

  if (error) return { success: false, error: error.message }
  return { success: true, items: (data ?? []) as CreditStoreItemPublic[] }
}

/**
 * Redeem a credit store item.
 *
 * Credit lifecycle:
 *  1. Credits deducted immediately from users.credits.
 *  2. loyalty_ledger row written with type='redemption_hold' (negative).
 *  3. redemptions row inserted with status='pending'.
 *
 * Rejection/refund restores credits (handled by admin actions).
 */
export async function redeemCreditStoreItem(
  item_id: string,
  item_title: string,
  credits_cost: number,
): Promise<{ success: true } | { success: false; error: string }> {
  if (!item_id || credits_cost <= 0) {
    return { success: false, error: 'Invalid redemption request' }
  }

  const supabase = await createClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) redirect('/login')

  // Read current balance
  const { data: userData, error: readError } = await supabase
    .from('users')
    .select('credits')
    .eq('id', session.user.id)
    .single()

  if (readError) return { success: false, error: readError.message }

  const current = userData?.credits ?? 0
  if (current < credits_cost) {
    return {
      success: false,
      error: `Not enough credits. You have ${current}, need ${credits_cost}.`,
    }
  }

  const newCredits = current - credits_cost

  // Deduct balance
  const { error: updateError } = await supabase
    .from('users')
    .update({ credits: newCredits })
    .eq('id', session.user.id)

  if (updateError) return { success: false, error: updateError.message }

  // Ledger row
  const { error: ledgerError } = await supabase
    .from('loyalty_ledger')
    .insert({
      user_id: session.user.id,
      credits: -Math.abs(credits_cost),
      type: 'redemption_hold',
      reason: `Redemption pending: ${item_title}`,
    })

  if (ledgerError) {
    // Roll back balance
    await supabase.from('users').update({ credits: current }).eq('id', session.user.id)
    return { success: false, error: ledgerError.message }
  }

  // Insert redemption request
  const { error: redemptionError } = await supabase
    .from('redemptions')
    .insert({
      user_id: session.user.id,
      credit_store_item_id: item_id,
      credits_spent: credits_cost,
      status: 'pending',
    })

  if (redemptionError) {
    // Roll back balance + ledger is best-effort
    await supabase.from('users').update({ credits: current }).eq('id', session.user.id)
    return { success: false, error: redemptionError.message }
  }

  return { success: true }
}

// ─── Consumer Achievement Badges ─────────────────────────────────────────────

export interface AchievementBadge {
  id: string
  achievement_id: string
  title: string
  description: string | null
  badge_image_url: string | null
  credits_reward: number
  tier_score_value: number
  sort_order: number
  awarded_at: string
}

export interface UpcomingMilestone {
  id: string
  title: string
  description: string | null
  badge_image_url: string | null
  credits_reward: number
  tier_score_value: number
  sort_order: number
}

export async function getUserAchievements(userId: string): Promise<{
  earned: AchievementBadge[]
  upcoming: UpcomingMilestone[]
}> {
  const supabase = await createClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) redirect('/login')

  // Fetch all active achievements
  const { data: allAchievements } = await supabase
    .from('achievements')
    .select('id, title, description, badge_image_url, credits_reward, tier_score_value, sort_order')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })

  // Fetch this user's earned achievements
  const { data: userAchievements } = await supabase
    .from('user_achievements')
    .select('id, achievement_id, awarded_at')
    .eq('user_id', userId)
    .order('awarded_at', { ascending: false })

  const earnedIds = new Set((userAchievements ?? []).map((ua: any) => ua.achievement_id))

  const earned: AchievementBadge[] = (userAchievements ?? []).map((ua: any) => {
    const ach = (allAchievements ?? []).find((a: any) => a.id === ua.achievement_id)
    return {
      id: ua.id,
      achievement_id: ua.achievement_id,
      title: ach?.title ?? 'Achievement',
      description: ach?.description ?? null,
      badge_image_url: ach?.badge_image_url ?? null,
      credits_reward: ach?.credits_reward ?? 0,
      tier_score_value: ach?.tier_score_value ?? 0,
      sort_order: ach?.sort_order ?? 0,
      awarded_at: ua.awarded_at,
    }
  })

  const upcoming: UpcomingMilestone[] = (allAchievements ?? [])
    .filter((a: any) => !earnedIds.has(a.id))
    .map((a: any) => ({
      id: a.id,
      title: a.title,
      description: a.description,
      badge_image_url: a.badge_image_url,
      credits_reward: a.credits_reward,
      tier_score_value: a.tier_score_value,
      sort_order: a.sort_order,
    }))
    .slice(0, 6) // Show next 6 upcoming milestones

  return { earned, upcoming }
}

export async function addCredits(amount: number, reason: string) {
  const supabase = await createClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    redirect('/login')
  }

  // Get current credits
  const { data: userData } = await supabase
    .from('users')
    .select('credits')
    .eq('id', session.user.id)
    .single()

  const newCredits = (userData?.credits || 0) + amount

  // Update user credits
  const { error: updateError } = await supabase
    .from('users')
    .update({ credits: newCredits })
    .eq('id', session.user.id)

  if (updateError) {
    return { success: false, error: updateError.message }
  }

  // Log transaction in loyalty_ledger
  const { error: logError } = await supabase
    .from('loyalty_ledger')
    .insert({
      user_id: session.user.id,
      credits: amount,
      type: 'earn',
      reason,
    })

  if (logError) {
    return { success: false, error: logError.message }
  }

  return { success: true, newCredits }
}
