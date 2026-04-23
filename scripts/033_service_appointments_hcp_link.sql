-- 033_service_appointments_hcp_link.sql
--
-- Endphase-final, Task 1: make "Schedule a Visit" actually reach HCP.
--
-- The symptom: a consumer taps Schedule → fills the form → the form
-- action inserts into public.service_appointments and stops. Nothing
-- ever enqueues an hcp_writeback_queue row, so ops/dispatch never
-- sees the request in HCP. The consumer sees "request submitted" and
-- nothing happens.
--
-- Root cause is half-missing plumbing, not a missing system:
--   - We already have lib/hcp/writeback.ts (enqueue + worker + retries)
--   - We already have scripts/032_hcp_writeback_queue.sql (the queue)
--   - We already have lib/hcp/preorder-match.ts (user -> HCP customer
--     resolution for paid preorders)
-- The Schedule path simply never called enqueueHcpWriteback().
--
-- This migration adds two link columns to service_appointments so
-- the rewired createAppointment() action can:
--   1) Record which HCP writeback row it enqueued (for retry/audit).
--   2) Record the HCP job id once the worker succeeds.
-- Both are nullable because they populate asynchronously; the
-- appointment row MUST be persisted even when the worker is backed
-- up or the customer hasn't been HCP-matched yet. That last case is
-- the legitimate "we still have a lead, pipeline will retry later"
-- state — we don't want to refuse the user at the form.
--
-- Safe to run multiple times (IF NOT EXISTS on every clause).
-- No data is modified. No constraints tightened.

BEGIN;

-- ---------------------------------------------------------------------
-- 1. Link columns
-- ---------------------------------------------------------------------

ALTER TABLE public.service_appointments
  ADD COLUMN IF NOT EXISTS hcp_writeback_id UUID
    REFERENCES public.hcp_writeback_queue(id)
    ON DELETE SET NULL;

ALTER TABLE public.service_appointments
  ADD COLUMN IF NOT EXISTS hcp_job_id TEXT;

-- Status-of-push column, separate from the appointment's own status
-- (scheduled / cancelled / etc). Mirrors the writeback row so the
-- admin viewer can filter "which service_appointments failed to
-- reach HCP?" without a join.
--
-- Allowed values: 'pending' | 'enqueued' | 'sent' | 'failed' | 'skipped'
--   - pending:  inserted, not yet enqueued (transient — normally < 1s)
--   - enqueued: enqueueHcpWriteback() succeeded, worker hasn't run yet
--   - sent:     worker reported the HCP job was created
--   - failed:   enqueue refused (PHI sentinel, missing hcp_customer_id)
--   - skipped:  user not matched to HCP yet — we kept the row, will
--               retry when the match lands. This is the "paid preorder
--               that hasn't hit the webhook yet" case.
ALTER TABLE public.service_appointments
  ADD COLUMN IF NOT EXISTS hcp_push_status TEXT
    NOT NULL DEFAULT 'pending'
    CHECK (hcp_push_status IN ('pending','enqueued','sent','failed','skipped'));

ALTER TABLE public.service_appointments
  ADD COLUMN IF NOT EXISTS hcp_push_error TEXT;

ALTER TABLE public.service_appointments
  ADD COLUMN IF NOT EXISTS hcp_pushed_at TIMESTAMPTZ;

-- ---------------------------------------------------------------------
-- 2. Indexes — cheap, targeted
-- ---------------------------------------------------------------------

-- Lets the retry cron (to be added in a later phase) efficiently find
-- "skipped" appointments whose user has since been HCP-matched.
CREATE INDEX IF NOT EXISTS idx_service_appointments_push_status
  ON public.service_appointments (hcp_push_status)
  WHERE hcp_push_status IN ('pending','skipped','failed');

-- Join back to hcp_writeback_queue from admin/ops UI.
CREATE INDEX IF NOT EXISTS idx_service_appointments_writeback
  ON public.service_appointments (hcp_writeback_id)
  WHERE hcp_writeback_id IS NOT NULL;

COMMIT;

-- ---------------------------------------------------------------------
-- Verification queries (paste into SQL editor after running):
--
-- -- 1. Columns exist with correct defaults
-- SELECT column_name, data_type, is_nullable, column_default
-- FROM information_schema.columns
-- WHERE table_schema = 'public'
--   AND table_name = 'service_appointments'
--   AND column_name IN (
--     'hcp_writeback_id','hcp_job_id','hcp_push_status',
--     'hcp_push_error','hcp_pushed_at'
--   );
--
-- -- 2. CHECK constraint on hcp_push_status is in place
-- SELECT constraint_name, check_clause
-- FROM information_schema.check_constraints
-- WHERE constraint_schema = 'public'
--   AND constraint_name LIKE '%hcp_push_status%';
--
-- -- 3. Backfill sanity — every existing row should read as 'pending'
-- SELECT hcp_push_status, COUNT(*)
-- FROM public.service_appointments
-- GROUP BY 1;
-- ---------------------------------------------------------------------
