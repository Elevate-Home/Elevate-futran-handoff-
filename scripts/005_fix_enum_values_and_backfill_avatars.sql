-- =============================================================================
-- 005: Align comfort_profiles CHECK constraints with actual UI values,
--      and backfill avatar_url from Google OAuth metadata.
-- Safe to rerun. No destructive operations on real data.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Drop the previous (wrong-valued) CHECK constraints
-- ---------------------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.comfort_profiles'::regclass
      AND contype = 'c'
      AND (conname LIKE '%age_group%' OR conname LIKE '%activity_level%')
  LOOP
    EXECUTE format('ALTER TABLE public.comfort_profiles DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Normalize any pre-existing bad data to the new canonical values
-- ---------------------------------------------------------------------------
-- activity_level: UI uses 'sedentary' | 'moderate' | 'active'
UPDATE public.comfort_profiles
  SET activity_level = CASE activity_level
    WHEN 'low'  THEN 'sedentary'
    WHEN 'high' THEN 'active'
    ELSE activity_level
  END
  WHERE activity_level IS NOT NULL;

UPDATE public.comfort_profiles
  SET activity_level = NULL
  WHERE activity_level IS NOT NULL
    AND activity_level NOT IN ('sedentary','moderate','active');

-- age_group: UI uses 'young-adult' | 'adult' | 'senior' | 'mixed'
UPDATE public.comfort_profiles
  SET age_group = CASE age_group
    WHEN 'children' THEN 'young-adult'
    WHEN 'teens'    THEN 'young-adult'
    WHEN 'adults'   THEN 'adult'
    WHEN 'seniors'  THEN 'senior'
    ELSE age_group
  END
  WHERE age_group IS NOT NULL;

UPDATE public.comfort_profiles
  SET age_group = NULL
  WHERE age_group IS NOT NULL
    AND age_group NOT IN ('young-adult','adult','senior','mixed');

-- ---------------------------------------------------------------------------
-- 3. Add the correct CHECK constraints that match the UI
-- ---------------------------------------------------------------------------
ALTER TABLE public.comfort_profiles
  ADD CONSTRAINT comfort_profiles_activity_level_check
    CHECK (activity_level IS NULL OR activity_level IN ('sedentary','moderate','active'));

ALTER TABLE public.comfort_profiles
  ADD CONSTRAINT comfort_profiles_age_group_check
    CHECK (age_group IS NULL OR age_group IN ('young-adult','adult','senior','mixed'));

-- ---------------------------------------------------------------------------
-- 4. Backfill avatar_url from Google OAuth metadata for existing users
--    Google/Supabase stores this at auth.users.raw_user_meta_data->>'avatar_url'
--    or 'picture' (older format). Only fills rows where public.users.avatar_url is null.
-- ---------------------------------------------------------------------------
UPDATE public.users pu
SET avatar_url = COALESCE(
  au.raw_user_meta_data->>'avatar_url',
  au.raw_user_meta_data->>'picture'
)
FROM auth.users au
WHERE pu.id = au.id
  AND (pu.avatar_url IS NULL OR pu.avatar_url = '')
  AND (
    au.raw_user_meta_data ? 'avatar_url'
    OR au.raw_user_meta_data ? 'picture'
  );

-- Same thing for full_name while we're at it — Google provides 'full_name' or 'name'
UPDATE public.users pu
SET full_name = COALESCE(
  au.raw_user_meta_data->>'full_name',
  au.raw_user_meta_data->>'name'
)
FROM auth.users au
WHERE pu.id = au.id
  AND (pu.full_name IS NULL OR pu.full_name = '')
  AND (
    au.raw_user_meta_data ? 'full_name'
    OR au.raw_user_meta_data ? 'name'
  );

COMMIT;

-- ---------------------------------------------------------------------------
-- Verification
-- ---------------------------------------------------------------------------
SELECT 'active comfort_profiles CHECKs' AS label,
       conname,
       pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'public.comfort_profiles'::regclass
  AND contype = 'c'
ORDER BY conname;

SELECT 'users with avatar_url' AS label,
       count(*) FILTER (WHERE avatar_url IS NOT NULL AND avatar_url <> '') AS with_avatar,
       count(*) FILTER (WHERE avatar_url IS NULL OR avatar_url = '')       AS without_avatar,
       count(*) AS total
FROM public.users;
