import "server-only"
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js"
import { getLiveContentBlock, type LiveContentBlock } from "@/lib/content/live-content"
import { isPaidTier, normalizeTier } from "@/lib/tier-label"

/**
 * Phase 5: tier-aware content delivery.
 *
 * Phase 4 shipped `getLiveContentBlock(type, slug)` which bypasses RLS
 * and returns any live block regardless of target_tier. That's fine
 * for server-side callers that know what they're doing (e.g. the chat
 * route, where target_tier='all' is always the intended match). For
 * anything tier-gated (e.g. the paid welcome banner), callers must
 * pair the block's `target_tier` with the viewing user's tier.
 *
 * This module centralizes that pairing so consumers don't reimplement
 * the comparison. It resolves the user's tier from public.users and
 * returns the block ONLY if its target_tier is 'all' or matches the
 * user's tier. Free/paid gating is enforced here, in the server-action
 * layer — not in RLS — exactly as the approved Phase 4 plan predicted.
 *
 * Failure semantics: every path returns null rather than throwing, so
 * client fallbacks (hardcoded copy) render cleanly on any error.
 */

// `content_blocks.target_tier` is modeled as 'all' | 'free' | 'paid'. The
// `users.tier` column can hold 'free' | 'paid' | 'vip' | 'admin' | 'employee',
// so resolving a viewing user's effective content tier means collapsing
// every paid/staff value into the 'paid' bucket and defaulting everything
// else to 'free'. Staff see paid-tier content — they're inside the house.
type ContentTier = "free" | "paid"

function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createSupabaseAdminClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

/**
 * Resolve a user's tier from public.users. Returns 'free' if the user
 * is missing or has no tier set — safer to undersell than oversell.
 */
async function resolveUserTier(userId: string | null | undefined): Promise<ContentTier> {
  if (!userId) return "free"
  const admin = createAdminClient()
  if (!admin) return "free"
  try {
    const { data, error } = await admin
      .from("users")
      .select("tier")
      .eq("id", userId)
      .maybeSingle()
    if (error || !data) return "free"
    // Normalize 'vip' → 'paid' and any unknown value → 'free', then collapse
    // staff tiers (admin/employee) into 'paid' for content visibility.
    return isPaidTier(normalizeTier(data.tier as string | null | undefined)) ? "paid" : "free"
  } catch {
    return "free"
  }
}

/**
 * Return the live content block for (type, slug) if and only if its
 * target_tier is 'all' OR matches the viewing user's tier. Returns
 * null otherwise, including for any failure path.
 *
 * @param type  Content block type (e.g. 'banner', 'ai_snippet').
 * @param slug  Content block slug (e.g. 'paid_welcome_greeting').
 * @param opts  userId — the viewing user's id. Omit / pass null for
 *              anonymous viewers; those see 'all'-tier rows only.
 */
export async function getLiveContentBlockForUser(
  type: string,
  slug: string,
  opts: { userId?: string | null } = {},
): Promise<LiveContentBlock | null> {
  const block = await getLiveContentBlock(type, slug)
  if (!block) return null

  // 'all' rows always pass — no user lookup required.
  if (block.target_tier === "all") return block

  const tier = await resolveUserTier(opts.userId)
  if (block.target_tier === tier) return block

  return null
}

/**
 * List variant: returns all live blocks of `type` that are readable by
 * the viewing user. Ordered by display_order ASC then created_at DESC.
 */
export async function listLiveContentBlocksForUser(
  type: string,
  opts: { userId?: string | null } = {},
): Promise<LiveContentBlock[]> {
  const admin = createAdminClient()
  if (!admin) return []

  const nowIso = new Date().toISOString()
  const tier = await resolveUserTier(opts.userId)

  try {
    const { data, error } = await admin
      .from("content_blocks")
      .select(
        "id, type, slug, title, payload, target_tier, status, publish_at, unpublish_at, deleted_at, display_order, created_at",
      )
      .eq("type", type)
      .eq("status", "live")
      .is("deleted_at", null)
      .in("target_tier", ["all", tier])
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: false })

    if (error || !data) return []

    return (data as Array<Record<string, unknown>>)
      .filter((row) => {
        const pa = row.publish_at as string | null
        const ua = row.unpublish_at as string | null
        if (pa && pa > nowIso) return false
        if (ua && ua <= nowIso) return false
        return true
      })
      .map((row) => ({
        id: row.id as string,
        type: row.type as string,
        slug: row.slug as string,
        title: (row.title as string) ?? "",
        payload: (row.payload as Record<string, unknown>) ?? {},
        target_tier: (row.target_tier as LiveContentBlock["target_tier"]) ?? "all",
        publish_at: (row.publish_at as string | null) ?? null,
        unpublish_at: (row.unpublish_at as string | null) ?? null,
      }))
  } catch {
    return []
  }
}
