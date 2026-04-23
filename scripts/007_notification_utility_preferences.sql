-- ============================================================================
-- 007_notification_utility_preferences.sql
-- Phase 2 form-persistence support for:
--   * Settings -> Notifications  (push / email / sms)
--   * Utility Tools -> Peak Dodger Pre-Cool toggle
-- Stored as JSONB on public.users so we can add future prefs without new migrations.
-- Idempotent: safe to re-run.
-- RLS "users_update_self" policy from the avatar/profile work already covers writes.
-- ============================================================================

BEGIN;

-- 1. Columns
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS notification_prefs JSONB NOT NULL DEFAULT jsonb_build_object(
    'push',  true,
    'email', true,
    'sms',   false
  );

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS utility_prefs JSONB NOT NULL DEFAULT jsonb_build_object(
    'peak_dodger_pre_cool', false
  );

-- 2. Backfill any pre-existing rows that somehow have NULLs (defensive; NOT NULL default handles new inserts)
UPDATE public.users
   SET notification_prefs = jsonb_build_object('push', true, 'email', true, 'sms', false)
 WHERE notification_prefs IS NULL;

UPDATE public.users
   SET utility_prefs = jsonb_build_object('peak_dodger_pre_cool', false)
 WHERE utility_prefs IS NULL;

COMMIT;

-- 3. Verification
SELECT 'users.notification_prefs' AS label,
       count(*) FILTER (WHERE notification_prefs IS NOT NULL) AS populated,
       count(*) AS total
FROM public.users;

SELECT 'users.utility_prefs' AS label,
       count(*) FILTER (WHERE utility_prefs IS NOT NULL) AS populated,
       count(*) AS total
FROM public.users;

SELECT 'sample row' AS label, id, notification_prefs, utility_prefs
FROM public.users
LIMIT 3;
