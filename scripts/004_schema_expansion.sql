-- ============================================
-- ELEVATE HOME APP - DATABASE SCHEMA EXPANSION
-- Run this in Supabase SQL Editor
-- ============================================

-- 1. EXPAND public.users TABLE
-- Add new columns for Happy Number, preferences, credits, and avatar
ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS happy_number INTEGER DEFAULT NULL,
ADD COLUMN IF NOT EXISTS preferred_temp NUMERIC(4,1) DEFAULT 72.0,
ADD COLUMN IF NOT EXISTS preferred_humidity NUMERIC(4,1) DEFAULT 45.0,
ADD COLUMN IF NOT EXISTS credits INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS loyalty_tier TEXT DEFAULT 'bronze' CHECK (loyalty_tier IN ('bronze', 'silver', 'gold', 'platinum')),
ADD COLUMN IF NOT EXISTS avatar_url TEXT DEFAULT NULL,
ADD COLUMN IF NOT EXISTS full_name TEXT DEFAULT NULL,
ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT NULL,
ADD COLUMN IF NOT EXISTS address TEXT DEFAULT NULL,
ADD COLUMN IF NOT EXISTS city TEXT DEFAULT 'Wichita',
ADD COLUMN IF NOT EXISTS state TEXT DEFAULT 'KS',
ADD COLUMN IF NOT EXISTS zip TEXT DEFAULT NULL;

-- 2. CREATE comfort_profiles TABLE
-- Stores user comfort preferences and health considerations
CREATE TABLE IF NOT EXISTS public.comfort_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  preferred_temp NUMERIC(4,1) DEFAULT 72.0,
  preferred_humidity NUMERIC(4,1) DEFAULT 45.0,
  age_group TEXT CHECK (age_group IN ('young_adults', 'adults', 'seniors', 'mixed')),
  activity_level TEXT CHECK (activity_level IN ('sedentary', 'moderate', 'active')),
  household_size INTEGER DEFAULT 1,
  -- Health conditions (booleans for multi-select)
  has_asthma BOOLEAN DEFAULT FALSE,
  has_allergies BOOLEAN DEFAULT FALSE,
  has_copd BOOLEAN DEFAULT FALSE,
  has_arthritis BOOLEAN DEFAULT FALSE,
  has_migraines BOOLEAN DEFAULT FALSE,
  has_skin_sensitivity BOOLEAN DEFAULT FALSE,
  has_sleep_issues BOOLEAN DEFAULT FALSE,
  -- Calculated values
  happy_number INTEGER DEFAULT NULL,
  health_penalty NUMERIC(5,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

-- 3. CREATE system_specs TABLE
-- Stores HVAC system specifications (manual input or from hardware)
CREATE TABLE IF NOT EXISTS public.system_specs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  -- Airflow & Temperature
  airflow_cfm NUMERIC(8,2) DEFAULT NULL,
  static_pressure_inwc NUMERIC(6,3) DEFAULT NULL,
  supply_air_temp NUMERIC(5,1) DEFAULT NULL,
  return_air_temp NUMERIC(5,1) DEFAULT NULL,
  supply_humidity NUMERIC(5,1) DEFAULT NULL,
  return_humidity NUMERIC(5,1) DEFAULT NULL,
  -- Equipment Details
  system_age_years INTEGER DEFAULT NULL,
  filter_type TEXT DEFAULT NULL,
  seer2_rating NUMERIC(4,1) DEFAULT NULL,
  hspf2_rating NUMERIC(4,1) DEFAULT NULL,
  afue_rating NUMERIC(5,1) DEFAULT NULL,
  tonnage NUMERIC(3,1) DEFAULT NULL,
  system_type TEXT DEFAULT NULL,
  brand TEXT DEFAULT NULL,
  model TEXT DEFAULT NULL,
  -- Data source
  data_source TEXT DEFAULT 'manual' CHECK (data_source IN ('manual', 'shelly', 'api')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

-- 4. CREATE telemetry_logs TABLE
-- Time-series data from Shelly hardware or manual inputs
CREATE TABLE IF NOT EXISTS public.telemetry_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  -- Temperature & Humidity
  indoor_temp NUMERIC(5,1) DEFAULT NULL,
  outdoor_temp NUMERIC(5,1) DEFAULT NULL,
  indoor_humidity NUMERIC(5,1) DEFAULT NULL,
  outdoor_humidity NUMERIC(5,1) DEFAULT NULL,
  supply_temp NUMERIC(5,1) DEFAULT NULL,
  return_temp NUMERIC(5,1) DEFAULT NULL,
  -- Pressure & Airflow
  static_pressure NUMERIC(6,3) DEFAULT NULL,
  -- Power Monitoring
  power_watts NUMERIC(10,2) DEFAULT NULL,
  voltage NUMERIC(6,2) DEFAULT NULL,
  current_amps NUMERIC(6,2) DEFAULT NULL,
  power_factor NUMERIC(4,3) DEFAULT NULL,
  kwh_today NUMERIC(10,4) DEFAULT NULL,
  -- Computed Metrics
  enthalpy_supply NUMERIC(8,3) DEFAULT NULL,
  enthalpy_return NUMERIC(8,3) DEFAULT NULL,
  sensible_heat_btu NUMERIC(12,2) DEFAULT NULL,
  latent_heat_btu NUMERIC(12,2) DEFAULT NULL,
  total_capacity_btu NUMERIC(12,2) DEFAULT NULL,
  shr NUMERIC(4,3) DEFAULT NULL,
  operating_efficiency NUMERIC(5,2) DEFAULT NULL,
  -- Source
  data_source TEXT DEFAULT 'manual' CHECK (data_source IN ('manual', 'shelly', 'api')),
  INDEX (user_id, timestamp DESC)
);

-- 5. CREATE loyalty_ledger TABLE
-- Tracks credit transactions for gamification
CREATE TABLE IF NOT EXISTS public.loyalty_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('earn', 'spend', 'bonus', 'referral', 'service', 'milestone')),
  description TEXT DEFAULT NULL,
  reference_id TEXT DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. CREATE user_preferences TABLE
