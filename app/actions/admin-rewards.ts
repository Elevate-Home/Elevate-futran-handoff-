"use server"

import { withAdmin, type AdminActionResult } from "@/lib/admin/with-admin"
import type {
  ProgramRule,
  ProgramRuleInput,
  Achievement,
  AchievementInput,
  UserAchievement,
  LoyaltyTierRow,
  LoyaltyTierInput,
  CreditStoreItem,
  CreditStoreItemInput,
  Redemption,
  RedemptionStatus,
  LedgerEntry,
  ManualCreditAdjustment,
} from "@/lib/admin/rewards-types"

// ─── Program Rules ────────────────────────────────────────────────────────────

export async function getProgramRules(): Promise<AdminActionResult<ProgramRule[]>> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("program_rules")
      .select("*")
      .order("created_at", { ascending: false })
    if (error) throw new Error(error.message)
    return (data ?? []) as ProgramRule[]
  })
}

export async function upsertProgramRule(
  input: ProgramRuleInput & { id?: string }
): Promise<AdminActionResult<ProgramRule>> {
  return withAdmin(async ({ admin }) => {
    const { id, ...fields } = input as ProgramRuleInput & { id?: string }
    const payload = { ...fields, updated_at: new Date().toISOString() }
    const query = id
      ? admin.from("program_rules").update(payload).eq("id", id).select().single()
      : admin.from("program_rules").insert(payload).select().single()
    const { data, error } = await query
    if (error) throw new Error(error.message)
    return data as ProgramRule
  })
}

export async function deleteProgramRule(id: string): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin }) => {
    const { error } = await admin.from("program_rules").delete().eq("id", id)
    if (error) throw new Error(error.message)
    return null
  })
}

export async function toggleProgramRule(id: string, is_active: boolean): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin }) => {
    const { error } = await admin
      .from("program_rules")
      .update({ is_active, updated_at: new Date().toISOString() })
      .eq("id", id)
    if (error) throw new Error(error.message)
    return null
  })
}

// ─── Achievements ─────────────────────────────────────────────────────────────

export async function getAchievements(): Promise<AdminActionResult<Achievement[]>> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("achievements")
      .select("*")
      .order("sort_order", { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? []) as Achievement[]
  })
}

export async function upsertAchievement(
  input: AchievementInput & { id?: string }
): Promise<AdminActionResult<Achievement>> {
  return withAdmin(async ({ admin }) => {
    const { id, ...fields } = input as AchievementInput & { id?: string }
    const payload = { ...fields, updated_at: new Date().toISOString() }
    const query = id
      ? admin.from("achievements").update(payload).eq("id", id).select().single()
      : admin.from("achievements").insert(payload).select().single()
    const { data, error } = await query
    if (error) throw new Error(error.message)
    return data as Achievement
  })
}

export async function deleteAchievement(id: string): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin }) => {
    const { error } = await admin.from("achievements").delete().eq("id", id)
    if (error) throw new Error(error.message)
    return null
  })
}

export async function getRecentUserAchievements(limit = 20): Promise<AdminActionResult<UserAchievement[]>> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("user_achievements")
      .select(`
        id, user_id, achievement_id, awarded_at, awarded_by, notes,
        achievements ( title ),
        users ( name, email )
      `)
      .order("awarded_at", { ascending: false })
      .limit(limit)
    if (error) throw new Error(error.message)
    return ((data ?? []) as any[]).map((row) => ({
      id: row.id,
      user_id: row.user_id,
      achievement_id: row.achievement_id,
      awarded_at: row.awarded_at,
      awarded_by: row.awarded_by,
      notes: row.notes,
      achievement_title: row.achievements?.title ?? null,
      user_name: row.users?.name ?? null,
      user_email: row.users?.email ?? null,
    })) as UserAchievement[]
  })
}

