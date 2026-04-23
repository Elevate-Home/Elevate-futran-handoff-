-- 021_content_blocks.sql
-- Phase 4: Content Manager schema.
--
-- Tables:
--   * content_blocks         Generic CMS row keyed by (type, slug).
--                            payload jsonb carries per-type fields so
--                            we don't fan out into 5 narrow tables.
--   * content_block_audit    Who changed what, when. Written by the
--                            server actions in admin-content.ts after
--                            every mutation so the History tab of the
--                            admin drawer can render a timeline.
--
-- Scheduled publishing:
--   status        'draft' | 'scheduled' | 'live' | 'archived'
--                 The admin UI normalizes scheduled → live via
--                 publish_at timestamps; we don't run a cron for
--                 state flips (the public-read predicate below
--                 already enforces the window at query time).
--   publish_at    Earliest moment a 'live' row is allowed to render.
--   unpublish_at  Moment a 'live' row stops rendering.
--
-- Targeting:
--   target_tier   'all' | 'free' | 'paid'
--                 **Phase 4 public-read RLS only exposes 'all'.**
--                 'free' and 'paid' rows are fully authored and
--                 rendered in the admin preview via a service-role
--                 server action, but clients cannot read them via
--                 RLS until Phase 5 introduces the tier-aware
--                 delivery layer. This is deliberate: fail-closed
--                 is safer than leaking a paid-only promo.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- content_blocks
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.content_blocks (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Identity
  type                TEXT NOT NULL
                        CHECK (type IN (
                          'promo_card', 'banner', 'faq',
                          'ai_snippet', 'testimonial'
                        )),
  slug                TEXT NOT NULL,
  title               TEXT NOT NULL DEFAULT '',

  -- Payload carries per-type fields. Shape documented in
  -- lib/admin/content-types.ts and enforced by the admin UI.
  payload             JSONB NOT NULL DEFAULT '{}'::jsonb,

  -- Lifecycle
  status              TEXT NOT NULL DEFAULT 'draft'
                        CHECK (status IN ('draft', 'scheduled', 'live', 'archived')),
  publish_at          TIMESTAMPTZ,
  unpublish_at        TIMESTAMPTZ,

  -- Targeting
  target_tier         TEXT NOT NULL DEFAULT 'all'
                        CHECK (target_tier IN ('all', 'free', 'paid')),

  -- Merchandising
  display_order       INTEGER NOT NULL DEFAULT 0,

  -- Notes
  internal_notes      TEXT NOT NULL DEFAULT '',

  -- Soft-delete (audit-preserving)
  deleted_at          TIMESTAMPTZ,

  -- Provenance
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by          UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_by          UUID REFERENCES public.users(id) ON DELETE SET NULL,

  -- Unique per (type, slug) so a promo_card "spring-tuneup" does not
  -- clash with a banner of the same slug.
  UNIQUE (type, slug)
);

CREATE INDEX IF NOT EXISTS content_blocks_status_idx
  ON public.content_blocks (status);

CREATE INDEX IF NOT EXISTS content_blocks_type_idx
  ON public.content_blocks (type);

CREATE INDEX IF NOT EXISTS content_blocks_publish_window_idx
  ON public.content_blocks (publish_at, unpublish_at);

-- Touch trigger: keep updated_at fresh server-side. Matches the
-- pattern used by products/coupons in Phase 3.
CREATE OR REPLACE FUNCTION public.content_blocks_touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS content_blocks_touch_updated_at ON public.content_blocks;
CREATE TRIGGER content_blocks_touch_updated_at
  BEFORE UPDATE ON public.content_blocks
  FOR EACH ROW EXECUTE FUNCTION public.content_blocks_touch_updated_at();

-- ---------------------------------------------------------------------------
-- content_block_audit
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.content_block_audit (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  block_id          UUID REFERENCES public.content_blocks(id) ON DELETE SET NULL,
  actor_user_id     UUID REFERENCES public.users(id) ON DELETE SET NULL,
  action            TEXT NOT NULL,
  changes           JSONB NOT NULL DEFAULT '{}'::jsonb,
  note              TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS content_block_audit_block_idx
  ON public.content_block_audit (block_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.content_blocks        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_block_audit   ENABLE ROW LEVEL SECURITY;

-- Phase 4 public-read policy — deliberately restrictive.
--
-- Rules:
--   * Must be 'live'.
--   * Must not be soft-deleted.
--   * Must fall inside the publish window (NULL treated as open-ended).
--   * Must be target_tier = 'all'.
--
-- Tier-gated delivery (free/paid) is intentionally deferred to
-- Phase 5. Until then, free/paid rows are visible ONLY through
-- service-role server actions (admin preview, scheduled-fetch
-- helpers that run with elevated trust).
DROP POLICY IF EXISTS content_blocks_public_read_all_tier ON public.content_blocks;
CREATE POLICY content_blocks_public_read_all_tier
  ON public.content_blocks
  FOR SELECT
  USING (
    status = 'live'
    AND deleted_at IS NULL
    AND (publish_at   IS NULL OR publish_at   <= NOW())
    AND (unpublish_at IS NULL OR unpublish_at >  NOW())
    AND target_tier = 'all'
  );

-- content_block_audit has no public policy. Service-role-only reads
-- keep the audit trail off the wire for every non-admin client.
