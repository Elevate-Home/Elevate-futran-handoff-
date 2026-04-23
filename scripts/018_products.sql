-- 018_products.sql
-- Phase 3: IAQ Store catalog tables.
--
-- Three tables:
--   * products              One SKU per row (no variants per plan scope).
--   * product_images        Gallery. products.image_url is the hero; this
--                           table is for the 2nd..Nth images shown in the
--                           detail drawer's Images tab.
--   * product_audit         Who changed what, when. Written by server
--                           actions (admin-products.ts) after every
--                           mutation so the Product > History tab can
--                           render a timeline.
--
-- Idempotent: safe to re-run.
--
-- NOTE on RLS:
-- Phase 3 exposes products read-only to anon/authenticated (customers
-- need to browse the Store). Writes are gated server-side via service
-- role in admin-products.ts, so no INSERT/UPDATE/DELETE policy is
-- granted to anon or authenticated.

-- ---------------------------------------------------------------------------
-- products
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Identity
  slug                      TEXT NOT NULL UNIQUE,
  name                      TEXT NOT NULL,
  sku                       TEXT UNIQUE,

  -- Copy
  short_description         TEXT NOT NULL DEFAULT '',
  long_description          TEXT NOT NULL DEFAULT '',

  -- Pricing (cents to avoid float drift; matches how preorders store $)
  price_cents               INTEGER NOT NULL CHECK (price_cents >= 0),
  compare_at_price_cents    INTEGER CHECK (compare_at_price_cents >= 0),

  -- Categorization (kept open-ended text; front-end limits to known values)
  category                  TEXT NOT NULL DEFAULT 'filter'
                              CHECK (category IN (
                                'filter', 'purifier', 'humidifier',
                                'monitor', 'uv-light', 'other'
                              )),

  -- Inventory
  inventory_count           INTEGER NOT NULL DEFAULT 0
                              CHECK (inventory_count >= 0),
  low_stock_threshold       INTEGER NOT NULL DEFAULT 5
                              CHECK (low_stock_threshold >= 0),
  track_inventory           BOOLEAN NOT NULL DEFAULT TRUE,

  -- Hero image URL (gallery lives in product_images). Kept as a simple
  -- text column because the user chose to paste image URLs rather than
  -- integrate Blob storage.
  image_url                 TEXT,

  -- Display / access
  is_premium                BOOLEAN NOT NULL DEFAULT FALSE,
  is_active                 BOOLEAN NOT NULL DEFAULT TRUE,

  -- Merchandising knobs surfaced in the Merchandising tab
  display_order             INTEGER NOT NULL DEFAULT 0,
  is_featured               BOOLEAN NOT NULL DEFAULT FALSE,
  badge_text                TEXT,
  badge_color               TEXT DEFAULT 'green',

  -- SEO tab
  seo_title                 TEXT,
  seo_description           TEXT,
  seo_keywords              TEXT[] NOT NULL DEFAULT '{}',

  -- Notes tabs (internal_notes is admin-only; public_notes would show
  -- to customers if we ever surface them — reserved, unused for now)
  internal_notes            TEXT NOT NULL DEFAULT '',
  public_notes              TEXT NOT NULL DEFAULT '',

  -- Provenance
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by                UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_by                UUID REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS products_is_active_idx
  ON public.products (is_active);

CREATE INDEX IF NOT EXISTS products_category_idx
  ON public.products (category);

CREATE INDEX IF NOT EXISTS products_display_order_idx
  ON public.products (display_order);

-- Trigger: keep updated_at fresh without relying on the client.
CREATE OR REPLACE FUNCTION public.products_touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS products_touch_updated_at ON public.products;
CREATE TRIGGER products_touch_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.products_touch_updated_at();

-- ---------------------------------------------------------------------------
-- product_images
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_images (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id          UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  url                 TEXT NOT NULL,
  alt_text            TEXT NOT NULL DEFAULT '',
  display_order       INTEGER NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS product_images_product_id_idx
  ON public.product_images (product_id, display_order);

-- ---------------------------------------------------------------------------
-- product_audit
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_audit (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id          UUID REFERENCES public.products(id) ON DELETE SET NULL,
  actor_user_id       UUID REFERENCES public.users(id) ON DELETE SET NULL,
  action              TEXT NOT NULL,
  changes             JSONB NOT NULL DEFAULT '{}'::jsonb,
  note                TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS product_audit_product_idx
  ON public.product_audit (product_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.products          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_audit     ENABLE ROW LEVEL SECURITY;

-- Public read for active products (browse the Store without auth).
-- Inactive/draft products are invisible to everyone except service role.
DROP POLICY IF EXISTS products_public_read_active ON public.products;
CREATE POLICY products_public_read_active
  ON public.products
  FOR SELECT
  USING (is_active = TRUE);

-- Public read for gallery images of *active* products only. The join to
-- products ensures a draft product's images don't leak even if someone
-- knows the product_id.
DROP POLICY IF EXISTS product_images_public_read_active ON public.product_images;
CREATE POLICY product_images_public_read_active
  ON public.product_images
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_images.product_id
        AND p.is_active = TRUE
    )
  );

-- product_audit has no public policy. Only service role reads it (via
-- admin server actions), which bypasses RLS. This keeps the audit trail
-- out of any client-side query by default.