-- Stores notification and privacy settings
CREATE TABLE IF NOT EXISTS public.user_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  -- Notifications
  push_notifications BOOLEAN DEFAULT TRUE,
  email_alerts BOOLEAN DEFAULT TRUE,
  sms_alerts BOOLEAN DEFAULT FALSE,
  -- Privacy
  share_data_for_research BOOLEAN DEFAULT FALSE,
  allow_marketing BOOLEAN DEFAULT TRUE,
  -- Appearance
  theme TEXT DEFAULT 'dark' CHECK (theme IN ('light', 'dark', 'system')),
  temperature_unit TEXT DEFAULT 'fahrenheit' CHECK (temperature_unit IN ('fahrenheit', 'celsius')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

-- 7. CREATE service_appointments TABLE
-- Tracks scheduled service visits
CREATE TABLE IF NOT EXISTS public.service_appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  service_type TEXT NOT NULL,
  preferred_date DATE NOT NULL,
  preferred_time TEXT NOT NULL,
  notes TEXT DEFAULT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. CREATE saved_rebates TABLE
-- Tracks rebates saved for later
CREATE TABLE IF NOT EXISTS public.saved_rebates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  rebate_id TEXT NOT NULL,
  rebate_name TEXT NOT NULL,
  rebate_value TEXT NOT NULL,
  rebate_type TEXT NOT NULL,
  saved_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, rebate_id)
);

-- ============================================
-- ROW LEVEL SECURITY POLICIES
-- ============================================

-- Enable RLS on all new tables
ALTER TABLE public.comfort_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_specs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telemetry_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_rebates ENABLE ROW LEVEL SECURITY;

-- comfort_profiles: Users can only access their own data
CREATE POLICY "Users can view own comfort_profiles"
  ON public.comfort_profiles FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own comfort_profiles"
  ON public.comfort_profiles FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own comfort_profiles"
  ON public.comfort_profiles FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own comfort_profiles"
  ON public.comfort_profiles FOR DELETE
  USING (auth.uid() = user_id);

-- system_specs: Users can only access their own data
CREATE POLICY "Users can view own system_specs"
  ON public.system_specs FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own system_specs"
  ON public.system_specs FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own system_specs"
  ON public.system_specs FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own system_specs"
  ON public.system_specs FOR DELETE
  USING (auth.uid() = user_id);

-- telemetry_logs: Users can only access their own data
CREATE POLICY "Users can view own telemetry_logs"
  ON public.telemetry_logs FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own telemetry_logs"
  ON public.telemetry_logs FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- loyalty_ledger: Users can only view their own transactions
CREATE POLICY "Users can view own loyalty_ledger"
  ON public.loyalty_ledger FOR SELECT
  USING (auth.uid() = user_id);

-- user_preferences: Users can only access their own preferences
CREATE POLICY "Users can view own user_preferences"
  ON public.user_preferences FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own user_preferences"
  ON public.user_preferences FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own user_preferences"
  ON public.user_preferences FOR UPDATE
  USING (auth.uid() = user_id);

-- service_appointments: Users can only access their own appointments
CREATE POLICY "Users can view own service_appointments"
  ON public.service_appointments FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own service_appointments"
  ON public.service_appointments FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own service_appointments"
  ON public.service_appointments FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own service_appointments"
  ON public.service_appointments FOR DELETE
  USING (auth.uid() = user_id);

-- saved_rebates: Users can only access their own saved rebates
CREATE POLICY "Users can view own saved_rebates"
  ON public.saved_rebates FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own saved_rebates"
  ON public.saved_rebates FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own saved_rebates"
  ON public.saved_rebates FOR DELETE
  USING (auth.uid() = user_id);

-- ============================================
-- AUTO-UPDATE TRIGGERS
-- ============================================

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply trigger to comfort_profiles
DROP TRIGGER IF EXISTS update_comfort_profiles_updated_at ON public.comfort_profiles;
CREATE TRIGGER update_comfort_profiles_updated_at
  BEFORE UPDATE ON public.comfort_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Apply trigger to system_specs
DROP TRIGGER IF EXISTS update_system_specs_updated_at ON public.system_specs;
CREATE TRIGGER update_system_specs_updated_at
  BEFORE UPDATE ON public.system_specs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Apply trigger to user_preferences
DROP TRIGGER IF EXISTS update_user_preferences_updated_at ON public.user_preferences;
CREATE TRIGGER update_user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Apply trigger to service_appointments
DROP TRIGGER IF EXISTS update_service_appointments_updated_at ON public.service_appointments;
CREATE TRIGGER update_service_appointments_updated_at
  BEFORE UPDATE ON public.service_appointments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================
-- STORAGE BUCKET FOR AVATARS
-- ============================================
-- Run this separately in Supabase Dashboard > Storage > Create Bucket
-- Bucket name: avatars
-- Public bucket: YES (for CDN delivery)
-- File size limit: 5MB
-- Allowed MIME types: image/jpeg, image/png, image/webp, image/gif

-- Storage RLS policies (run in SQL Editor)
-- Note: These may need to be created via the Supabase Dashboard UI

-- ============================================
-- SUCCESS MESSAGE
-- ============================================
-- If this script runs without errors, your database is ready.
-- Next: Update TypeScript types to match the new schema.
