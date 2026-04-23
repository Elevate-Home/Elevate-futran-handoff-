/**
 * Shared row/stat shapes for the Preorder admin surface.
 *
 * These types live in a plain (non-"use server") module so multiple
 * files in the admin domain can import them without violating
 * Next.js's rule that every export of a "use server" module must be a
 * callable async server action. Exporting a type from a "use server"
 * file causes a Turbopack build failure.
 *
 * The types intentionally mirror the DB columns one-to-one so the
 * client components can render without mapping shenanigans, plus a
 * handful of joined display fields (assigned_to_name, actor_email,
 * etc.) that the server action pre-populates to avoid N+1 queries.
 */

export type PreorderRow = {
  id: string
  user_id: string | null
  email: string
  full_name: string
  first_name: string | null
  last_name: string | null
  phone: string | null
  address: string | null
  city: string | null
  state: string | null
  zip: string | null
  amount_cents: number
  status: string
  source: string
  hcp_customer_id: string | null
  hcp_invoice_id: string | null
  stripe_session_id: string | null
  stripe_payment_intent_id: string | null
  assigned_to: string | null
  assigned_to_name: string | null
  assigned_to_email: string | null
  internal_notes: string | null
  install_target_start: string | null
  install_target_end: string | null
  tags: string[]
  metadata: Record<string, unknown>
  created_at: string
  updated_at: string
  paid_at: string | null
}

export type PreorderStatusHistoryRow = {
  id: string
  preorder_id: string
  from_status: string | null
  to_status: string
  actor_user_id: string | null
  actor_name: string | null
  actor_email: string | null
  note: string | null
  created_at: string
}

export type PreorderAssignee = {
  id: string
  email: string | null
  full_name: string | null
  tier: string
}

export type PreorderStats = {
  total: number
  byStatus: Record<string, number>
  /** Sum of amount_cents WHERE status IN ('paid','invoiced','fulfilled'). */
  revenueCents: number
  /** Strictly status='paid' OR 'fulfilled'. */
  collectedCents: number
  refundedCents: number
  last7Days: number
  last30Days: number
  /** pending_payment + payment_failed + stalled invoiced. */
  awaitingActionCount: number
}
