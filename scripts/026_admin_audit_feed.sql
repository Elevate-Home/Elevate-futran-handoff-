-- 026_admin_audit_feed.sql
-- Phase 5: Unified admin audit feed.
--
-- SCOPE: this file creates a SQL VIEW named admin_audit_feed that
-- UNION ALLs the existing per-domain *_audit tables + preorder_status_history
-- + admin_config_audit into a single read-only feed. The admin Audit Logs
-- section queries this view.
--
-- Why a VIEW (not a table):
--   - Zero retrofit to existing write paths.
--   - Every domain keeps its own optimized audit table.
--   - Adding a new source (Phase 6 HCP sync) is a one-line view update.
--
-- Migration pattern:
--   DROP VIEW IF EXISTS + CREATE VIEW (NOT CREATE OR REPLACE VIEW).
--   Postgres's CREATE OR REPLACE VIEW restricts column list / type
--   changes. Phase 6 will extend this view with more source tables,
--   so drop/recreate is the friendliest long-term idiom.
--
-- Common column shape (every source table is normalized to this):
--   id              UUID          -- domain row id (unique per source)
--   entity_type     TEXT          -- 'product' | 'coupon' | 'content_block'
--                                 -- | 'employee' | 'preorder' | 'config'
--   entity_id       TEXT          -- FK to the domain row, as TEXT so
--                                 -- config rows (string keys) coexist
--                                 -- with UUID-keyed domain rows
--   actor_user_id   UUID          -- who did it (NULL for system actions)
--   action          TEXT          -- verb ('create' | 'update' | etc)
--   changes         JSONB         -- diff / payload describing the change
--   note            TEXT          -- optional human note
--   created_at      TIMESTAMPTZ   -- always the domain table's created_at
--
-- RLS: the underlying tables each enforce their own policies. This view
-- inherits them (Postgres views run with the querying role's perms).
-- All admin_audit_feed reads happen through the service role
-- (admin-audit.ts server actions), which bypasses RLS.
-- Idempotent: safe to re-run.

DROP VIEW IF EXISTS public.admin_audit_feed;

CREATE VIEW public.admin_audit_feed AS
  -- product_audit: Phase 3
  SELECT
    id,
    'product'::text       AS entity_type,
    product_id::text      AS entity_id,
    actor_user_id,
    action,
    changes,
    note,
    created_at
  FROM public.product_audit

  UNION ALL

  -- coupon_audit: Phase 3
  SELECT
    id,
    'coupon'::text        AS entity_type,
    coupon_id::text       AS entity_id,
    actor_user_id,
    action,
    changes,
    note,
    created_at
  FROM public.coupon_audit

  UNION ALL

  -- content_block_audit: Phase 4
  SELECT
    id,
    'content_block'::text AS entity_type,
    block_id::text        AS entity_id,
    actor_user_id,
    action,
    changes,
    note,
    created_at
  FROM public.content_block_audit

  UNION ALL

  -- employee_audit: Phase 4
  SELECT
    id,
    'employee'::text      AS entity_type,
    employee_id::text     AS entity_id,
    actor_user_id,
    action,
    changes,
    note,
    created_at
  FROM public.employee_audit

  UNION ALL

  -- preorder_status_history: Phase 2
  -- Remapped to the common shape:
  --   action   := 'status_change'
  --   changes  := { from: from_status, to: to_status }
  SELECT
    id,
    'preorder'::text      AS entity_type,
    preorder_id::text     AS entity_id,
    actor_user_id,
    'status_change'::text AS action,
    jsonb_build_object('from', from_status, 'to', to_status) AS changes,
    note,
    created_at
  FROM public.preorder_status_history

  UNION ALL

  -- admin_config_audit: Phase 5 (already in the common shape).
  -- entity_type for these rows comes from the write call-site in
  -- admin-config.ts / admin-settings.ts (one of 'feature_flag',
  -- 'tier_entitlement', 'app_config', 'admin_setting').
  SELECT
    id,
    entity_type,
    entity_id,
    actor_user_id,
    action,
    changes,
    note,
    created_at
  FROM public.admin_config_audit;

-- Helpful composite index suggestions (create only if query
-- profiling shows a need; safe to omit on a small audit volume):
--   CREATE INDEX IF NOT EXISTS product_audit_created_at_idx
--     ON public.product_audit (created_at DESC);
--   CREATE INDEX IF NOT EXISTS coupon_audit_created_at_idx
--     ON public.coupon_audit (created_at DESC);
--   CREATE INDEX IF NOT EXISTS content_block_audit_created_at_idx
--     ON public.content_block_audit (created_at DESC);
--   CREATE INDEX IF NOT EXISTS employee_audit_created_at_idx
--     ON public.employee_audit (created_at DESC);
--   CREATE INDEX IF NOT EXISTS preorder_status_history_created_at_idx
--     ON public.preorder_status_history (created_at DESC);
-- admin_config_audit already has a created_at DESC index from 024.
