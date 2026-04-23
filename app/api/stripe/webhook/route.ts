import { NextRequest, NextResponse } from "next/server"
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js"
import Stripe from "stripe"

import { stripe } from "@/lib/stripe"
import { matchPreorderToHcp, PreorderMatchError } from "@/lib/hcp/preorder-match"

/**
 * /api/stripe/webhook
 *
 * Stripe is the source of truth for payment. This endpoint is the ONLY
 * place that flips preorders.status to 'paid'. Two events matter:
 *
 *   * checkout.session.completed
 *       - Payment succeeded. Flip the preorder row to 'paid', stamp
 *         stripe_session_id / stripe_payment_intent_id / paid_at.
 *       - If metadata.flow === 'upgrade', also flip users.tier='paid'
 *         and reset paid_welcome_views=0 for the linked user_id.
 *       - For flow === 'new' we stop here -- account creation happens
 *         in activatePaidAccount once the user visits /welcome/set-password.
 *
 *   * checkout.session.async_payment_failed
 *       - Flip the row to 'payment_failed' so admin / funnel analytics
 *         can see the dropoff.
 *
 *   * charge.refunded
 *       - Downgrade the linked user to free + mark the preorder
 *         'refunded' so CRM + entitlements stay consistent.
 *
 * The downstream Supabase Database Webhook (filtered on status='paid')
 * then forwards the row to Zapier, which creates the HCP customer +
 * VIP preorder job. Zapier no longer touches money.
 *
 * IMPORTANT: this route must receive the RAW request body for signature
 * verification. In App Router route handlers, request.text() returns
 * the raw body.
 */

export const runtime = "nodejs"
// Disable any edge / static caching. Webhooks are always dynamic.
export const dynamic = "force-dynamic"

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