export async function awardAchievementToUser(
  user_id: string,
  achievement_id: string,
  notes?: string
): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin, userId: awarded_by }) => {
    // Check achievement exists and is active
    const { data: achievement, error: achError } = await admin
      .from("achievements")
      .select("id, credits_reward, is_repeatable")
      .eq("id", achievement_id)
      .single()
    if (achError || !achievement) throw new Error("Achievement not found")

    // Check for existing award if not repeatable
    if (!achievement.is_repeatable) {
      const { data: existing } = await admin
        .from("user_achievements")
        .select("id")
        .eq("user_id", user_id)
        .eq("achievement_id", achievement_id)
        .maybeSingle()
      if (existing) throw new Error("Achievement already awarded to this user")
    }

    // Insert user_achievement
    const { error: insertError } = await admin.from("user_achievements").insert({
      user_id,
      achievement_id,
      awarded_by,
      notes: notes ?? null,
    })
    if (insertError) throw new Error(insertError.message)

    // Award credits if applicable
    if (achievement.credits_reward > 0) {
      const { error: ledgerError } = await admin.from("loyalty_ledger").insert({
        user_id,
        credits: achievement.credits_reward,
        type: "bonus",
        reason: `Achievement awarded`,
      })
      if (ledgerError) throw new Error(ledgerError.message)

      const { data: user, error: readError } = await admin
        .from("users")
        .select("credits")
        .eq("id", user_id)
        .single()
      if (readError) throw new Error(readError.message)

      const { error: updateError } = await admin
        .from("users")
        .update({
          credits: (user?.credits ?? 0) + achievement.credits_reward,
          updated_at: new Date().toISOString(),
        })
        .eq("id", user_id)
      if (updateError) throw new Error(updateError.message)
    }

    return null
  })
}

// ─── Loyalty Tiers ────────────────────────────────────────────────────────────

export async function getLoyaltyTiers(): Promise<AdminActionResult<LoyaltyTierRow[]>> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("loyalty_tiers")
      .select("*")
      .order("sort_order", { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? []) as LoyaltyTierRow[]
  })
}

export async function upsertLoyaltyTier(
  input: LoyaltyTierInput & { id?: string }
): Promise<AdminActionResult<LoyaltyTierRow>> {
  return withAdmin(async ({ admin }) => {
    const { id, ...fields } = input as LoyaltyTierInput & { id?: string }
    const payload = { ...fields, updated_at: new Date().toISOString() }
    const query = id
      ? admin.from("loyalty_tiers").update(payload).eq("id", id).select().single()
      : admin.from("loyalty_tiers").insert(payload).select().single()
    const { data, error } = await query
    if (error) throw new Error(error.message)
    return data as LoyaltyTierRow
  })
}

// ─── Credits Store Items ──────────────────────────────────────────────────────

export async function getCreditStoreItems(): Promise<AdminActionResult<CreditStoreItem[]>> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("credit_store_items")
      .select("*")
      .order("sort_order", { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? []) as CreditStoreItem[]
  })
}

export async function upsertCreditStoreItem(
  input: CreditStoreItemInput & { id?: string }
): Promise<AdminActionResult<CreditStoreItem>> {
  return withAdmin(async ({ admin }) => {
    const { id, ...fields } = input as CreditStoreItemInput & { id?: string }
    const payload = { ...fields, updated_at: new Date().toISOString() }
    const query = id
      ? admin.from("credit_store_items").update(payload).eq("id", id).select().single()
      : admin.from("credit_store_items").insert(payload).select().single()
    const { data, error } = await query
    if (error) throw new Error(error.message)
    return data as CreditStoreItem
  })
}

export async function deleteCreditStoreItem(id: string): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin }) => {
    const { error } = await admin.from("credit_store_items").delete().eq("id", id)
    if (error) throw new Error(error.message)
    return null
  })
}

// ─── Redemptions ──────────────────────────────────────────────────────────────

export async function getRedemptions(
  status?: RedemptionStatus
): Promise<AdminActionResult<Redemption[]>> {
  return withAdmin(async ({ admin }) => {
    let query = admin
      .from("redemptions")
      .select(`
        id, user_id, credit_store_item_id, credits_spent, status,
        admin_notes, actioned_by, actioned_at, created_at, updated_at,
        users ( name, email ),
        credit_store_items ( title )
      `)
      .order("created_at", { ascending: false })

    if (status) query = query.eq("status", status)

    const { data, error } = await query
    if (error) throw new Error(error.message)

    return ((data ?? []) as any[]).map((row) => ({
      ...row,
      user_name: row.users?.name ?? null,
      user_email: row.users?.email ?? null,
      item_title: row.credit_store_items?.title ?? null,
    })) as Redemption[]
  })
}

