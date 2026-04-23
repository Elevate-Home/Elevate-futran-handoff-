-- ============================================================
-- SCRIPT: 033_rewards_seed_demo_data.sql
-- TYPE:   seed / demo data  (NOT a migration)
-- PURPOSE: Populate starting content for loyalty_tiers,
--          program_rules, achievements, and credit_store_items
--          so the admin UI has something to show on first load.
-- WARNING: This is demo data only. Review every row before
--          running. Do NOT run on production without review.
--          Run AFTER 030, 031, and 032 have all succeeded.
-- ============================================================

-- ------------------------------------------------------------
-- Loyalty tiers (replaces hardcoded thresholds in code)
-- ------------------------------------------------------------
INSERT INTO loyalty_tiers (name, color_hex, min_tier_score, reward_multiplier, perks_text, auto_upgrade, sort_order)
VALUES
  ('Bronze',   '#CD7F32', 0,  1.00, 'Welcome to Elevate Rewards. Earn credits on every service.', true, 1),
  ('Silver',   '#C0C0C0', 5,  1.10, '10% credits bonus on all earning events. Priority scheduling access.', true, 2),
  ('Gold',     '#FFD700', 15, 1.25, '25% credits bonus. Free annual filter included. Priority dispatch.', true, 3),
  ('Platinum', '#E5E4E2', 30, 1.50, '50% credits bonus. Dedicated account manager. Free annual tune-up.', true, 4)
ON CONFLICT (name) DO NOTHING;

-- ------------------------------------------------------------
-- Program rules (example earning campaigns)
-- ------------------------------------------------------------
INSERT INTO program_rules (name, trigger_type, credits_awarded, frequency, is_active, requires_approval, notes)
VALUES
  ('App Download',                'app_download',          500000, 'one_time',  true,  false, 'Awarded once when customer first downloads and opens the app.'),
  ('Preorder Submitted',          'preorder_submitted',    100000, 'one_time',  true,  false, 'Awarded when a paid VIP preorder is confirmed.'),
  ('Referral Booked',             'referral_booked',       100000, 'recurring', true,  false, 'Awarded each time a referred customer completes their first booking.'),
  ('Seasonal Maintenance',        'seasonal_maintenance',   25000, 'recurring', true,  false, 'Awarded each completed seasonal tune-up visit.'),
  ('Monthly Promo Participation', 'monthly_promo',          5000,  'monthly',   false, false, 'Awarded for participating in the monthly promotional campaign.'),
  ('Push Notification Opt-In',    'push_opt_in',            2500,  'one_time',  true,  false, 'Awarded once when customer enables push notifications.'),
  ('Review Left',                 'review_left',           10000,  'one_time',  true,  true,  'Manual approval required — admin confirms review is legitimate before awarding.')
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------
-- Achievements (example milestone badges)
-- ------------------------------------------------------------
INSERT INTO achievements (title, description, credits_reward, tier_score_value, qualification_rule, is_repeatable, is_active, sort_order)
VALUES
  ('Preorder Pioneer',          'Placed a VIP preorder before summer.',                                          50000,  2,  'Manually awarded or triggered on preorder confirmation.',       false, true, 1),
  ('App Early Adopter',         'Downloaded the Elevate Home app.',                                               5000,  1,  'Triggered on first app login.',                                false, true, 2),
  ('1-Year Maintenance Streak', 'Completed seasonal maintenance every season for 1 full year.',                  75000,  5,  'Admin awards after verifying 4 consecutive seasonal visits.',   false, true, 3),
  ('2-Year Maintenance Streak', 'Completed seasonal maintenance every season for 2 consecutive years.',         200000, 10,  'Admin awards after verifying 8 consecutive seasonal visits.',   false, true, 4),
  ('Referral Champion',         'Referred 3 homeowners who completed their first booking.',                      50000,  4,  'Auto or manual award when referral_count reaches 3.',           false, true, 5),
  ('IAQ Upgrade Customer',      'Completed an indoor air quality system upgrade.',                               25000,  3,  'Admin awards on confirmed IAQ installation.',                   false, true, 6),
  ('Social Sharer',             'Shared an Elevate campaign on social media.',                                    5000,  1,  'Manual award with screenshot verification.',                    true,  true, 7)
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------
-- Credit store items (example catalog)
-- ------------------------------------------------------------
INSERT INTO credit_store_items (title, subtitle, description, credits_cost, category, is_featured, is_active, requires_approval, sort_order)
VALUES
  ('Free Filter Pack',         '1-year supply of filters',   'One year supply of HVAC filters matched to your system specs. Shipped to your address.',                            25000,  'filters',           false, true, true,  1),
  ('IAQ Monitor Discount',     '$50 off IAQ upgrade',        'Redeem for a $50 credit toward any indoor air quality monitor installation booked through Elevate Home.',            50000,  'iaq',               false, true, true,  2),
  ('Smart Thermostat Reward',  'Applied to thermostat order','Redeem toward a smart thermostat installation. Admin will contact you to schedule and apply the credit.',            75000,  'thermostats',       true,  true, true,  3),
  ('$50 Service Perk',         '50,000 Credits',             'Applied as a service credit on your next Elevate Home visit. No cash value.',                                       50000,  'service_perks',     false, true, true,  4),
  ('$100 Service Perk',        '100,000 Credits',            'Applied as a service credit on your next Elevate Home visit. No cash value.',                                      100000,  'service_perks',     false, true, true,  5),
  ('Summer Giveaway Entry',    'One entry per redemption',   'Enter to win a full HVAC system replacement (valued at $10,000). One entry per redemption. Drawing in August.',    500000,  'seasonal_giveaway', true,  true, true,  6),
  ('Full System Grand Prize',  '1,000,000 Credits',          'Redeem 1,000,000 Credits toward a complete HVAC system replacement. Admin will contact you to schedule assessment.',1000000, 'grand_prize',       true,  true, true,  7)
ON CONFLICT DO NOTHING;
