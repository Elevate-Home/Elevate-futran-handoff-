-- ============================================================
-- SCRIPT: 031_alter_loyalty_ledger_constraint.sql
-- TYPE:   schema alteration
-- PURPOSE: Expand loyalty_ledger.type to support admin manual
--          actions and redemption lifecycle events.
--          The existing CHECK constraint only allows:
--            earn | spend | bonus | referral
--          We are adding:
--            adjustment        (admin manual grant or deduct)
--            redemption_hold   (credits reserved when redemption requested)
--            redemption_release (credits returned on rejection/refund)
-- RUN:    Paste into Supabase SQL Editor AFTER 030 has succeeded.
-- ============================================================

ALTER TABLE loyalty_ledger
  DROP CONSTRAINT IF EXISTS loyalty_ledger_type_check;

ALTER TABLE loyalty_ledger
  ADD CONSTRAINT loyalty_ledger_type_check
  CHECK (type IN (
    'earn',
    'spend',
    'bonus',
    'referral',
    'adjustment',
    'redemption_hold',
    'redemption_release'
  ));
