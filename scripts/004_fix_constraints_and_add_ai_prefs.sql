-- 004_fix_constraints_and_add_ai_prefs.sql
-- Two purposes:
-- 1. Replace brittle CHECK constraints on comfort_profiles + system_specs that rejected
--    the canonical values the UI was sending (e.g., "young-adult", "merv8").
-- 2. Add response_length + response_tone columns to users so ElevateAI can tailor
--    tone + verbosity per user.

-- --- Drop legacy CHECK constraints on comfort_profiles (safe if missing) ---
ALTER TABLE public.comfort_profiles
  DROP CONSTRAINT IF EXISTS comfort_profiles_age_group_check;
ALTER TABLE public.comfort_profiles
  DROP CONSTRAINT IF EXISTS comfort_profiles_activity_level_check;

-- --- Drop legacy CHECK constraints on system_specs (safe if missing) ---
ALTER TABLE public.system_specs
  DROP CONSTRAINT IF EXISTS system_specs_filter_type_check;
ALTER TABLE public.system_specs
  DROP CONSTRAINT IF EXISTS system_specs_system_type_check;

-- --- Rebuild constraints matching the values the UI actually sends ---
-- age_group: my-system-page.tsx ageGroupOptions
ALTER TABLE public.comfort_profiles
  ADD CONSTRAINT comfort_profiles_age_group_check
  CHECK (
    age_group IS NULL OR age_group IN ('young-adult', 'adult', 'senior', 'mixed')
  );

-- activity_level: my-system-page.tsx activityOptions
ALTER TABLE public.comfort_profiles
  ADD CONSTRAINT comfort_profiles_activity_level_check
  CHECK (
    activity_level IS NULL OR activity_level IN ('sedentary', 'moderate', 'active')
  );

-- filter_type: my-system-page.tsx filterOptions
ALTER TABLE public.system_specs
  ADD CONSTRAINT system_specs_filter_type_check
  CHECK (
    filter_type IS NULL OR filter_type IN ('fiberglass', 'pleated', 'merv8', 'merv11', 'merv13', 'hepa')
  );

-- system_type: values the code path can produce
ALTER TABLE public.system_specs
  ADD CONSTRAINT system_specs_system_type_check
  CHECK (
    system_type IS NULL OR system_type IN ('ac', 'heat-pump', 'furnace', 'dual-fuel', 'mini-split')
  );

-- --- AI personalization preferences on users ---
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS response_length text NOT NULL DEFAULT 'short';
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS response_tone text NOT NULL DEFAULT 'balanced';

-- Drop any stale constraints, then enforce valid values.
ALTER TABLE public.users
  DROP CONSTRAINT IF EXISTS users_response_length_check;
ALTER TABLE public.users
  DROP CONSTRAINT IF EXISTS users_response_tone_check;

ALTER TABLE public.users
  ADD CONSTRAINT users_response_length_check
  CHECK (response_length IN ('short', 'medium', 'detailed'));

ALTER TABLE public.users
  ADD CONSTRAINT users_response_tone_check
  CHECK (response_tone IN ('mom-friendly', 'balanced', 'scientific'));
