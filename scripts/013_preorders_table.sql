-- ============================================================
-- Preorders table: source of truth for $49 VIP reservations.
--
-- Architecture:
--   1. Client submits VIP reservation form
--   2. Next.js server action validates + inserts a row here
--      (using service role, bypassing RLS)
--   3. Supabase Database Webhook on preorders INSERT fires
--      and POSTs the row to a Zapier "Catch Hook" URL
--   4. Zapier creates the HCP customer (tagged "Elevate Home
--      Preorder"), creates the $49 invoice, sends it, and
--      PATCHes this row with hcp_customer_id / hcp_invoice_id
--
-- RLS posture:
--   - No anon access at all. The service role writes; the
--     admin console reads via a server action that uses the
--     service role. Nothing touches this table from the
--     browser directly.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.preorders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Link back to the auth user that was created for this preorder.
  -- Nullable because the server action may fail to look up the
  -- freshly-created user fast enough, and we never want that to
  -- block lead capture.
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,

  -- Contact + service address captured from the reservation form.
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT,
  zip TEXT,

  -- Money. Stored as integer cents to avoid floating-point drift.
  amount_cents INTEGER NOT NULL DEFAULT 4900,

  -- Lifecycle. Zapier or a future payment webhook flips 'pending'
  -- -> 'paid' on successful charge; admin may flip 'refunded' or
  -- 'cancelled' manually.
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'invoiced', 'paid', 'refunded', 'cancelled')),

  -- Where the lead originated. Lets us split reporting between
  -- cold preorders from the auth landing vs in-app upgrades from
  -- free-tier users. Zapier can also switch on this if the two
  -- flows ever need different HCP tags.
  source TEXT NOT NULL DEFAULT 'preorder_funnel'
    CHECK (source IN ('preorder_funnel', 'in_app_upgrade')),

  -- HCP bookkeeping. Populated by the Zap after invoice creation.
  hcp_customer_id TEXT,
  hcp_invoice_id TEXT,

  -- Free-form staging for anything the Zap or future integrations
  -- want to attach without a schema change (raw HCP responses,
  -- webhook delivery receipts, etc.).
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_preorders_email ON public.preorders (lower(email));
CREATE INDEX IF NOT EXISTS idx_preorders_status ON public.preorders (status);
CREATE INDEX IF NOT EXISTS idx_preorders_created_at ON public.preorders (created_at DESC);

-- Keep updated_at fresh on every row update. Reuses the generic
-- trigger function if one already exists (the project installs it
-- in migration 004d), otherwise defines it here.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_preorders_updated_at ON public.preorders;
CREATE TRIGGER trg_preorders_updated_at
  BEFORE UPDATE ON public.preorders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Lock the table down. Service role bypasses RLS automatically,
-- so enabling RLS with no anon/authenticated policies effectively
-- blocks every browser-side client.
ALTER TABLE public.preorders ENABLE ROW LEVEL SECURITY;

-- Explicit deny: make it impossible for a future dev to expose
-- preorders by accidentally pointing an authenticated client at
-- this table. If someone ever needs user-scoped reads later, add
-- a narrow SELECT policy then.
DROP POLICY IF EXISTS "preorders_no_public_access" ON public.preorders;
CREATE POLICY "preorders_no_public_access" ON public.preorders
  FOR ALL TO authenticated, anon
  USING (FALSE)
  WITH CHECK (FALSE);
