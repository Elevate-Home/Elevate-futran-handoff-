-- 024_admin_controls.sql
-- Phase 5: Admin Controls schema.
--
-- Four tables:
--   * feature_flags        Per-flag on/off + rollout% + audience target.
--                          Public-read for enabled rows so the customer
--                          app can evaluate flags without a server hop.
--   * tier_entitlements    Matrix of (tier, feature_key) -> enabled + limit.
--                          Service-role-only: do NOT expose the full
--                          paid-feature list to anon clients.
--   * app_config           Singleton ops config (maintenance_mode +
--                          generic jsonb). Public-read on the one row
--                          so the customer layout can display a
--                          maintenance banner.
--   * admin_config_audit   Unified audit trail for all three tables
--                          above. Shape matches the other *_audit
--                          tables so the Phase 5 admin_audit_feed
--                          view can UNION ALL it in.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- feature_flags
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.feature_flags (
  key               TEXT PRIMARY KEY,
  label             TEXT NOT NULL DEFAULT '',
  description       TEXT NOT NULL DEFAULT '',
  enabled           BOOLEAN NOT NULL DEFAULT FALSE,
  rollout_percent   INTEGER NOT NULL DEFAULT 100
                      CHECK (rollout_percent BETWEEN 0 AND 100),
  audience          TEXT NOT NULL DEFAULT 'all'
                      CHECK (audience IN ('all', 'paid', 'free', 'internal')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by        UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_by        UUID REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS feature_flags_enabled_idx
  ON public.feature_flags (enabled);

CREATE OR REPLACE FUNCTION public.feature_flags_touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS feature_flags_touch_updated_at ON public.feature_flags;
CREATE TRIGGER feature_flags_touch_updated_at
  BEFORE UPDATE ON public.feature_flags
  FOR EACH ROW EXECUTE FUNCTION public.feature_flags_touch_updated_at();

-- ---------------------------------------------------------------------------
-- tier_entitlements
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tier_entitlements (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tier              TEXT NOT NULL CHECK (tier IN ('free', 'paid')),
  feature_key       TEXT NOT NULL,
  enabled           BOOLEAN NOT NULL DEFAULT FALSE,
  limit_value       INTEGER,
  notes             TEXT NOT NULL DEFAULT '',
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by        UUID REFERENCES public.users(id) ON DELETE SET NULL,

  UNIQUE (tier, feature_key)
);

CREATE INDEX IF NOT EXISTS tier_entitlements_tier_idx
  ON public.tier_entitlements (tier);

CREATE OR REPLACE FUNCTION public.tier_entitlements_touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tier_entitlements_touch_updated_at ON public.tier_entitlements;
CREATE TRIGGER tier_entitlements_touch_updated_at
  BEFORE UPDATE ON public.tier_entitlements
  FOR EACH ROW EXECUTE FUNCTION public.tier_entitlements_touch_updated_at();

-- ---------------------------------------------------------------------------
-- app_config
-- ---------------------------------------------------------------------------
-- Singleton row by convention (id = 'global'). Using TEXT primary key
-- rather than UUID so the singleton constraint is obvious at call
-- sites: `from('app_config').eq('id', 'global')`.
CREATE TABLE IF NOT EXISTS public.app_config (
  id                      TEXT PRIMARY KEY,
  config                  JSONB NOT NULL DEFAULT '{}'::jsonb,
  maintenance_mode        BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_message     TEXT NOT NULL DEFAULT '',
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by              UUID REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE OR REPLACE FUNCTION public.app_config_touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS app_config_touch_updated_at ON public.app_config;
CREATE TRIGGER app_config_touch_updated_at
  BEFORE UPDATE ON public.app_config
  FOR EACH ROW EXECUTE FUNCTION public.app_config_touch_updated_at();

-- ---------------------------------------------------------------------------
-- admin_config_audit
-- ---------------------------------------------------------------------------
-- Unified shape across all three config tables. entity_type values:
--   'feature_flag', 'tier_entitlement', 'app_config', 'admin_setting'
-- entity_id is TEXT (not UUID) because feature_flags.key and
-- app_config.id are both strings.
CREATE TABLE IF NOT EXISTS public.admin_config_audit (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type     TEXT NOT NULL,
  entity_id       TEXT,
  actor_user_id   UUID REFERENCES public.users(id) ON DELETE SET NULL,
  action          TEXT NOT NULL,
  changes         JSONB NOT NULL DEFAULT '{}'::jsonb,
  note            TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS admin_config_audit_entity_idx
  ON public.admin_config_audit (entity_type, entity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS admin_config_audit_created_at_idx
  ON public.admin_config_audit (created_at DESC);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.feature_flags        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tier_entitlements    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_config           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_config_audit   ENABLE ROW LEVEL SECURITY;

-- feature_flags: public SELECT on enabled rows only. Audience filtering
-- happens client-side by comparing user tier to flag.audience.
DROP POLICY IF EXISTS feature_flags_public_read_enabled ON public.feature_flags;
CREATE POLICY feature_flags_public_read_enabled
  ON public.feature_flags
  FOR SELECT
  USING (enabled = TRUE);

-- app_config: public SELECT on the singleton row so the customer
-- layout can read maintenance_mode without the service role.
DROP POLICY IF EXISTS app_config_public_read ON public.app_config;
CREATE POLICY app_config_public_read
  ON public.app_config
  FOR SELECT
  USING (id = 'global');

-- tier_entitlements: service-role only (no anon policy).
-- admin_config_audit: service-role only (no anon policy).
