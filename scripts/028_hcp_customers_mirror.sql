-- 028_hcp_customers_mirror.sql
-- Phase 6A.1 — HCP-side customer mirror.
--
-- Scope reminder: EHA is a "curated operational mirror, not a second
-- master CRM." A row exists here only because a preorder row already
-- carries its hcp_customer_id (the Zapier flow set it when the Stripe
-- payment was confirmed). This table stores exactly the HCP-sourced
-- fields we need to render the admin drawer and (in Phase 7) the
-- tech console. HCP remains the source of truth for profile data;
-- nothing written here ever round-trips back into HCP — write-backs
-- flow through public.hcp_writeback_queue (script 032).
--
-- Idempotent: safe to re-run.
--
-- ---------------------------------------------------------------------
-- RLS pattern for Phase 6 (all five new tables):
--
-- Every new Phase 6 table is service-role only. We follow the same
-- convention Phase 5 used for tier_entitlements and admin_config_audit:
-- ENABLE ROW LEVEL SECURITY with zero permissive policies. With RLS
-- on and no allow policies, every non-service-role request returns
-- empty / denied by default. Service-role callers (our server actions
-- and API routes) bypass RLS entirely.
--
-- No explicit deny policy is written because it would be redundant
-- and would diverge from the Phase 5 convention. Every Phase 6 script
-- (028–032) references this header rather than repeating the comment.
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.hcp_customers (
  -- HCP customer id is the authoritative key. preorders.hcp_customer_id
  -- points here. We intentionally do NOT generate our own surrogate
  -- id so look-ups from the preorder row are single-indexed and every
  -- webhook payload's "customer.id" field is directly usable.
  hcp_id TEXT PRIMARY KEY,

  -- Profile fields sourced from HCP. Nullable because HCP allows
  -- partial customers and we mirror whatever it returns.
  first_name TEXT,
  last_name TEXT,
  email TEXT,
  phone TEXT,
  mobile_phone TEXT,

  -- HCP returns addresses as an array (billing, service, etc.). We
  -- preserve shape — never flatten into scalar columns — because the
  -- renderer decides which address is relevant per context.
  addresses JSONB NOT NULL DEFAULT '[]'::jsonb,

  company TEXT,

  -- HCP "customer notes" — distinct from the writeback.customer.note
  -- channel we'll push from EHA. These are whatever HCP already has.
  notes TEXT,

  -- Tags are the mechanism by which the Zap identifies matched
  -- EHA customers ("Elevate Home Preorder"). Every tag HCP returns
  -- is kept here so the UI can surface the full set, not just the
  -- one that matters for match logic.
  tags TEXT[] NOT NULL DEFAULT '{}',

  -- HCP-reported timestamps — compared against incoming webhook
  -- payloads to discard replays / out-of-order deliveries.
  hcp_created_at TIMESTAMPTZ,
  hcp_updated_at TIMESTAMPTZ,

  -- Mirror bookkeeping. fetched_at is wall-clock; stale is flipped
  -- TRUE by the webhook handler when an event arrives but the
  -- re-fetch hasn't completed yet (lets the UI show a subtle
  -- "updating…" indicator without blocking the render).
  mirror_fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  mirror_stale BOOLEAN NOT NULL DEFAULT FALSE,

  -- Full HCP response, forward-compatible for fields we haven't
  -- modeled yet (service agreements, custom fields, preferred
  -- contact method, etc.). Never queried directly — this is
  -- reference, not authority.
  raw JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- Look-up by lowercased email supports the duplicate-profile banner
-- on the customer detail drawer: given a matched customer, find any
-- other HCP profile sharing the email. email is deliberately NOT
-- unique — HCP permits duplicates and we mirror that faithfully.
CREATE INDEX IF NOT EXISTS idx_hcp_customers_email_lower
  ON public.hcp_customers (LOWER(email));

-- Tag filter used by the matched-customer search to segment by
-- operational state ("Active", "Warranty", "Needs Visit", etc.).
CREATE INDEX IF NOT EXISTS idx_hcp_customers_tags
  ON public.hcp_customers USING GIN (tags);

-- Backfill worker sorts by mirror_fetched_at DESC when resuming.
CREATE INDEX IF NOT EXISTS idx_hcp_customers_fetched_at
  ON public.hcp_customers (mirror_fetched_at DESC);

-- Lock the table down (see header).
ALTER TABLE public.hcp_customers ENABLE ROW LEVEL SECURITY;
