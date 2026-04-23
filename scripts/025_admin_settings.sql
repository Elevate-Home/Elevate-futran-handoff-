-- 025_admin_settings.sql
-- Phase 5: Admin Settings schema.
--
-- Singleton-per-key table. Each row stores one named config bundle:
--   * 'branding'      -- site title, logo, primary color, footer blurb
--   * 'support'       -- email, phone, hours, CTA label
--   * 'legal'         -- privacy/terms URLs, cookie banner flag
--   * 'notifications' -- server-side only email notification defaults
--
-- Distinct from app/actions/settings.ts (that file is customer profile
-- settings on public.users). This table is *site-wide* admin config.
--
-- Idempotent: safe to re-run.

CREATE TABLE IF NOT EXISTS public.admin_settings (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key           TEXT NOT NULL UNIQUE,
  value         JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by    UUID REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE OR REPLACE FUNCTION public.admin_settings_touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS admin_settings_touch_updated_at ON public.admin_settings;
CREATE TRIGGER admin_settings_touch_updated_at
  BEFORE UPDATE ON public.admin_settings
  FOR EACH ROW EXECUTE FUNCTION public.admin_settings_touch_updated_at();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
-- Public SELECT for branding / support / legal so the customer app
-- can render them without a server hop. `notifications` is ops-only
-- and stays service-role-only.
ALTER TABLE public.admin_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_settings_public_read_presentational ON public.admin_settings;
CREATE POLICY admin_settings_public_read_presentational
  ON public.admin_settings
  FOR SELECT
  USING (key IN ('branding', 'support', 'legal'));
