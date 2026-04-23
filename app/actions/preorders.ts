"use server"

import { createClient as createSupabaseAdmin } from "@supabase/supabase-js"
import { createClient as createServerClient } from "@/lib/supabase/server"
import { stripe, VIP_PREORDER_AMOUNT_CENTS } from "@/lib/stripe"

/**
 * $49 VIP preorder pipeline -- Stripe Embedded Checkout edition.
 *
 *   1. Client submits the preorder form.
 *   2. We INSERT a preorders row with status='pending_payment' and NO
 *      auth user (that happens after payment, not before; it keeps
 *      abandoned checkouts from leaving orphan accounts in auth.users).
 *      Upgrade path is the exception: the user is already signed in so
 *      we link user_id on the insert.
 *   3. We create a Stripe Checkout Session with ui_mode='embedded',
 *      client_reference_id=<preorder_id>, and metadata.flow='new' or
 *      'upgrade'. The returned client_secret is handed to the browser.
 *   4. Stripe renders the card form inside our dialog / page.
 *   5. Stripe calls our /api/stripe/webhook on checkout.session.completed
 *      with the signed session payload. That's where paid=true, tier
 *      flips, and Zapier gets its second-tier DB webhook kick.
 *
 * Nothing here writes to auth.users. Account creation for brand-new
 * preorders lives in activatePaidAccount (app/actions/activate-account.ts).
 */

// 50 US states + DC. Defense-in-depth check -- the dropdown already
// constrains the value, this catches direct server-action calls.
const US_STATES = new Set([
  "AL","AK","AZ","AR","CA","CO","CT","DE","DC","FL",
  "GA","HI","ID","IL","IN","IA","KS","KY","LA","ME",
  "MD","MA","MI","MN","MS","MO","MT","NE","NV","NH",
  "NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI",
  "SC","SD","TN","TX","UT","VT","VA","WA","WV","WI",
  "WY",
])

export interface CreatePreorderInput {
  firstName: string
  lastName: string
  email: string
  phone: string
  address: string
  city: string
  state: string
  zip: string
  /**
   * 'preorder_funnel' = cold visitor, no auth session. They will be
   *   sent to /welcome/set-password after Stripe confirms payment.
   * 'in_app_upgrade'  = free-tier user signed in, upgrading. We link
   *   their existing user_id on the insert and the webhook flips
   *   users.tier to 'paid' without creating a new auth user.
   */
  source?: "preorder_funnel" | "in_app_upgrade"
}

export interface CreatePreorderResult {
  ok: boolean
  preorderId?: string
  /** Stripe Embedded Checkout client_secret. Hand to the browser. */
  clientSecret?: string
  /** Populated on failure with a user-safe message. */
  error?: string
}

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

/**
 * Normalize + validate the preorder form, insert a pending_payment
 * row, and hand back a Stripe Checkout Session client_secret. The
 * browser then mounts <EmbeddedCheckout> against that client_secret.
 */
