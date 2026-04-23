-- ============================================================
-- 008: Phase 3 — Welcome Bonus trigger + jkandfam test account wipe
-- ============================================================
-- Idempotent. Safe to re-run.
--
-- Grants every new signup a 100-credit "Welcome Bonus" via an
-- AFTER INSERT trigger on public.users, and back-fills the bonus
-- for any pre-existing user who doesn't already have one.
--
-- Also wipes the jkandfam@gmail.com test account clean so Phase 3
-- verification starts from a real, honest blank state (then
-- re-grants the welcome bonus via back-fill).
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. Trigger function: grant_welcome_bonus
-- ------------------------------------------------------------
-- Runs AFTER INSERT on public.users. Only grants the bonus once
-- (idempotent — checks loyalty_ledger for an existing Welcome
-- Bonus row before inserting).
-- SECURITY DEFINER so RLS on loyalty_ledger doesn't block it.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grant_welcome_bonus()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.loyalty_ledger
    WHERE user_id = NEW.id AND reason = 'Welcome Bonus'
  ) THEN
    INSERT INTO public.loyalty_ledger (user_id, credits, type, reason)
    VALUES (NEW.id, 100, 'bonus', 'Welcome Bonus');

    UPDATE public.users
       SET credits = COALESCE(credits, 0) + 100
     WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

-- ------------------------------------------------------------
-- 2. Attach trigger to public.users
-- ------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_grant_welcome_bonus ON public.users;
CREATE TRIGGER trg_grant_welcome_bonus
  AFTER INSERT ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.grant_welcome_bonus();

-- ------------------------------------------------------------
-- 3. Wipe jkandfam@gmail.com test data
-- ------------------------------------------------------------
-- Clears all user-generated content but keeps the auth user and
-- the public.users row. Resets credits/happy_number/avatar/prefs
-- to pristine defaults. Back-fill in step 4 will re-grant the
-- 100-credit welcome bonus.
-- ------------------------------------------------------------
DO $$
DECLARE
  jk_user_id UUID;
BEGIN
  SELECT id INTO jk_user_id
  FROM public.users
  WHERE email = 'jkandfam@gmail.com'
  LIMIT 1;

  IF jk_user_id IS NOT NULL THEN
    DELETE FROM public.loyalty_ledger       WHERE user_id = jk_user_id;
    DELETE FROM public.service_appointments WHERE user_id = jk_user_id;
    DELETE FROM public.comfort_profiles     WHERE user_id = jk_user_id;
    DELETE FROM public.system_specs         WHERE user_id = jk_user_id;
    DELETE FROM public.saved_rebates        WHERE user_id = jk_user_id;

    UPDATE public.users
       SET credits            = 0,
           happy_number       = NULL,
           avatar_url         = NULL,
           notification_prefs = jsonb_build_object('push', true, 'email', true, 'sms', false),
           utility_prefs      = jsonb_build_object('peak_dodger_pre_cool', false)
     WHERE id = jk_user_id;

    RAISE NOTICE 'Wiped test account jkandfam@gmail.com (user_id: %)', jk_user_id;
  ELSE
    RAISE NOTICE 'No jkandfam@gmail.com user found; skipping wipe.';
  END IF;
END $$;

-- ------------------------------------------------------------
-- 4. Back-fill Welcome Bonus for any user without one
-- ------------------------------------------------------------
-- Uses a CTE so we insert the ledger row and bump credits atomically
-- for exactly the same set of users. Idempotent.
-- ------------------------------------------------------------
WITH eligible AS (
  SELECT u.id
  FROM public.users u
  WHERE NOT EXISTS (
    SELECT 1 FROM public.loyalty_ledger l
    WHERE l.user_id = u.id AND l.reason = 'Welcome Bonus'
  )
),
inserted AS (
  INSERT INTO public.loyalty_ledger (user_id, credits, type, reason)
  SELECT id, 100, 'bonus', 'Welcome Bonus' FROM eligible
  RETURNING user_id
)
UPDATE public.users
   SET credits = COALESCE(credits, 0) + 100
 WHERE id IN (SELECT user_id FROM inserted);

COMMIT;

-- ============================================================
-- Verification
-- ============================================================
SELECT 'users with Welcome Bonus' AS label,
       count(DISTINCT user_id)     AS welcome_bonus_users,
       (SELECT count(*) FROM public.users) AS total_users
FROM public.loyalty_ledger
WHERE reason = 'Welcome Bonus';

SELECT 'user snapshot' AS label, email, credits, tier, happy_number
FROM public.users
ORDER BY created_at DESC
LIMIT 10;

SELECT 'jkandfam state' AS label, email, credits, tier,
       (SELECT count(*) FROM public.loyalty_ledger l WHERE l.user_id = u.id) AS ledger_rows,
       (SELECT count(*) FROM public.service_appointments sa WHERE sa.user_id = u.id) AS appts,
       (SELECT count(*) FROM public.comfort_profiles cp WHERE cp.user_id = u.id) AS comfort_rows,
       (SELECT count(*) FROM public.system_specs ss WHERE ss.user_id = u.id) AS specs_rows
FROM public.users u
WHERE email = 'jkandfam@gmail.com';
