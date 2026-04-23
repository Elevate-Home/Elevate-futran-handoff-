-- ============================================================
-- SCRIPT: 030_rewards_schema.sql
-- TYPE:   schema creation
-- PURPOSE: Create all new rewards engine tables.
--          Does NOT touch users.tier, users.credits, or any
--          existing table structure. Safe to run on production.
-- RUN:    Paste into Supabase SQL Editor and execute.
-- ============================================================

-- ------------------------------------------------------------
-- 1. program_rules
--    Admin-managed credit earning rules and campaigns.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS program_rules (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text NOT NULL,
  trigger_type     text NOT NULL,
  -- trigger_type examples:
  --   app_download, preorder_submitted, referral_booked,
  --   social_share, review_left, seasonal_maintenance,
  --   weekly_promo, monthly_promo, iaq_campaign,
  --   push_opt_in
  credits_awarded  integer NOT NULL CHECK (credits_awarded >= 0),
  frequency        text NOT NULL DEFAULT 'one_time'
                     CHECK (frequency IN ('one_time','weekly','monthly','recurring')),
  starts_at        timestamptz,
  ends_at          timestamptz,
  is_active        boolean NOT NULL DEFAULT true,
  requires_approval boolean NOT NULL DEFAULT false,
  notes            text,
  audience         text,            -- optional targeting label, e.g. 'vip_only'
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------
-- 2. achievements
--    Admin-defined milestone badges.
--    Drives loyalty_rank progression, not access_tier.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS achievements (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title             text NOT NULL,
  description       text,
  badge_image_url   text,           -- uploaded image URL
  credits_reward    integer NOT NULL DEFAULT 0 CHECK (credits_reward >= 0),
  tier_score_value  integer NOT NULL DEFAULT 1 CHECK (tier_score_value >= 0),
  -- tier_score_value accumulates to determine loyalty_rank
  qualification_rule text,          -- free text / admin notes on how it is awarded
  is_repeatable     boolean NOT NULL DEFAULT false,
  is_active         boolean NOT NULL DEFAULT true,
  sort_order        integer NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------
-- 3. user_achievements
--    Junction table: which users have earned which achievements.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_achievements (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id uuid NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
  awarded_at     timestamptz NOT NULL DEFAULT now(),
  awarded_by     uuid,              -- admin user id if manually awarded, null if automatic
  notes          text
  -- No UNIQUE constraint because is_repeatable achievements can be earned multiple times.
  -- Application logic enforces uniqueness for non-repeatable achievements.
);

-- ------------------------------------------------------------
-- 4. loyalty_tiers
--    Admin-editable tier definitions.
--    Replaces the hardcoded thresholds in lib/loyalty-tiers.ts.
--    IMPORTANT: This is loyalty/gamification rank only.
--               It is completely separate from users.tier (free/vip).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS loyalty_tiers (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                  text NOT NULL UNIQUE,  -- Bronze, Silver, Gold, Platinum
  color_hex             text,                  -- e.g. '#CD7F32' for Bronze
  min_tier_score        integer NOT NULL DEFAULT 0 CHECK (min_tier_score >= 0),
  reward_multiplier     numeric(4,2) NOT NULL DEFAULT 1.00,
  perks_text            text,
  auto_upgrade          boolean NOT NULL DEFAULT true,
  sort_order            integer NOT NULL DEFAULT 0,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------
-- 5. credit_store_items
--    Admin-managed credits-only redemption catalog.
--    Modeled after the products table (IAQ store pattern).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS credit_store_items (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title                  text NOT NULL,
  subtitle               text,
  description            text,
  image_url              text,
  credits_cost           integer NOT NULL CHECK (credits_cost > 0),
  category               text,
  -- category examples: filters, iaq, service_perks, merch,
  --                    thermostats, seasonal_giveaway, grand_prize
  inventory_cap          integer,               -- null = unlimited
  redemption_limit_per_user integer,            -- null = unlimited
  is_featured            boolean NOT NULL DEFAULT false,
  is_active              boolean NOT NULL DEFAULT true,
  requires_approval      boolean NOT NULL DEFAULT true,
  fulfillment_notes      text,                  -- internal admin notes
  sort_order             integer NOT NULL DEFAULT 0,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------
-- 6. redemptions
--    Tracks every customer credit redemption request.
--    V1: manual admin approval workflow only.
--    No automatic HCP job creation.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS redemptions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credit_store_item_id uuid NOT NULL REFERENCES credit_store_items(id),
  credits_spent       integer NOT NULL CHECK (credits_spent > 0),
  status              text NOT NULL DEFAULT 'pending'
                        CHECK (status IN (
                          'pending',
                          'approved',
                          'fulfilled',
                          'rejected',
                          'refunded'
                        )),
  admin_notes         text,
  actioned_by         uuid,          -- admin user id who last changed status
  actioned_at         timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
