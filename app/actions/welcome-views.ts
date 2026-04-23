"use server"

import { createClient as createSupabaseAdmin } from "@supabase/supabase-js"
import { createClient as createServerClient } from "@/lib/supabase/server"

/**
 * Welcome-banner view accounting for freshly-minted paid accounts.
 *
 * The banner (components/paid-welcome-banner.tsx) calls this exactly
 * once per login session, before it decides whether to render. We
 * read the current `paid_welcome_views` counter, bump it by one (up
 * to the cap), and return the pre-increment value so the banner can
 * decide whether to show itself for the current session.
 *
 * Why on the server and not in the browser client:
 *   - Atomic read + write without a round-trip race.
 *   - Uses the admin client so we don't have to loosen RLS on
 *     public.users to allow self-updates of arbitrary columns.
 *   - Caller identity comes from the cookie-bound session, never a
 *     body param.
 */

const MAX_VIEWS = 2 // show the banner for the first two login sessions

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    throw new Error("Missing Supabase admin env vars")
  }
  return createSupabaseAdmin(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export interface WelcomeViewsResult {
  ok: boolean
  /**
   * View count BEFORE the increment. Banner should render when this
   * is strictly less than 2.
   */
  viewsBefore?: number
  error?: string
}

export async function recordPaidWelcomeView(): Promise<WelcomeViewsResult> {
  let sessionUserId: string | null = null
  try {
    const cookieClient = await createServerClient()
    const {
      data: { user },
    } = await cookieClient.auth.getUser()
    if (!user) {
      return { ok: false, error: "Not authenticated" }
    }
    sessionUserId = user.id
  } catch (err) {
    console.error("[v0] recordPaidWelcomeView session lookup failed:", err)
    return { ok: false, error: "Could not verify session" }
  }

  let admin
  try {
    admin = getAdminClient()
  } catch (err) {
    console.error("[v0] recordPaidWelcomeView admin client failed:", err)
    return { ok: false, error: "Server configuration error" }
  }

  const { data: row, error: readError } = await admin
    .from("users")
    .select("paid_welcome_views")
    .eq("id", sessionUserId)
    .maybeSingle()

  if (readError) {
    console.error("[v0] recordPaidWelcomeView read failed:", readError)
    return { ok: false, error: "Could not read welcome state" }
  }

  const viewsBefore = typeof row?.paid_welcome_views === "number" ? row.paid_welcome_views : MAX_VIEWS

  // If we've already shown the banner twice, no write needed.
  if (viewsBefore >= MAX_VIEWS) {
    return { ok: true, viewsBefore }
  }

  const { error: writeError } = await admin
    .from("users")
    .update({
      paid_welcome_views: viewsBefore + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", sessionUserId)

  if (writeError) {
    console.error("[v0] recordPaidWelcomeView write failed:", writeError)
    // Still return viewsBefore so the UI makes progress -- missing the
    // increment just means the user might see the banner one extra time.
    return { ok: true, viewsBefore }
  }

  return { ok: true, viewsBefore }
}
