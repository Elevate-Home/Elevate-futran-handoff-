-- 030_customer_health_profiles.sql
-- Phase 6A.1 — EHA-private customer health / sensitivity profiles.
--
-- PHI-sensitivity warning:
--
-- This table stores information a tech needs BEFORE arriving at a
-- customer's home (COPD + oxygen use, MCS + fragrance sensitivity,
-- pediatric / elderly occupants, etc.). HCP has no structured schema
-- for this. The data lives in EHA alone and must NEVER round-trip
-- into HCP — not via the hcp_writeback_queue, not via any future
-- sync path. The writeback queue server action rejects payloads
-- that reference health_profile_id.
--
-- Key choice:
--   We key by preorder_id, NOT hcp_customer_id. Two reasons:
--     1. Re-seeding the HCP mirror (drop + rebuild) must never
--        delete health data. Keying by preorder_id isolates this
--        table from every HCP sync operation.
--     2. Conceptually, a health profile belongs to the EHA
--        customer relationship, which is the preorder row. The
--        hcp_customer_id is an operational pointer into HCP, not
--        the owning entity.
--
-- RLS: service-role only via default-deny (see 028 header).
-- Health data has stricter handling than other mirror rows; the
-- deny-by-default baseline is a second line of defense on top of
-- server-action auth.

CREATE TABLE IF NOT EXISTS public.customer_health_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  preorder_id UUID NOT NULL UNIQUE
    REFERENCES public.preorders(id) ON DELETE CASCADE,

  -- Which of the TS-side health presets this profile started from.
  -- The six presets (asthmatic, allergies, chemical_sensitive, copd,
  -- infant, elderly, plus 'custom' for free-form) live in
  -- lib/health-profile-templates.ts — shipped alongside the Phase 7
  -- editor UI. NULL here means "no template picked yet."
  template_key TEXT,

  -- Detailed conditions as structured JSON. Example shape:
  --   [{ kind: 'copd', stage: 2, oxygen: 'nocturnal' }]
  -- Schema intentionally flexible; the editor UI drives structure.
  conditions JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Environmental sensitivities as free-text tags.
  sensitivities TEXT[] NOT NULL DEFAULT '{}',

  -- Preferred thresholds — used by the tech pre-visit briefing card
  -- and eventually by sensor-driven alerting.
  preferred_humidity_min INTEGER,
  preferred_humidity_max INTEGER,
  preferred_temp_min INTEGER,
  preferred_temp_max INTEGER,
  air_quality_threshold INTEGER,

  notes TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Reuse the canonical trigger function from script 013.
DROP TRIGGER IF EXISTS trg_customer_health_profiles_updated_at
  ON public.customer_health_profiles;
CREATE TRIGGER trg_customer_health_profiles_updated_at
  BEFORE UPDATE ON public.customer_health_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.customer_health_profiles ENABLE ROW LEVEL SECURITY;
