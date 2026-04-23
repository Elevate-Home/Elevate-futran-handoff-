import "server-only"

import Stripe from "stripe"

/**
 * Single shared Stripe client for server-side code. We do not pin an
 * apiVersion here -- letting Stripe default to whatever is current for
 * the secret key avoids silent breakage when the SDK version bumps.
 */
export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY as string)

/**
 * Price of a VIP preorder in cents. Hardcoded server-side because the
 * client must never be able to influence the charge amount. If you
 * ever tier this, move it into a lookup keyed by SKU.
 */
export const VIP_PREORDER_AMOUNT_CENTS = 4900
