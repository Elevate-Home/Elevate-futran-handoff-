-- ============================================================
-- SCRIPT: 032_rewards_indexes.sql
-- TYPE:   indexes
-- PURPOSE: Performance indexes for the new rewards tables.
--          Run AFTER 030 and 031 have succeeded.
-- RUN:    Paste into Supabase SQL Editor.
-- ============================================================

-- program_rules
CREATE INDEX IF NOT EXISTS idx_program_rules_is_active
  ON program_rules (is_active);

CREATE INDEX IF NOT EXISTS idx_program_rules_trigger_type
  ON program_rules (trigger_type);

-- achievements
CREATE INDEX IF NOT EXISTS idx_achievements_is_active
  ON achievements (is_active, sort_order);

-- user_achievements
CREATE INDEX IF NOT EXISTS idx_user_achievements_user_id
  ON user_achievements (user_id);

CREATE INDEX IF NOT EXISTS idx_user_achievements_achievement_id
  ON user_achievements (achievement_id);

-- loyalty_tiers
CREATE INDEX IF NOT EXISTS idx_loyalty_tiers_sort_order
  ON loyalty_tiers (sort_order);

-- credit_store_items
CREATE INDEX IF NOT EXISTS idx_credit_store_items_is_active
  ON credit_store_items (is_active, sort_order);

CREATE INDEX IF NOT EXISTS idx_credit_store_items_category
  ON credit_store_items (category);

-- redemptions
CREATE INDEX IF NOT EXISTS idx_redemptions_user_id
  ON redemptions (user_id);

CREATE INDEX IF NOT EXISTS idx_redemptions_status
  ON redemptions (status);

CREATE INDEX IF NOT EXISTS idx_redemptions_created_at
  ON redemptions (created_at DESC);

-- loyalty_ledger (supplement existing — only if not already present)
CREATE INDEX IF NOT EXISTS idx_loyalty_ledger_user_id
  ON loyalty_ledger (user_id);

CREATE INDEX IF NOT EXISTS idx_loyalty_ledger_type
  ON loyalty_ledger (type);
