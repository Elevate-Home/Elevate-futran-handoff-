-- Schema expansion part 2: Create new tables

CREATE TABLE IF NOT EXISTS public.comfort_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  preferred_temp NUMERIC(4,1) DEFAULT 72.0,
  preferred_humidity NUMERIC(4,1) DEFAULT 45.0,
  age_group TEXT CHECK (age_group IN ('young_adults', 'adults', 'seniors', 'mixed')),
  activity_level TEXT CHECK (activity_level IN ('sedentary', 'moderate', 'active')),
  household_size INTEGER DEFAULT 1,
  has_asthma BOOLEAN DEFAULT FALSE,
  has_allergies BOOLEAN DEFAULT FALSE,
  has_copd BOOLEAN DEFAULT FALSE,
  has_arthritis BOOLEAN DEFAULT FALSE,
  has_migraines BOOLEAN DEFAULT FALSE,
  has_skin_sensitivity BOOLEAN DEFAULT FALSE,
  has_sleep_issues BOOLEAN DEFAULT FALSE,
  happy_number INTEGER DEFAULT NULL,
  health_penalty NUMERIC(5,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

CREATE TABLE IF NOT EXISTS public.system_specs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  airflow_cfm NUMERIC(8,2) DEFAULT NULL,
  static_pressure_inwc NUMERIC(6,3) DEFAULT NULL,
  supply_air_temp NUMERIC(5,1) DEFAULT NULL,
  return_air_temp NUMERIC(5,1) DEFAULT NULL,
  supply_humidity NUMERIC(5,1) DEFAULT NULL,
  return_humidity NUMERIC(5,1) DEFAULT NULL,
  system_age_years INTEGER DEFAULT NULL,
  filter_type TEXT DEFAULT NULL,
  seer2_rating NUMERIC(4,1) DEFAULT NULL,
  hspf2_rating NUMERIC(4,1) DEFAULT NULL,
  afue_rating NUMERIC(5,1) DEFAULT NULL,
  tonnage NUMERIC(3,1) DEFAULT NULL,
  system_type TEXT DEFAULT NULL,
  brand TEXT DEFAULT NULL,
  model TEXT DEFAULT NULL,
  data_source TEXT DEFAULT 'manual' CHECK (data_source IN ('manual', 'shelly', 'api')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

CREATE TABLE IF NOT EXISTS public.telemetry_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  indoor_temp NUMERIC(5,1) DEFAULT NULL,
  outdoor_temp NUMERIC(5,1) DEFAULT NULL,
  indoor_humidity NUMERIC(5,1) DEFAULT NULL,
  outdoor_humidity NUMERIC(5,1) DEFAULT NULL,
  supply_temp NUMERIC(5,1) DEFAULT NULL,
  return_temp NUMERIC(5,1) DEFAULT NULL,
  static_pressure NUMERIC(6,3) DEFAULT NULL,
  power_watts NUMERIC(10,2) DEFAULT NULL,
  voltage NUMERIC(6,2) DEFAULT NULL,
  current_amps NUMERIC(6,2) DEFAULT NULL,
  power_factor NUMERIC(4,3) DEFAULT NULL,
  kwh_today NUMERIC(10,4) DEFAULT NULL,
  enthalpy_supply NUMERIC(8,3) DEFAULT NULL,
  enthalpy_return NUMERIC(8,3) DEFAULT NULL,
  sensible_heat_btu NUMERIC(12,2) DEFAULT NULL,
  latent_heat_btu NUMERIC(12,2) DEFAULT NULL,
  total_capacity_btu NUMERIC(12,2) DEFAULT NULL,
  shr NUMERIC(4,3) DEFAULT NULL,
  operating_efficiency NUMERIC(5,2) DEFAULT NULL,
  data_source TEXT DEFAULT 'manual' CHECK (data_source IN ('manual', 'shelly', 'api')),
  INDEX (user_id, timestamp DESC)
);

CREATE TABLE IF NOT EXISTS public.loyalty_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('earn', 'spend', 'bonus', 'referral', 'service', 'milestone')),
  description TEXT DEFAULT NULL,
  reference_id TEXT DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  push_notifications BOOLEAN DEFAULT TRUE,
  email_alerts BOOLEAN DEFAULT TRUE,
  sms_alerts BOOLEAN DEFAULT FALSE,
  share_data_for_research BOOLEAN DEFAULT FALSE,
  allow_marketing BOOLEAN DEFAULT TRUE,
  theme TEXT DEFAULT 'dark' CHECK (theme IN ('light', 'dark', 'system')),
  temperature_unit TEXT DEFAULT 'fahrenheit' CHECK (temperature_unit IN ('fahrenheit', 'celsius')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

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
