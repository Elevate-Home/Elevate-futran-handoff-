-- 032_hcp_writeback_queue.sql
-- Phase 6A.1 — Write-back queue for outbound HCP operations.
--
-- Scope contract (re-stated from the Phase 6 plan):
--
--   Phase 6 ships the table, the enqueueHcpWriteback() server action,
--   and an admin-only queue viewer. The worker that actually POSTs
--   to HCP stays stubbed. Rows accumulate with status = 'pending'
--   and only transition state when the Phase 7 worker turns on.
--
--   This means: admins clicking "Push note to HCP" in the customer
--   drawer today will enqueue a row that sits in 'pending' until
--   Phase 7. This is intentional and the queue viewer surfaces a
--   banner to that effect. No HCP HTTP calls are fired from Phase 6.
--
-- Health-profile sentinel:
--   Server-side, enqueueHcpWriteback() rejects any payload whose
--   JSONB contains a key matching the EHA-private health schema.
--   Enforced in TypeScript — never reached at the DB layer — so
--   that a coding mistake never leaks PHI back into HCP.
--
-- RLS: service-role only via default-deny (see 028 header).

CREATE TABLE IF NOT EXISTS public.hcp_writeback_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Constrained vocabulary of supported outbound operations.
  -- Everything not in this list is rejected by the server action
  -- before it reaches Postgres.
  kind TEXT NOT NULL CHECK (kind IN (
    'job.note',           -- append a note to an existing job
    'job.create',         -- create a new job on a customer
    'customer.note',      -- append a note to the customer record
    'customer.tag.add',   -- add a tag to a customer
    'customer.tag.remove' -- remove a tag from a customer
  )),

  -- Target identifiers. customer is always populated; job only for
  -- job.note. We don't FK into hcp_customers because a writeback
  -- can be enqueued before the mirror has been hydrated (e.g. a
  -- job.create that will itself generate a new hcp_id).
  target_hcp_customer_id TEXT,
  target_hcp_job_id TEXT,

  -- Kind-specific payload. Shape is validated in TypeScript:
  --   job.note          : { text: string, author_employee_id?: string }
  --   job.create        : { job_type: string, description?: string,
  --                         scheduled_start?: string, notes?: string }
  --   customer.note     : { text: string, author_employee_id?: string }
  --   customer.tag.add  : { tag: string }
  --   customer.tag.remove: { tag: string }
  payload JSONB NOT NULL,

  -- Lifecycle states, ordered semantically:
  --   pending     → freshly enqueued, awaiting worker pickup
  --   in_flight   → worker has claimed the row and is making the
  --                 HCP call (future P7 state; P6 never sets this)
  --   completed   → HCP call succeeded
  --   failed      → HCP call failed after max attempts
  --   cancelled   → admin cancelled via the queue viewer (P6.5+)
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_flight', 'completed', 'failed', 'cancelled')),

  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  last_attempt_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,

  -- Full HCP response of the last attempt — stored for debugging
  -- and audit, especially for job.create where we need the newly
  -- minted hcp_job_id to refresh the mirror.
  hcp_response JSONB,

  enqueued_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  enqueued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Worker will pull (status, enqueued_at) to claim the oldest pending.
CREATE INDEX IF NOT EXISTS idx_writeback_status_enqueued
  ON public.hcp_writeback_queue (status, enqueued_at);

-- Queue viewer filters by target customer when the admin drills
-- into a specific customer's writeback history.
CREATE INDEX IF NOT EXISTS idx_writeback_customer
  ON public.hcp_writeback_queue (target_hcp_customer_id);

ALTER TABLE public.hcp_writeback_queue ENABLE ROW LEVEL SECURITY;
