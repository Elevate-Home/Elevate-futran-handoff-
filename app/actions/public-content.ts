"use server"

import { createClient as createServerClient } from "@/lib/supabase/server"
import { getLiveContentBlock, type LiveContentBlock } from "@/lib/content/live-content"
import { getLiveContentBlockForUser } from "@/lib/content/live-content-for-user"
import { isPaidTier, normalizeTier } from "@/lib/tier-label"

/**
 * Public-facing server action that returns a single live content block
 * suitable for rendering in a client component. Wraps
 * `getLiveContentBlock` and layers on a minimal authorization check so
 * target_tier = 'paid' rows only come back to signed-in paid users.
 *
 * Phase 4 responsibility split:
 *   * RLS policy on content_blocks           → public 'all' tier only.
 *   * This server action                     → admits 'all' to anyone,
 *                                              'free' to signed-in users,
 *                                              'paid' to signed-in 'paid'
 *                                              or 'admin' tier.
 *   * Phase 5 will formalize this into a
 *     reusable delivery layer with caching
 *     and impression logging.
 */
export async function getPublicContentBlock(
  type: string,
  slug: string,
): Promise<LiveContentBlock | null> {
  const block = await getLiveContentBlock(type, slug)
  if (!block) return null

  if (block.target_tier === "all") return block

  // 'free' and 'paid' rows require a signed-in user.
  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  // 'free' visible to every signed-in user.
  if (block.target_tier === "free") return block

  // 'paid' needs a tier check against public.users. Use the caller's
  // own RLS-bound client (not the service role) — if the user row
  // can't be read, we fail closed and return null.
  if (block.target_tier === "paid") {
    const { data: row } = await supabase
      .from("users")
      .select("tier")
      .eq("id", user.id)
      .maybeSingle()
    // `normalizeTier` folds 'vip' into 'paid'; `isPaidTier` additionally
    // admits admin/employee so staff impersonation flows (QA, support)
    // still resolve paid-tier content.
    const tier = normalizeTier(row?.tier as string | null | undefined)
    if (isPaidTier(tier)) return block
    return null
  }

  return null
}

/**
 * Phase 5: tier-aware resolver dedicated to the paid welcome banner.
 *
 * The existing `getPublicContentBlock` does a strict target_tier check
 * against the user's own tier. This wrapper uses the new
 * `getLiveContentBlockForUser` helper so the same placement stays
 * consistent with the server-action-per-placement pattern documented
 * in v0_plans/clear-solution.md.
 *
 * Behavior:
 *   - Anonymous caller             → null (banner is paid-only surface)
 *   - Signed-in user, free tier    → null (block is target_tier='paid')
 *   - Signed-in user, paid tier    → block, if live
 *   - Any error / missing row      → null (caller renders hardcoded
 *                                   fallback)
 */
export async function getPaidWelcomeBannerForUser(): Promise<LiveContentBlock | null> {
  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  return getLiveContentBlockForUser("banner", "paid_welcome_greeting", {
    userId: user.id,
  })
}
