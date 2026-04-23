-- ============================================================
-- 017: Add 'fulfilled' to the preorder status enum
--
-- Context:
--   Phase 2 of the admin console introduces a kanban board and a
--   stats strip that need to distinguish "payment received" from
--   "hardware installed + job complete". The existing CHECK
--   constraint (set in 015) stops at 'paid', so we extend it here.
--
--   Status semantics after this migration:
--     pending          - legacy pre-Stripe rows (frozen)
--     pending_payment  - Stripe Checkout created, awaiting payment
--     payment_failed   - async payment intent failed
--     paid             - $49 reservation fee paid (Stripe confirmed)
--     invoiced         - Housecall Pro invoice for the full install
--                        has been sent (payment landing triggers this)
--     fulfilled        - install completed; the preorder is retired
--                        from active operations
--     refunded         - charge.refunded; money returned
--     cancelled        - admin or customer cancellation prior to install
--
-- Safe to run top-to-bottom on a DB that already has 013..016.
-- ============================================================

-- Drop the current CHECK by its explicit name from 015, then re-add
-- with the widened set. Use DROP ... IF EXISTS so re-runs don't fail
-- if a future migration ever renames it.
ALTER TABLE public.preorders
  DROP CONSTRAINT IF EXISTS preorders_status_check;

ALTER TABLE public.preorders
  ADD CONSTRAINT preorders_status_check
  CHECK (status IN (
    'pending',
    'pending_payment',
    'payment_failed',
    'invoiced',
    'paid',
    'fulfilled',
    'refunded',
    'cancelled'
  ));
