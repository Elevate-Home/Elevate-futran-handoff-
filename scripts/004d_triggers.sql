-- Schema expansion part 4: Auto-update triggers

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_comfort_profiles_updated_at ON public.comfort_profiles;
CREATE TRIGGER update_comfort_profiles_updated_at
  BEFORE UPDATE ON public.comfort_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_system_specs_updated_at ON public.system_specs;
CREATE TRIGGER update_system_specs_updated_at
  BEFORE UPDATE ON public.system_specs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_user_preferences_updated_at ON public.user_preferences;
CREATE TRIGGER update_user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_service_appointments_updated_at ON public.service_appointments;
CREATE TRIGGER update_service_appointments_updated_at
  BEFORE UPDATE ON public.service_appointments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
