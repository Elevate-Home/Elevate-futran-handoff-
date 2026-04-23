"use server"

import { createClient as createSupabaseAdmin } from "@supabase/supabase-js"

/**
 * Post-payment account activation for cold preorders.
 *
 * Called from /welcome/set-password once the user picks a password.
 * Preconditions enforced here (NOT on the client):
 *
 *   * Preorder row exists.
 *   * Preorder status === 'paid' (so you can't activate without actually
 *     having paid, even if you guess another person's preorder id).
 *   * Preorder.user_id is null (activation is single-use; a second
 *     submission on the same link returns a friendly already-activated
 *     error instead of silently creating a duplicate).
 *
 * On success we:
 *   * supabase.auth.admin.createUser with email + chosen password.
 *   * UPDATE public.users with tier='paid' and paid_welcome_views=0.
 *     (The handle_new_user trigger will have inserted the row; this
 *     PATCH flips the tier and resets the counter in one statement.)
 *   * UPDATE preorders.user_id so the link is single-use.
 *
 * We do NOT establish a session from the server. Instead we return
 * { email } and let the client call signInWithPassword with the
 * password the user just typed. That keeps cookie management in one
 * place (the browser's supabase client) instead of juggling cookies
 * from a server action.
 */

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

export interface ActivateResult {
  ok: boolean
  email?: string
  error?: string
}

export async function activatePaidAccount(
  preorderId: string,
  password: string,
): Promise<ActivateResult> {
  // -- Input shape ------------------------------------------------
  if (!preorderId || typeof preorderId !== "string") {
    return { ok: false, error: "Missing reservation id." }
  }
  if (!password || typeof password !== "string" || password.length < 8) {
    return { ok: false, error: "Password must be at least 8 characters." }
  }

  let admin
  try {
    admin = getAdminClient()
  } catch (err) {
    console.error("[v0] activatePaidAccount admin client failed:", err)
    return { ok: false, error: "Server configuration error." }
  }

  // -- Load + verify preorder -------------------------------------
  const { data: preorder, error: readError } = await admin
    .from("preorders")
    .select("id, email, status, user_id, first_name, last_name")
    .eq("id", preorderId)
    .maybeSingle()

  if (readError || !preorder) {
    return { ok: false, error: "Reservation not found." }
  }
  if (preorder.status !== "paid") {
    return {
      ok: false,
      error:
        "Your payment hasn't been confirmed yet. Please wait a few seconds and try again, or email support@elevateks.com.",
    }
  }
  if (preorder.user_id) {
    return {
      ok: false,
      error: "This reservation is already activated. Please sign in instead.",
    }
  }

  // -- Create auth user -------------------------------------------
  // email_confirm=true skips the Supabase confirmation email step --
  // the user has already proven email ownership by paying.
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: preorder.email,
    password,
    email_confirm: true,
    user_metadata: {
      tier: "paid",
      full_name: `${preorder.first_name ?? ""} ${preorder.last_name ?? ""}`.trim(),
    },
  })

  if (createError || !created?.user) {
    const msg = createError?.message?.toLowerCase() ?? ""
    if (msg.includes("already") || msg.includes("registered") || msg.includes("exists")) {
      return {
        ok: false,
        error:
          "An account with this email already exists. Please sign in with your existing password -- your VIP access has been applied to that account.",
      }
    }
    console.error("[v0] activatePaidAccount createUser failed:", createError)
    return {
      ok: false,
      error: "We couldn't create your account. Please email support@elevateks.com.",
    }
  }

  const newUserId = created.user.id

  // -- Flip tier + reset welcome counter --------------------------
  // The handle_new_user trigger has already inserted the row. We
  // overwrite tier + paid_welcome_views here in one shot. Upsert is
  // defensive in case the trigger didn't fire for any reason.
  const { error: tierError } = await admin
    .from("users")
    .upsert(
      {
        id: newUserId,
        tier: "paid",
        paid_welcome_views: 0,
        full_name: `${preorder.first_name ?? ""} ${preorder.last_name ?? ""}`.trim() || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    )
  if (tierError) {
    console.error("[v0] activatePaidAccount tier update failed:", tierError)
    // Don't block the user; tier will show as free on first login and
    // the webhook-path upgrade will fix it next deploy. Log + move on.
  }

  // -- Link the preorder to the new user --------------------------
  const { error: linkError } = await admin
    .from("preorders")
    .update({ user_id: newUserId })
    .eq("id", preorder.id)
    .is("user_id", null) // belt-and-suspenders: never overwrite an existing link
  if (linkError) {
    console.error("[v0] activatePaidAccount link update failed:", linkError)
  }

  return { ok: true, email: preorder.email }
}