export async function POST(request: NextRequest) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
  if (!webhookSecret) {
    console.error("[v0] Stripe webhook missing STRIPE_WEBHOOK_SECRET")
    return NextResponse.json(
      { error: "Server configuration error" },
      { status: 500 },
    )
  }

  const signature = request.headers.get("stripe-signature")
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature" }, { status: 400 })
  }

  // Raw body string is required by Stripe.webhooks.constructEvent.
  const rawBody = await request.text()

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret)
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown"
    console.error("[v0] Stripe webhook signature check failed:", message)
    return NextResponse.json({ error: `Invalid signature: ${message}` }, { status: 400 })
  }

  let admin
  try {
    admin = getAdminClient()
  } catch (err) {
    console.error("[v0] Stripe webhook admin client failed:", err)
    return NextResponse.json(
      { error: "Server configuration error" },
      { status: 500 },
    )
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session
        const preorderId =
          session.metadata?.preorder_id || session.client_reference_id || null
        const flow = (session.metadata?.flow ?? "new") as "new" | "upgrade"
        const metadataUserId = session.metadata?.user_id || null

        if (!preorderId) {
          console.error("[v0] checkout.session.completed without preorder_id")
          // 200 so Stripe doesn't retry indefinitely on a malformed event.
          return NextResponse.json({ received: true })
        }

        // Only flip to 'paid' if the row is still in a pre-paid state.
        // Idempotency: replayed webhook on an already-paid row is a no-op.
        const { data: updatedRow, error: updateError } = await admin
          .from("preorders")
          .update({
            status: "paid",
            stripe_session_id: session.id,
            stripe_payment_intent_id:
              typeof session.payment_intent === "string"
                ? session.payment_intent
                : session.payment_intent?.id ?? null,
            paid_at: new Date().toISOString(),
          })
          .eq("id", preorderId)
          .in("status", ["pending", "pending_payment", "payment_failed"])
          .select("id, user_id")
          .maybeSingle()

        if (updateError) {
          console.error("[v0] preorder flip-to-paid failed:", updateError)
          return NextResponse.json(
            { error: "Database update failed" },
            { status: 500 },
          )
        }

        // For upgrades, flip tier + reset welcome counter in one shot.
        // We prefer the user_id stored on the preorder row; fall back
        // to the metadata copy in case of very old rows.
        if (flow === "upgrade") {
          const userId = updatedRow?.user_id || metadataUserId
          if (userId) {
            const { error: tierError } = await admin
              .from("users")
              .update({
                tier: "paid",
                paid_welcome_views: 0,
                updated_at: new Date().toISOString(),
              })
              .eq("id", userId)
            if (tierError) {
              console.error("[v0] upgrade tier flip failed:", tierError)
            }
          } else {
            console.error("[v0] upgrade webhook missing user_id for preorder", preorderId)
          }
        }

        // Auto-push the paid preorder into Housecall Pro so /tech/my-jobs
        // has a job to assign. Gated on `updatedRow != null` so a
        // replayed webhook (filter didn't match → no flip → no match)
        // doesn't double-create in HCP.
        //
        // Failures here are intentionally swallowed with a loud log:
        //   - HCP being down shouldn't 500 the Stripe webhook (Stripe
        //     would retry and we'd process the payment side again).
        //   - If the match fails, admin sees the unmatched banner in
        //     the preorder drawer and can click "Match to HCP" manually.
        //
        // matchPreorderToHcp is itself idempotent (short-circuits when
        // hcp_customer_id is already set), so a retry is safe even when
        // the first call partially succeeded.
        if (updatedRow?.id) {
          try {
            const matchResult = await matchPreorderToHcp(admin, preorderId, {
              kind: "create",
              createKickoffJob: true,
            })
            console.log(
              "[v0] Stripe webhook auto-matched preorder to HCP:",
              JSON.stringify({
                preorderId,
                hcpCustomerId: matchResult.hcpCustomerId,
                hcpJobId: matchResult.hcpJobId,
                created: matchResult.created,
                jobCreated: matchResult.jobCreated,
              }),
            )
          } catch (err) {
            if (err instanceof PreorderMatchError) {
              console.error(
                "[v0] Stripe webhook auto-match failed (will need manual match):",
                JSON.stringify({ preorderId, kind: err.detail.kind, message: err.detail.message }),
              )
            } else {
              console.error(
                "[v0] Stripe webhook auto-match threw unexpectedly:",
                err,
              )
            }
          }
        }

        return NextResponse.json({ received: true })
      }

      case "checkout.session.async_payment_failed": {
        const session = event.data.object as Stripe.Checkout.Session
        const preorderId =
          session.metadata?.preorder_id || session.client_reference_id || null
        if (!preorderId) return NextResponse.json({ received: true })

        const { error } = await admin
          .from("preorders")
          .update({ status: "payment_failed" })
          .eq("id", preorderId)
          .in("status", ["pending", "pending_payment"])
        if (error) console.error("[v0] preorder mark-failed error:", error)
        return NextResponse.json({ received: true })
      }

      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge
        const paymentIntentId =
          typeof charge.payment_intent === "string" ? charge.payment_intent : null
        if (!paymentIntentId) return NextResponse.json({ received: true })

        // Look up the preorder by payment_intent so we can find the
        // associated user and downgrade them atomically.
        const { data: preorder } = await admin
          .from("preorders")
          .select("id, user_id")
          .eq("stripe_payment_intent_id", paymentIntentId)
          .maybeSingle()
        if (!preorder) return NextResponse.json({ received: true })

        await admin
          .from("preorders")
          .update({ status: "refunded" })
          .eq("id", preorder.id)

        if (preorder.user_id) {
          await admin
            .from("users")
            .update({
              tier: "free",
              updated_at: new Date().toISOString(),
            })
            .eq("id", preorder.user_id)
        }
        return NextResponse.json({ received: true })
      }

      default:
        // Ignore other events but 200-OK so Stripe stops retrying.
        return NextResponse.json({ received: true })
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown"
    console.error("[v0] Stripe webhook handler crashed:", err)
    return NextResponse.json({ error: `Handler error: ${message}` }, { status: 500 })
  }
}