export async function createPreorder(
  input: CreatePreorderInput,
): Promise<CreatePreorderResult> {
  // -- Normalize ---------------------------------------------------
  const firstName = input.firstName?.trim() || ""
  const lastName = input.lastName?.trim() || ""
  const email = input.email?.trim().toLowerCase() || ""
  const phone = input.phone?.trim() || ""
  const address = input.address?.trim() || ""
  const city = input.city?.trim() || ""
  const state = input.state?.trim().toUpperCase() || ""
  const zip = input.zip?.trim() || ""

  // -- Name validation --------------------------------------------
  if (!firstName) return { ok: false, error: "First name is required." }
  if (!lastName) return { ok: false, error: "Last name is required." }
  if (firstName.length < 2 || lastName.length < 2) {
    return { ok: false, error: "Please enter your full first and last name." }
  }

  // -- Contact validation -----------------------------------------
  if (!email) return { ok: false, error: "Email is required." }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." }
  }
  const phoneDigits = phone.replace(/\D/g, "")
  if (phoneDigits.length < 10) {
    return { ok: false, error: "Please enter a 10-digit phone number." }
  }

  // -- Mailing address validation ---------------------------------
  if (!address) return { ok: false, error: "Street address is required." }
  if (!/\d/.test(address) || !/[a-zA-Z]/.test(address)) {
    return {
      ok: false,
      error: "Please enter a valid street address with a number and street name.",
    }
  }
  if (!city) return { ok: false, error: "City is required." }
  if (city.length < 2 || !/[a-zA-Z]/.test(city)) {
    return { ok: false, error: "Please enter a valid city." }
  }
  if (!state) return { ok: false, error: "State is required." }
  if (!US_STATES.has(state)) {
    return { ok: false, error: "Please select a valid US state." }
  }
  if (!zip) return { ok: false, error: "ZIP code is required." }
  if (!/^\d{5}(-\d{4})?$/.test(zip)) {
    return { ok: false, error: "Please enter a valid 5-digit ZIP code." }
  }

  // -- Admin client + resolve signed-in user (upgrade path only) --
  let admin
  try {
    admin = getAdminClient()
  } catch (err) {
    console.error("[v0] createPreorder admin client failed:", err)
    return {
      ok: false,
      error: "Server configuration error. Please contact support@elevateks.com.",
    }
  }

  const source = input.source ?? "preorder_funnel"
  const flow: "new" | "upgrade" = source === "in_app_upgrade" ? "upgrade" : "new"

  // For the upgrade path we MUST have a signed-in session so we never
  // attach the Stripe purchase to the wrong user. Read it via the
  // cookie-bound client, not a body param.
  let userId: string | null = null
  if (flow === "upgrade") {
    try {
      const cookieClient = await createServerClient()
      const {
        data: { user },
      } = await cookieClient.auth.getUser()
      if (!user) {
        return {
          ok: false,
          error: "Your session expired. Please sign in again and retry.",
        }
      }
      userId = user.id
    } catch (err) {
      console.error("[v0] createPreorder upgrade session lookup failed:", err)
      return { ok: false, error: "Could not verify your session. Please sign in and retry." }
    }
  }

  // -- Insert preorder row (pending_payment) ----------------------
  // full_name is auto-synced by the trigger in migration 014, but we
  // still pass it explicitly so any raw webhook payload is populated
  // before the trigger fires.
  const fullName = `${firstName} ${lastName}`.trim()
  const { data: preorder, error: insertError } = await admin
    .from("preorders")
    .insert({
      user_id: userId,
      email,
      first_name: firstName,
      last_name: lastName,
      full_name: fullName,
      phone,
      address,
      city,
      state,
      zip,
      source,
      status: "pending_payment",
      amount_cents: VIP_PREORDER_AMOUNT_CENTS,
    })
    .select("id")
    .single()

  if (insertError || !preorder) {
    console.error("[v0] createPreorder insert failed:", insertError)
    return {
      ok: false,
      error:
        "We couldn't save your reservation. Please try again or email support@elevateks.com.",
    }
  }

  // -- Create Stripe Checkout Session -----------------------------
  // ui_mode='embedded_page' (renamed from 'embedded' in Stripe's
  // 2026-03-25.dahlia API release) + redirect_on_completion='never'
  // lets us keep the user on our page and transition to
  // /welcome/set-password (or close the upgrade dialog) from the
  // client's onComplete callback.
  try {
    const session = await stripe.checkout.sessions.create({
      ui_mode: "embedded_page",
      redirect_on_completion: "never",
      mode: "payment",
      customer_email: email,
      client_reference_id: preorder.id,
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: "Elevate Home VIP Preorder",
              description:
                "One-time $49 reservation fee for VIP Beta access + priority hardware install.",
            },
            unit_amount: VIP_PREORDER_AMOUNT_CENTS,
          },
          quantity: 1,
        },
      ],
      // Full customer payload goes in metadata so Zapier's native
      // Stripe trigger ("New Checkout Session Completed") can map
      // directly into Housecall Pro without an intermediate Supabase
      // lookup step. Stripe allows 50 metadata keys, each up to 500
      // chars, so everything below fits comfortably.
      metadata: {
        preorder_id: preorder.id,
        flow,
        first_name: firstName,
        last_name: lastName,
        full_name: fullName,
        phone,
        address,
        city,
        state,
        zip,
        source,
        // user_id only set for upgrade flow; null/undefined would be
        // serialized as the string "null" by Stripe, so omit instead.
        ...(userId ? { user_id: userId } : {}),
      },
      payment_intent_data: {
        metadata: {
          preorder_id: preorder.id,
          flow,
          first_name: firstName,
          last_name: lastName,
          phone,
          address,
          city,
          state,
          zip,
          ...(userId ? { user_id: userId } : {}),
        },
      },
    })

    if (!session.client_secret) {
      throw new Error("Stripe returned no client_secret")
    }

    // Record the session id on the row so the webhook signature check
    // has a local id to join against even before payment lands.
    await admin
      .from("preorders")
      .update({ stripe_session_id: session.id })
      .eq("id", preorder.id)

    return {
      ok: true,
      preorderId: preorder.id,
      clientSecret: session.client_secret,
    }
  } catch (err) {
    console.error("[v0] createPreorder Stripe session failed:", err)
    // Roll the preorder row to payment_failed so the admin view can
    // see the dropoff. We leave the row instead of deleting so audit
    // history is preserved.
    await admin
      .from("preorders")
      .update({ status: "payment_failed" })
      .eq("id", preorder.id)
    return {
      ok: false,
      error:
        "We couldn't open the payment window. Please try again or email support@elevateks.com.",
    }
  }
}

/**
 * Lightweight status poll used by the set-password page + the upgrade
 * dialog. Reads a single preorder row by id via the admin client so
 * RLS never gets in the way of this obviously-safe read.
 */
export async function getPreorderStatus(
  preorderId: string,
): Promise<{
  ok: boolean
  status?: string
  email?: string
  firstName?: string
  hasUser?: boolean
  error?: string
}> {
  if (!preorderId || typeof preorderId !== "string") {
    return { ok: false, error: "Missing preorder id" }
  }
  try {
    const admin = getAdminClient()
    const { data, error } = await admin
      .from("preorders")
      .select("status, email, first_name, user_id")
      .eq("id", preorderId)
      .maybeSingle()
    if (error || !data) {
      return { ok: false, error: "Reservation not found" }
    }
    return {
      ok: true,
      status: data.status,
      email: data.email,
      firstName: data.first_name,
      hasUser: !!data.user_id,
    }
  } catch (err) {
    console.error("[v0] getPreorderStatus failed:", err)
    return { ok: false, error: "Could not read reservation status" }
  }
}