export async function updateRedemptionStatus(
  redemption_id: string,
  status: RedemptionStatus,
  admin_notes?: string
): Promise<AdminActionResult<null>> {
  return withAdmin(async ({ admin, userId: actioned_by }) => {
    // Fetch the current redemption
    const { data: redemption, error: fetchError } = await admin
      .from("redemptions")
      .select("id, user_id, credits_spent, status")
      .eq("id", redemption_id)
      .single()
    if (fetchError || !redemption) throw new Error("Redemption not found")

    // Restore credits on rejection or refund
    const shouldRestoreCredits = status === "rejected" || status === "refunded"
    if (shouldRestoreCredits) {
      const { error: ledgerError } = await admin.from("loyalty_ledger").insert({
        user_id: redemption.user_id,
        credits: redemption.credits_spent,
        type: "redemption_release",
        reason: `Redemption ${status} — credits restored`,
      })
      if (ledgerError) throw new Error(ledgerError.message)

      const { data: user } = await admin
        .from("users")
        .select("credits")
        .eq("id", redemption.user_id)
        .single()
      await admin
        .from("users")
        .update({
          credits: (user?.credits ?? 0) + redemption.credits_spent,
          updated_at: new Date().toISOString(),
        })
        .eq("id", redemption.user_id)
    }

    // Update redemption status
    const { error: updateError } = await admin
      .from("redemptions")
      .update({
        status,
        admin_notes: admin_notes ?? null,
        actioned_by,
        actioned_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", redemption_id)
    if (updateError) throw new Error(updateError.message)

    return null
  })
}

// ─── Manual Ledger ────────────────────────────────────────────────────────────

export async function getCustomerLedger(
  user_id: string,
  limit = 20
): Promise<AdminActionResult<{ balance: number; entries: LedgerEntry[] }>> {
  return withAdmin(async ({ admin }) => {
    const [userResult, ledgerResult] = await Promise.all([
      admin.from("users").select("credits").eq("id", user_id).single(),
      admin
        .from("loyalty_ledger")
        .select("id, user_id, credits, type, reason, created_at")
        .eq("user_id", user_id)
        .order("created_at", { ascending: false })
        .limit(limit),
    ])
    if (userResult.error) throw new Error(userResult.error.message)
    return {
      balance: userResult.data?.credits ?? 0,
      entries: (ledgerResult.data ?? []) as LedgerEntry[],
    }
  })
}

export async function adminGrantCredits(
  adjustment: ManualCreditAdjustment
): Promise<AdminActionResult<number>> {
  return withAdmin(async ({ admin, userId: actioned_by }) => {
    const { user_id, amount, reason } = adjustment
    if (!reason?.trim()) throw new Error("Reason is required for credit adjustments")
    if (amount === 0) throw new Error("Amount must be non-zero")

    const { error: ledgerError } = await admin.from("loyalty_ledger").insert({
      user_id,
      credits: amount,
      type: "adjustment",
      reason: `[Admin ${actioned_by?.slice(0, 8)}] ${reason}`,
    })
    if (ledgerError) throw new Error(ledgerError.message)

    const { data: user, error: userError } = await admin
      .from("users")
      .select("credits")
      .eq("id", user_id)
      .single()
    if (userError) throw new Error(userError.message)

    const newBalance = (user?.credits ?? 0) + amount
    const { error: updateError } = await admin
      .from("users")
      .update({ credits: newBalance, updated_at: new Date().toISOString() })
      .eq("id", user_id)
    if (updateError) throw new Error(updateError.message)

    return newBalance
  })
}

export async function adminDeductCredits(
  adjustment: ManualCreditAdjustment
): Promise<AdminActionResult<number>> {
  // Deductions are just grants with a negative amount
  return adminGrantCredits({
    ...adjustment,
    amount: -Math.abs(adjustment.amount),
  })
}

// ─── Customer Search ──────────────────────────────────────────────────────────

export async function searchUsersForLedger(
  query: string
): Promise<AdminActionResult<{ id: string; name: string | null; email: string; credits: number }[]>> {
  return withAdmin(async ({ admin }) => {
    const { data, error } = await admin
      .from("users")
      .select("id, name, email, credits")
      .or(`email.ilike.%${query}%,name.ilike.%${query}%`)
      .limit(10)
    if (error) throw new Error(error.message)
    return (data ?? []) as { id: string; name: string | null; email: string; credits: number }[]
  })
}
