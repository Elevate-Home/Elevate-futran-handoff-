-- ============================================================
-- SCRIPT: 035_rewards_rls_policies.sql
-- TYPE:   security / row level security
-- PURPOSE: Enable RLS on all 6 new rewards tables and create
--          the minimal policies needed:
--            - Admins (tier = 'admin') can do everything.
--            - Consumers can only read their own data.
--            - No consumer can write directly to any rewards table.
--              All writes go through server-side service_role actions.
-- RUN:    After scripts 030-033 have succeeded.
-- ============================================================

-- ─── program_rules ───────────────────────────────────────────────────────────
-- Admins: full access. Consumers: read active rules only (used for consumer UI reference).
ALTER TABLE program_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_all_program_rules" ON program_rules;
CREATE POLICY "admin_all_program_rules"
  ON program_rules
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users WHERE id = auth.uid() AND tier = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM users WHERE id = auth.uid() AND tier = 'admin'
    )
  );

DROP POLICY IF EXISTS "consumer_read_active_program_rules" ON program_rules;
CREATE POLICY "consumer_read_active_program_rules"
  ON program_rules
  FOR SELECT
  TO authenticated
  USING (is_active = true);


-- ─── achievements ─────────────────────────────────────────────────────────────
-- Admins: full access. Consumers: read active achievements (for trophy case display).
ALTER TABLE achievements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_all_achievements" ON achievements;
CREATE POLICY "admin_all_achievements"
  ON achievements
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users WHERE id = auth.uid() AND tier = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM users WHERE id = auth.uid() AND tier = 'admin'
    )
  );

DROP POLICY IF EXISTS "consumer_read_active_achievements" ON achievements;
CREATE POLICY "consumer_read_active_achievements"
  ON achievements
  FOR SELECT
  TO authenticated
  USING (is_active = true);


-- ─── user_achievements ────────────────────────────────────────────────────────
-- Admins: full access. Consumers: read only their own earned achievements.
-- No consumer INSERT — awards are created by admin actions only.
ALTER TABLE user_achievements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_all_user_achievements" ON user_achievements;
CREATE POLICY "admin_all_user_achievements"
  ON user_achievements
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users WHERE id = auth.uid() AND tier = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM users WHERE id = auth.uid() AND tier = 'admin'
    )
  );

DROP POLICY IF EXISTS "consumer_read_own_user_achievements" ON user_achievements;
CREATE POLICY "consumer_read_own_user_achievements"
  ON user_achievements
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());


-- ─── loyalty_tiers ────────────────────────────────────────────────────────────
-- Admins: full access. Consumers: read all tiers (needed for rank display).
ALTER TABLE loyalty_tiers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_all_loyalty_tiers" ON loyalty_tiers;
CREATE POLICY "admin_all_loyalty_tiers"
  ON loyalty_tiers
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users WHERE id = auth.uid() AND tier = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM users WHERE id = auth.uid() AND tier = 'admin'
    )
  );

DROP POLICY IF EXISTS "consumer_read_loyalty_tiers" ON loyalty_tiers;
CREATE POLICY "consumer_read_loyalty_tiers"
  ON loyalty_tiers
  FOR SELECT
  TO authenticated
  USING (true);


-- ─── credit_store_items ───────────────────────────────────────────────────────
-- Admins: full access. Consumers: read active items only.
ALTER TABLE credit_store_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_all_credit_store_items" ON credit_store_items;
CREATE POLICY "admin_all_credit_store_items"
  ON credit_store_items
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users WHERE id = auth.uid() AND tier = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM users WHERE id = auth.uid() AND tier = 'admin'
    )
  );

DROP POLICY IF EXISTS "consumer_read_active_credit_store_items" ON credit_store_items;
CREATE POLICY "consumer_read_active_credit_store_items"
  ON credit_store_items
  FOR SELECT
  TO authenticated
  USING (is_active = true);


-- ─── redemptions ──────────────────────────────────────────────────────────────
-- Admins: full access.
-- Consumers: read their own redemptions only, insert their own only.
-- No consumer UPDATE or DELETE — status changes are admin-only.
ALTER TABLE redemptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_all_redemptions" ON redemptions;
CREATE POLICY "admin_all_redemptions"
  ON redemptions
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users WHERE id = auth.uid() AND tier = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM users WHERE id = auth.uid() AND tier = 'admin'
    )
  );

DROP POLICY IF EXISTS "consumer_read_own_redemptions" ON redemptions;
CREATE POLICY "consumer_read_own_redemptions"
  ON redemptions
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "consumer_insert_own_redemptions" ON redemptions;
CREATE POLICY "consumer_insert_own_redemptions"
  ON redemptions
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());
