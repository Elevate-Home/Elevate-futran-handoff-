-- ============================================================
-- SCRIPT: 034_rewards_rollback.sql
-- TYPE:   rollback
-- PURPOSE: Completely undo scripts 030, 031, 032, 033.
--          Restores loyalty_ledger.type constraint to original.
--          Does NOT touch users, products, or loyalty_ledger rows.
-- WARNING: This will permanently delete all data in the new
--          rewards tables. Only run if you need to fully undo.
-- ============================================================

-- Drop new tables (order matters for FK dependencies)
DROP TABLE IF EXISTS redemptions;
DROP TABLE IF EXISTS user_achievements;
DROP TABLE IF EXISTS credit_store_items;
DROP TABLE IF EXISTS achievements;
DROP TABLE IF EXISTS loyalty_tiers;
DROP TABLE IF EXISTS program_rules;

-- Restore loyalty_ledger.type constraint to original
ALTER TABLE loyalty_ledger
  DROP CONSTRAINT IF EXISTS loyalty_ledger_type_check;

ALTER TABLE loyalty_ledger
  ADD CONSTRAINT loyalty_ledger_type_check
  CHECK (type IN ('earn', 'spend', 'bonus', 'referral'));
