"use server"

import { createClient } from "@/lib/supabase/server"

/**
 * Result of claiming the VIP launch-update opt-in.
 *
 *   firstClaim = true  -> we just set vip_updates_opt_in_at for the first
 *                          time. The client should fire off the
 *                          Web3Forms notification so the business inbox
 *                          hears about this new signup.
 *
 *   firstClaim = false -> the user had already opted in previously (on
 *                          this device or another). Web3Forms should
 *                          NOT be called again. The UI should jump
 *                          straight to the "You're on the list" state
 *                          without re-sending a notification.
 */
export type VipOptInResult =
  | { ok: true; firstClaim: boolean; alreadyOptedInAt: string | null }
  | { ok: false; error: string }

/**
 * Atomically claim the launch-update opt-in for the authenticated user.
 *
 * We use `UPDATE ... SET col = NOW() WHERE col IS NULL` so two rapid
 * taps (or two devices racing) both land on the same row and only the
 * first one actually mutates -- the second gets zero rows back. That's
 * how we know whether to also notify the business inbox.
 */
export async function claimVipUpdateOptIn(): Promise<VipOptInResult> {
  const supabase = await createClient()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { ok: false, error: "You must be signed in to opt in to launch updates." }
  }

  // Conditional update: only writes the timestamp if it's still null.
  // Returning the column lets us distinguish "we just claimed it" from
  // "someone already claimed it" without a second roundtrip.
  const { data: claimed, error: claimError } = await supabase
    .from("users")
    .update({ vip_updates_opt_in_at: new Date().toISOString() })
    .eq("id", user.id)
    .is("vip_updates_opt_in_at", null)
    .select("vip_updates_opt_in_at")
    .maybeSingle()

  if (claimError) {
    console.error("[v0] claimVipUpdateOptIn update error:", claimError)
    return { ok: false, error: claimError.message }
  }

  // Happy path: the conditional update matched a row -- this was the
  // user's very first opt-in.
  if (claimed?.vip_updates_opt_in_at) {
    return {
      ok: true,
      firstClaim: true,
      alreadyOptedInAt: claimed.vip_updates_opt_in_at,
    }
  }

  // No row updated means the user had already opted in earlier. Read
  // the existing timestamp so the client can show a precise message.
  const { data: existing, error: readError } = await supabase
    .from("users")
    .select("vip_updates_opt_in_at")
    .eq("id", user.id)
    .maybeSingle()

  if (readError) {
    console.error("[v0] claimVipUpdateOptIn read error:", readError)
    return { ok: false, error: readError.message }
  }

  return {
    ok: true,
    firstClaim: false,
    alreadyOptedInAt: existing?.vip_updates_opt_in_at ?? null,
  }
}

/**
 * Lightweight read: returns whether the authenticated user has already
 * opted in. Called on dialog open so paid users who've previously
 * subscribed see the "You're on the list" state immediately instead of
 * being tempted to tap the button again.
 */
export async function getVipUpdateOptInStatus(): Promise<
  | { ok: true; optedInAt: string | null }
  | { ok: false; error: string }
> {
  const supabase = await createClient()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    // Not signed in isn't an error for this read -- the dialog will
    // just treat it as "not opted in" and show the form. But we still
    // shape it as ok: true so callers don't need to branch twice.
    return { ok: true, optedInAt: null }
  }

  const { data, error } = await supabase
    .from("users")
    .select("vip_updates_opt_in_at")
    .eq("id", user.id)
    .maybeSingle()

  if (error) {
    console.error("[v0] getVipUpdateOptInStatus read error:", error)
    return { ok: false, error: error.message }
  }

  return { ok: true, optedInAt: data?.vip_updates_opt_in_at ?? null }
}
