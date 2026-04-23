-- ============================================================
-- 016: Admin-only preorder management fields + status history
--
-- Phase 2 of the admin console introduces a full preorder
-- management surface. The existing preorders table (013–015)
-- captures everything needed for lead capture + Stripe payment,
-- but nothing for office operations: who's working the lead,
-- internal notes, install scheduling, tagging, or status history.
--
-- This migration adds those admin columns to `preorders` and
-- introduces a separate `preorder_status_history` table so
-- every status transition is auditable even if the underlying
-- row is edited later.
--
-- Idempotent — safe to re-run.
-- ============================================================

-- -------------------------------------------------------------------
-- 1. preorders: admin-only columns
-- -------------------------------------------------------------------

ALTER TABLE public.preorders
  -- Admin/employee currently working this preorder. Nullable —
  -- fresh leads start unassigned. ON DELETE SET NULL so a removed
  -- employee doesn't orphan their pipeline.
  --
  -- FK targets public.users(id), NOT auth.users(id). Every employee
  -- and admin record already lives in public.users with tier IN
  -- ('employee','admin'), so this keeps the admin UI's JOINs on a
  -- single table and removes the need for service-role access to
  -- auth.users just to render a "who can be assigned" picker.
  -- Referential integrity is still intact because public.users.id
  -- is itself FK'd to auth.users.id by the Supabase profile pattern.
  ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES public.users(id) ON DELETE SET NULL,

  -- Free-form admin notes. Never shown to the customer. Stored
  -- as TEXT (not JSONB) so full-text search / ILIKE works cleanly
  -- for the customer-lookup search bar.
  ADD COLUMN IF NOT EXISTS internal_notes TEXT,

  -- Optional install readiness window. Both bounds nullable —
  -- most preorders won't have a window set until a tech scopes.
  ADD COLUMN IF NOT EXISTS install_target_start TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS install_target_end   TIMESTAMPTZ,

  -- Tag bag. TEXT[] keeps the UI simple (a chip input) without
  -- needing a tags table. Examples: 'hot', 'needs_permit',
  -- 'evergy_rebate_eligible'.
  ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}'::text[];

-- Sanity check on the install window: end >= start when both set.
-- Only enforced if both bounds are populated so we don't reject
-- partial drafts.
ALTER TABLE public.preorders
  DROP CONSTRAINT IF EXISTS preorders_install_window_order;
ALTER TABLE public.preorders
  ADD CONSTRAINT preorders_install_window_order
  CHECK (
    install_target_start IS NULL
    OR install_target_end   IS NULL
    OR install_target_end >= install_target_start
  );

CREATE INDEX IF NOT EXISTS idx_preorders_assigned_to
  ON public.preorders (assigned_to)
  WHERE assigned_to IS NOT NULL;

-- GIN index on tags for fast "has tag X" filtering later.
CREATE INDEX IF NOT EXISTS idx_preorders_tags
  ON public.preorders USING GIN (tags);

-- -------------------------------------------------------------------
-- 2. preorder_status_history: append-only audit log
--
-- Written to by the admin UI on every status change. Never edited,
-- never deleted (even when the underlying preorder is deleted, we
-- let ON DELETE CASCADE wipe history because a deleted preorder
-- is always cancelled/abandoned — keeping orphan history would
-- just pile up).
-- -------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.preorder_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  preorder_id UUID NOT NULL REFERENCES public.preorders(id) ON DELETE CASCADE,

  -- Status at both ends of the transition. from_status may be NULL
  -- for the initial row when a preorder is created manually.
  from_status TEXT,
  to_status   TEXT NOT NULL,

  -- Which admin performed the change. Nullable for system-originated
  -- transitions (e.g. Stripe webhook flipping pending_payment → paid).
  -- Same FK logic as preorders.assigned_to above — points at
  -- public.users(id) so the admin UI can JOIN for actor names
  -- without reaching into auth.users.
  actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,

  -- Optional reason/note captured at transition time.
  note TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_preorder_status_history_preorder
  ON public.preorder_status_history (preorder_id, created_at DESC);

-- Lock the history table down the same way as preorders. Only the
-- service role (admin server actions) can read/write.
ALTER TABLE public.preorder_status_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "preorder_status_history_no_public_access"
  ON public.preorder_status_history;
CREATE POLICY "preorder_status_history_no_public_access"
  ON public.preorder_status_history
  FOR ALL TO authenticated, anon
  USING (FALSE)
  WITH CHECK (FALSE);

-- -------------------------------------------------------------------
-- 3. Trigger: auto-log every status change on preorders
--
-- Captures transitions regardless of source (admin UI, Stripe
-- webhook, Zapier). actor_user_id is resolved from a session-local
-- GUC the admin server actions set before writing; if it isn't set
-- we leave actor NULL and treat the change as system-originated.
-- -------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.preorders_log_status_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  actor UUID;
BEGIN
  -- Only fire when status actually changes. INSERTs also pass here
  -- (OLD is NULL for INSERT triggers) — we log the initial state too.
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  -- Read optional actor id from a runtime config var the admin
  -- server action sets with `select set_config('app.actor_id', ..., true)`.
  -- Falls back to NULL for system writes.
  BEGIN
    actor := NULLIF(current_setting('app.actor_id', true), '')::UUID;
  EXCEPTION WHEN others THEN
    actor := NULL;
  END;

  INSERT INTO public.preorder_status_history (
    preorder_id,
    from_status,
    to_status,
    actor_user_id,
    note
  ) VALUES (
    NEW.id,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.status END,
    NEW.status,
    actor,
    NULL
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_preorders_log_status_change ON public.preorders;
CREATE TRIGGER trg_preorders_log_status_change
  AFTER INSERT OR UPDATE OF status ON public.preorders
  FOR EACH ROW EXECUTE FUNCTION public.preorders_log_status_change();
