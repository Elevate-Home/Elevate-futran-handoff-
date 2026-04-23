import "server-only"
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js"

/**
 * Server-side helper for fetching a single **live** content block by
 * (type, slug) for customer-facing use (banners, FAQ, AI snippets,
 * etc.). Runs the same lifecycle predicate that the Phase 4 public-read
 * RLS policy runs, but via the service role — so it also works for
 * target_tier = 'free' | 'paid' rows which the public RLS intentionally
 * hides in Phase 4.
 *
 * Why bypass RLS here?
 *   Phase 4 RLS is deliberately "fail-closed" — only `target_tier='all'`
 *   rows leave Postgres to anon/authenticated clients. That keeps paid
 *   promos from leaking, but it also means a signed-in paid user cannot
 *   read their own paid-tier banner via a browser query. The banner
 *   component instead calls a server action that uses THIS helper,
 *   which runs server-side with elevated trust and can see the row.
 *   The server action itself enforces who is allowed to call it.
 *
 * What this does NOT do (deferred to Phase 5):
 *   - Tier-based gating (target_tier respected only to the extent the
 *     caller's own logic checks it). Callers should pair this helper
 *     with a caller-side tier check.
 *   - Impression logging, caching, or edge distribution.
 */

export type LiveContentBlock = {
  id: string
  type: string
  slug: string
  title: string
  payload: Record<string, unknown>
  target_tier: "all" | "free" | "paid"
  publish_at: string | null
  unpublish_at: string | null
}

function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createSupabaseAdminClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

/**
 * Returns the single live content block matching (type, slug) or
 * null if no matching live row exists. Never throws — all error
 * paths return null so callers can render their hardcoded fallback
 * without special-casing.
 */
export async function getLiveContentBlock(
  type: string,
  slug: string,
): Promise<LiveContentBlock | null> {
  const admin = createAdminClient()
  if (!admin) return null

  try {
    const nowIso = new Date().toISOString()
    const { data, error } = await admin
      .from("content_blocks")
      .select(
        "id, type, slug, title, payload, target_tier, status, publish_at, unpublish_at, deleted_at",
      )
      .eq("type", type)
      .eq("slug", slug)
      .maybeSingle()

    if (error || !data) return null

    // Reproduce the Phase 4 live-window predicate in code so this
    // helper stays consistent with the RLS policy shape. Admins can
    // still see drafts via the admin drawer; this helper is strictly
    // for customer-facing reads.
    if (data.deleted_at) return null
    if (data.status !== "live") return null
    if (data.publish_at && data.publish_at > nowIso) return null
    if (data.unpublish_at && data.unpublish_at <= nowIso) return null

    return {
      id: data.id as string,
      type: data.type as string,
      slug: data.slug as string,
      title: (data.title as string) ?? "",
      payload: (data.payload as Record<string, unknown>) ?? {},
      target_tier: (data.target_tier as LiveContentBlock["target_tier"]) ?? "all",
      publish_at: (data.publish_at as string | null) ?? null,
      unpublish_at: (data.unpublish_at as string | null) ?? null,
    }
  } catch {
    return null
  }
}
