-- Elevate Watchdog Beta Database Schema
-- Tables: users, comfort_profiles, system_specs

-- 1. Users table (links to Supabase auth, stores tier)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  phone TEXT,
  address TEXT,
  tier TEXT NOT NULL DEFAULT 'free' CHECK (tier IN ('free', 'paid')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Comfort Profiles table (Human Engine data)
CREATE TABLE IF NOT EXISTS public.comfort_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  preferred_temp NUMERIC(4,1), -- e.g., 72.0
  preferred_humidity NUMERIC(4,1), -- e.g., 45.0
  age_group TEXT CHECK (age_group IN ('under-18', '18-35', '36-55', '56-70', 'over-70')),
  activity_level TEXT CHECK (activity_level IN ('sedentary', 'moderate', 'active')),
  health_flags TEXT[], -- Array: ['asthma', 'allergies', 'copd', 'elderly', 'infants']
  happy_number INTEGER, -- Calculated comfort fingerprint 0-100
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

-- 3. System Specs table (Mechanical Engine data)
CREATE TABLE IF NOT EXISTS public.system_specs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  cfm NUMERIC(6,1), -- Airflow rate
  supply_temp NUMERIC(5,1), -- Supply air temperature
  return_temp NUMERIC(5,1), -- Return air temperature
  supply_humidity NUMERIC(4,1), -- Supply humidity %
  return_humidity NUMERIC(4,1), -- Return humidity %
  static_pressure NUMERIC(4,2), -- Static pressure in inches WC
  system_type TEXT CHECK (system_type IN ('central-ac', 'heat-pump', 'furnace-ac', 'mini-split', 'geothermal')),
  system_age INTEGER, -- Years
  seer2 NUMERIC(4,1), -- SEER2 rating
  hspf2 NUMERIC(4,1), -- HSPF2 rating
  afue NUMERIC(5,1), -- AFUE percentage
  filter_type TEXT CHECK (filter_type IN ('fiberglass', 'pleated', 'merv-8', 'merv-11', 'merv-13', 'hepa')),
  tonnage NUMERIC(3,1), -- System tonnage
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

-- Enable Row Level Security
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comfort_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_specs ENABLE ROW LEVEL SECURITY;

-- RLS Policies for users table
-- Users can read their own data
CREATE POLICY "users_select_own" ON public.users 
  FOR SELECT USING (true); -- Allow read for now (admin needs to see all)

-- Allow insert (for lead capture)
CREATE POLICY "users_insert" ON public.users 
  FOR INSERT WITH CHECK (true);

-- Allow update (for admin tier toggle)
CREATE POLICY "users_update" ON public.users 
  FOR UPDATE USING (true);

-- RLS Policies for comfort_profiles
CREATE POLICY "comfort_profiles_select" ON public.comfort_profiles 
  FOR SELECT USING (true);

CREATE POLICY "comfort_profiles_insert" ON public.comfort_profiles 
  FOR INSERT WITH CHECK (true);

CREATE POLICY "comfort_profiles_update" ON public.comfort_profiles 
  FOR UPDATE USING (true);

-- RLS Policies for system_specs
CREATE POLICY "system_specs_select" ON public.system_specs 
  FOR SELECT USING (true);

CREATE POLICY "system_specs_insert" ON public.system_specs 
  FOR INSERT WITH CHECK (true);

CREATE POLICY "system_specs_update" ON public.system_specs 
  FOR UPDATE USING (true);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_users_email ON public.users(email);
CREATE INDEX IF NOT EXISTS idx_users_tier ON public.users(tier);
CREATE INDEX IF NOT EXISTS idx_comfort_profiles_user_id ON public.comfort_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_system_specs_user_id ON public.system_specs(user_id);

-- Updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Apply updated_at triggers
DROP TRIGGER IF EXISTS update_users_updated_at ON public.users;
CREATE TRIGGER update_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_comfort_profiles_updated_at ON public.comfort_profiles;
CREATE TRIGGER update_comfort_profiles_updated_at
  BEFORE UPDATE ON public.comfort_profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_system_specs_updated_at ON public.system_specs;
CREATE TRIGGER update_system_specs_updated_at
  BEFORE UPDATE ON public.system_specs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
