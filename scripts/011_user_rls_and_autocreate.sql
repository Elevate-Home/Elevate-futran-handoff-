-- =====================================================================
-- Migration 011: user RLS policies + auto-create public.users on signup
-- =====================================================================
-- Fixes the "Saved but data reverts on refresh" bug. Two root causes:
--   1. public.users (and related tables) had RLS enabled but missing
--      self-update policies, so UPDATE ... WHERE id = auth.uid() was
--      silently filtered to zero rows -- older server actions didn't
--      catch that and returned success anyway.
--   2. Some auth.users rows never got a matching public.users row, so
--      even the first UPDATE found nothing to update.
--
-- Idempotent: safe to re-run. Drops + recreates each policy. Backfills
-- missing public.users rows from auth.users. Installs a trigger so
-- future signups always get a public.users row.
-- =====================================================================

-- ---------------------------------------------------------------------
-- public.users : self read + self update
-- ---------------------------------------------------------------------
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users_self_select" ON public.users;
DROP POLICY IF EXISTS "users_self_update" ON public.users;
DROP POLICY IF EXISTS "users_self_insert" ON public.users;

CREATE POLICY "users_self_select" ON public.users
  FOR SELECT TO authenticated
  USING (id = auth.uid());

CREATE POLICY "users_self_update" ON public.users
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

CREATE POLICY "users_self_insert" ON public.users
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());

-- ---------------------------------------------------------------------
-- public.comfort_profiles : owner read/write (keyed by user_id)
-- ---------------------------------------------------------------------
DO $do$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'comfort_profiles'
  ) THEN
    EXECUTE 'ALTER TABLE public.comfort_profiles ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "comfort_self_select" ON public.comfort_profiles';
    EXECUTE 'DROP POLICY IF EXISTS "comfort_self_insert" ON public.comfort_profiles';
    EXECUTE 'DROP POLICY IF EXISTS "comfort_self_update" ON public.comfort_profiles';
    EXECUTE 'DROP POLICY IF EXISTS "comfort_self_delete" ON public.comfort_profiles';
    EXECUTE 'CREATE POLICY "comfort_self_select" ON public.comfort_profiles FOR SELECT TO authenticated USING (user_id = auth.uid())';
    EXECUTE 'CREATE POLICY "comfort_self_insert" ON public.comfort_profiles FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid())';
    EXECUTE 'CREATE POLICY "comfort_self_update" ON public.comfort_profiles FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())';
    EXECUTE 'CREATE POLICY "comfort_self_delete" ON public.comfort_profiles FOR DELETE TO authenticated USING (user_id = auth.uid())';
  END IF;
END $do$;

-- ---------------------------------------------------------------------
-- public.system_specs : owner read/write
-- ---------------------------------------------------------------------
DO $do$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'system_specs'
  ) THEN
    EXECUTE 'ALTER TABLE public.system_specs ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "specs_self_select" ON public.system_specs';
    EXECUTE 'DROP POLICY IF EXISTS "specs_self_insert" ON public.system_specs';
    EXECUTE 'DROP POLICY IF EXISTS "specs_self_update" ON public.system_specs';
    EXECUTE 'DROP POLICY IF EXISTS "specs_self_delete" ON public.system_specs';
    EXECUTE 'CREATE POLICY "specs_self_select" ON public.system_specs FOR SELECT TO authenticated USING (user_id = auth.uid())';
    EXECUTE 'CREATE POLICY "specs_self_insert" ON public.system_specs FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid())';
    EXECUTE 'CREATE POLICY "specs_self_update" ON public.system_specs FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())';
    EXECUTE 'CREATE POLICY "specs_self_delete" ON public.system_specs FOR DELETE TO authenticated USING (user_id = auth.uid())';
  END IF;
END $do$;

-- ---------------------------------------------------------------------
-- Backfill: insert a public.users row for every auth.users that lacks one
-- ---------------------------------------------------------------------
INSERT INTO public.users (id, email, full_name, tier, created_at, updated_at)
SELECT
  au.id,
  au.email,
  COALESCE(
    au.raw_user_meta_data->>'full_name',
    au.raw_user_meta_data->>'name',
    split_part(au.email, '@', 1)
  ),
  'free',
  NOW(),
  NOW()
FROM auth.users au
LEFT JOIN public.users pu ON pu.id = au.id
WHERE pu.id IS NULL;

-- ---------------------------------------------------------------------
-- Auto-create public.users on every new auth.users signup
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  INSERT INTO public.users (id, email, full_name, tier, created_at, updated_at)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(
      NEW.raw_user_meta_data->>'full_name',
      NEW.raw_user_meta_data->>'name',
      split_part(NEW.email, '@', 1)
    ),
    COALESCE(NEW.raw_user_meta_data->>'tier', 'free'),
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();
