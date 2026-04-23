-- 027_seed_admin_defaults.sql
-- Phase 5: Seed sensible defaults for Admin Controls + Settings.
--
-- All inserts use ON CONFLICT DO NOTHING so re-running is safe and
-- does not overwrite admin-authored values.
--
-- Contents:
--   1. feature_flags:        5 starter flags (off by default)
--   2. tier_entitlements:    free/paid matrix over a few starter features
--   3. app_config:           singleton row, maintenance_mode=false
--   4. admin_settings:       4 settings keys with defaults

-- ---------------------------------------------------------------------------
-- 1. Feature flags
-- ---------------------------------------------------------------------------
INSERT INTO public.feature_flags (key, label, description, enabled, rollout_percent, audience)
VALUES
  ('elevate_ai_chat',       'ElevateAI Chat',       'Customer-facing HVAC assistant.',            TRUE,  100, 'all'),
  ('savings_vault',         'Savings Vault',        'Paid-tier coupon / savings surface.',        TRUE,  100, 'paid'),
  ('weather_insights',      'Weather Insights',     'Local weather + system-runtime correlations.', FALSE, 100, 'paid'),
  ('ask_a_tech',            'Ask a Tech',           'Async Q&A with a live technician.',          FALSE, 100, 'paid'),
  ('internal_debug_panel',  'Internal Debug Panel', 'Dev-only runtime diagnostics in customer app.', FALSE, 100, 'internal')
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Tier entitlements
-- ---------------------------------------------------------------------------
-- free tier: chat only.
INSERT INTO public.tier_entitlements (tier, feature_key, enabled, limit_value, notes)
VALUES
  ('free', 'elevate_ai_chat',    TRUE,  20,   'Daily message cap for free users.'),
  ('free', 'savings_vault',      FALSE, NULL, 'Paid tier only.'),
  ('free', 'weather_insights',   FALSE, NULL, 'Paid tier only.'),
  ('free', 'ask_a_tech',         FALSE, NULL, 'Paid tier only.'),
  ('paid', 'elevate_ai_chat',    TRUE,  NULL, 'Unlimited for paid tier.'),
  ('paid', 'savings_vault',      TRUE,  NULL, 'Included.'),
  ('paid', 'weather_insights',   TRUE,  NULL, 'Included (gated by feature flag).'),
  ('paid', 'ask_a_tech',         TRUE,  5,    'Monthly tech Q&A cap.')
ON CONFLICT (tier, feature_key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. app_config singleton
-- ---------------------------------------------------------------------------
INSERT INTO public.app_config (id, config, maintenance_mode, maintenance_message)
VALUES (
  'global',
  jsonb_build_object(
    'max_upload_mb',      25,
    'support_email_override', '',
    'feature_flag_hash_salt', 'elevate-home-v1'
  ),
  FALSE,
  ''
)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. admin_settings
-- ---------------------------------------------------------------------------
INSERT INTO public.admin_settings (key, value)
VALUES
  ('branding', jsonb_build_object(
    'site_title',     'Elevate Home',
    'logo_url',       '/logo.png',
    'primary_color',  '#2f7a57',
    'footer_blurb',   'Smart HVAC, priority service, and comfort that just works.'
  )),
  ('support', jsonb_build_object(
    'email',             'support@elevatehomeapp.com',
    'phone',             '(316) 555-0100',
    'hours',             'Mon-Fri 8am-6pm CT',
    'contact_cta_label', 'Message support'
  )),
  ('legal', jsonb_build_object(
    'privacy_url',           '/legal/privacy',
    'terms_url',             '/legal/terms',
    'cookie_banner_enabled', FALSE
  )),
  ('notifications', jsonb_build_object(
    'preorder_confirmation_enabled', TRUE,
    'preorder_admin_notify_email',   '',
    'low_stock_threshold_override',  NULL
  ))
ON CONFLICT (key) DO NOTHING;
