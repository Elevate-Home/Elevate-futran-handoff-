-- Schema expansion part 3: Enable RLS and create policies

ALTER TABLE public.comfort_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_specs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telemetry_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_rebates ENABLE ROW LEVEL SECURITY;

-- comfort_profiles policies
DROP POLICY IF EXISTS "Users can view own comfort_profiles" ON public.comfort_profiles;
CREATE POLICY "Users can view own comfort_profiles"
  ON public.comfort_profiles FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own comfort_profiles" ON public.comfort_profiles;
CREATE POLICY "Users can insert own comfort_profiles"
  ON public.comfort_profiles FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own comfort_profiles" ON public.comfort_profiles;
CREATE POLICY "Users can update own comfort_profiles"
  ON public.comfort_profiles FOR UPDATE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own comfort_profiles" ON public.comfort_profiles;
CREATE POLICY "Users can delete own comfort_profiles"
  ON public.comfort_profiles FOR DELETE
  USING (auth.uid() = user_id);

-- system_specs policies
DROP POLICY IF EXISTS "Users can view own system_specs" ON public.system_specs;
CREATE POLICY "Users can view own system_specs"
  ON public.system_specs FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own system_specs" ON public.system_specs;
CREATE POLICY "Users can insert own system_specs"
  ON public.system_specs FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own system_specs" ON public.system_specs;
CREATE POLICY "Users can update own system_specs"
  ON public.system_specs FOR UPDATE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own system_specs" ON public.system_specs;
CREATE POLICY "Users can delete own system_specs"
  ON public.system_specs FOR DELETE
  USING (auth.uid() = user_id);

-- telemetry_logs policies
DROP POLICY IF EXISTS "Users can view own telemetry_logs" ON public.telemetry_logs;
CREATE POLICY "Users can view own telemetry_logs"
  ON public.telemetry_logs FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own telemetry_logs" ON public.telemetry_logs;
CREATE POLICY "Users can insert own telemetry_logs"
  ON public.telemetry_logs FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- loyalty_ledger policies
DROP POLICY IF EXISTS "Users can view own loyalty_ledger" ON public.loyalty_ledger;
CREATE POLICY "Users can view own loyalty_ledger"
  ON public.loyalty_ledger FOR SELECT
  USING (auth.uid() = user_id);

-- user_preferences policies
DROP POLICY IF EXISTS "Users can view own user_preferences" ON public.user_preferences;
CREATE POLICY "Users can view own user_preferences"
  ON public.user_preferences FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own user_preferences" ON public.user_preferences;
CREATE POLICY "Users can insert own user_preferences"
  ON public.user_preferences FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own user_preferences" ON public.user_preferences;
CREATE POLICY "Users can update own user_preferences"
  ON public.user_preferences FOR UPDATE
  USING (auth.uid() = user_id);

-- service_appointments policies
DROP POLICY IF EXISTS "Users can view own service_appointments" ON public.service_appointments;
CREATE POLICY "Users can view own service_appointments"
  ON public.service_appointments FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own service_appointments" ON public.service_appointments;
CREATE POLICY "Users can insert own service_appointments"
  ON public.service_appointments FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own service_appointments" ON public.service_appointments;
CREATE POLICY "Users can update own service_appointments"
  ON public.service_appointments FOR UPDATE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own service_appointments" ON public.service_appointments;
CREATE POLICY "Users can delete own service_appointments"
  ON public.service_appointments FOR DELETE
  USING (auth.uid() = user_id);

-- saved_rebates policies
DROP POLICY IF EXISTS "Users can view own saved_rebates" ON public.saved_rebates;
CREATE POLICY "Users can view own saved_rebates"
  ON public.saved_rebates FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own saved_rebates" ON public.saved_rebates;
CREATE POLICY "Users can insert own saved_rebates"
  ON public.saved_rebates FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own saved_rebates" ON public.saved_rebates;
CREATE POLICY "Users can delete own saved_rebates"
  ON public.saved_rebates FOR DELETE
  USING (auth.uid() = user_id);
