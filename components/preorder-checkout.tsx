"use client"

import { useMemo } from "react"
import {
  EmbeddedCheckout,
  EmbeddedCheckoutProvider,
} from "@stripe/react-stripe-js"
import { loadStripe, type Stripe } from "@stripe/stripe-js"

/**
 * Thin wrapper around Stripe's <EmbeddedCheckout>. Both the cold
 * preorder funnel (auth-landing.tsx) and the in-app upgrade dialog
 * (vip-reservation-dialog.tsx) mount this with the clientSecret
 * returned by createPreorder(). The parent is responsible for:
 *
 *   * Providing the clientSecret (must be non-null to mount).
 *   * Deciding what happens onComplete -- for the new-user path we
 *     redirect to /welcome/set-password, for the upgrade path we
 *     close the dialog + refresh the tier.
 *
 * stripePromise is memoized at module scope so remounting the wrapper
 * (e.g. when the user retries) doesn't re-download Stripe.js.
 */
let stripePromise: Promise<Stripe | null> | null = null
function getStripe() {
  if (!stripePromise) {
    stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY as string)
  }
  return stripePromise
}

interface PreorderCheckoutProps {
  clientSecret: string
  /**
   * Called by Stripe once the user has completed the Embedded Checkout
   * (success or async). Used to transition out of the payment view.
   */
  onComplete?: () => void
}

export function PreorderCheckout({ clientSecret, onComplete }: PreorderCheckoutProps) {
  // EmbeddedCheckoutProvider treats `options` referentially, so memoize.
  const options = useMemo(
    () => ({
      clientSecret,
      onComplete,
    }),
    [clientSecret, onComplete],
  )

  return (
    <div id="preorder-checkout" className="w-full">
      <EmbeddedCheckoutProvider stripe={getStripe()} options={options}>
        <EmbeddedCheckout />
      </EmbeddedCheckoutProvider>
    </div>
  )
}
