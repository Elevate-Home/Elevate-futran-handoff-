-- 019_coupons.sql
-- Phase 3: Coupons & Promotions tables.
--
-- Tables:
--   * coupons               Offer definitions. One row per campaign.
--   * coupon_redemptions    Ledger of every time a code was applied.
--   * coupon_audit          Admin change history (Product > History tab).
--
-- Discount model:
--   discount_type in ('percent','flat','free_service')
--     percent       -> discount_value stored as basis points (1500 = 15%)
--                      so we avoid float; UI displays /100.
--     flat          -> discount_value stored as cents.
--     free_service  -> discount_value ignored; display text describes.
--   discount_display_text is the human-friendly string shown in the
--   coupon card UI (e.g. "$49 (Reg. $129)"). Admin edits this directly
--   so copywriting flexibility doesn't fight the math model.
--
-- Targeting:
--   is_exclusive        Legacy flag: true = members-only card, hidden
--                       from free users. Maps 1:1 to the existing
--                       Coupon.isExclusive field on the customer page.
--   applies_to          'all' | 'products' | 'categories'
--   product_ids[]       Populated when applies_to = 'products'.
--   category_filters[]  Populated when applies_to = 'categories'.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- coupons
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.coupons (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Identity
  code                      TEXT NOT NULL UNIQUE,
  title                     TEXT NOT NULL,
  description               TEXT NOT NULL DEFAULT '',

  -- Discount math
  discount_type             TEXT NOT NULL DEFAULT 'percent'
                              CHECK (discount_type IN ('percent','flat','free_service')),
  discount_value            INTEGER NOT NULL DEFAULT 0
                              CHECK (discount_value >= 0),
  discount_display_text     TEXT NOT NULL DEFAULT '',

  -- Lifecycle
  starts_at                 TIMESTAMPTZ,
  expires_at                TIMESTAMPTZ,
  is_active                 BOOLEAN NOT NULL DEFAULT TRUE,

  -- Targeting
  is_exclusive              BOOLEAN NOT NULL DEFAULT FALSE,
  applies_to                TEXT NOT NULL DEFAULT 'all'
                              CHECK (applies_to IN ('all','products','categories')),
  product_ids               UUID[] NOT NULL DEFAULT '{}',
  category_filters          TEXT[] NOT NULL DEFAULT '{}',

  -- Rules
  min_subtotal_cents        INTEGER NOT NULL DEFAULT 0 CHECK (min_subtotal_cents >= 0),
  max_uses_total            INTEGER CHECK (max_uses_total IS NULL OR max_uses_total > 0),
  max_uses_per_user         INTEGER CHECK (max_uses_per_user IS NULL OR max_uses_per_user > 0),
  stackable                 BOOLEAN NOT NULL DEFAULT FALSE,

  -- Notes
  internal_notes            TEXT NOT NULL DEFAULT '',

  -- Provenance
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by                UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_by                UUID REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS coupons_is_active_idx
  ON public.coupons (is_active);

CREATE INDEX IF NOT EXISTS coupons_expires_at_idx
  ON public.coupons (expires_at);

CREATE INDEX IF NOT EXISTS coupons_code_lower_idx
  ON public.coupons ((lower(code)));

-- Trigger: auto-update updated_at
CREATE OR REPLACE FUNCTION public.coupons_touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS coupons_touch_updated_at ON public.coupons;
CREATE TRIGGER coupons_touch_updated_at
  BEFORE UPDATE ON public.coupons
  FOR EACH ROW EXECUTE FUNCTION public.coupons_touch_updated_at();

-- ---------------------------------------------------------------------------
-- coupon_redemptions
-- ---------------------------------------------------------------------------
-- Records every successful redemption so the Usage tab can show a
-- timeline + totals. `order_ref` is a free-form string (preorder id,
-- hcp invoice id, etc.) so we can thread Phase 3 coupons through to
-- Phase 2/future Stripe integration without schema churn.
CREATE TABLE IF NOT EXISTS public.coupon_redemptions (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id               UUID NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  user_id                 UUID REFERENCES public.users(id) ON DELETE SET NULL,
  order_ref               TEXT,
  discount_applied_cents  INTEGER NOT NULL DEFAULT 0 CHECK (discount_applied_cents >= 0),
  metadata                JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS coupon_redemptions_coupon_idx
  ON public.coupon_redemptions (coupon_id, created_at DESC);

CREATE INDEX IF NOT EXISTS coupon_redemptions_user_idx
  ON public.coupon_redemptions (user_id);

-- ---------------------------------------------------------------------------
-- coupon_audit
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.coupon_audit (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id       UUID REFERENCES public.coupons(id) ON DELETE SET NULL,
  actor_user_id   UUID REFERENCES public.users(id) ON DELETE SET NULL,
  action          TEXT NOT NULL,
  changes         JSONB NOT NULL DEFAULT '{}'::jsonb,
  note            TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS coupon_audit_coupon_idx
  ON public.coupon_audit (coupon_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.coupons              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_redemptions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_audit         ENABLE ROW LEVEL SECURITY;

-- Public read of active, non-expired coupons.
--
-- NOTE on tier-gated exposure: this policy shows exclusive coupons to
-- everyone including anon. The customer page hides them from free users
-- client-side (see coupons-page.tsx filter by `is_exclusive` vs tier).
-- That matches the existing UX — the page already advertises the
-- existence of member-only deals to free users as an upsell. If we ever
-- need to truly hide the existence of a coupon from anon, add a separate
-- `requires_authenticated` column and tighten this policy.
DROP POLICY IF EXISTS coupons_public_read_active ON public.coupons;
CREATE POLICY coupons_public_read_active
  ON public.coupons
  FOR SELECT
  USING (
    is_active = TRUE
    AND (expires_at IS NULL OR expires_at > NOW())
    AND (starts_at  IS NULL OR starts_at  <= NOW())
  );

-- Users can see their own redemptions (future "my coupons used" view).
-- Admins read everything via service role, which bypasses RLS.
DROP POLICY IF EXISTS coupon_redemptions_own_read ON public.coupon_redemptions;
CREATE POLICY coupon_redemptions_own_read
  ON public.coupon_redemptions
  FOR SELECT
  USING (user_id = auth.uid());

-- coupon_audit has no public policy (service-role only).
