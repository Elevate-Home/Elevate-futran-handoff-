-- 029_hcp_jobs_mirror.sql
-- Phase 6A.1 — HCP-side job mirror (service visits, estimates, repairs).
--
-- Populated by the same sync layer as hcp_customers. Every row is
-- owned by an hcp_customers row via hcp_customer_id; deleting the
-- customer cascades their jobs.
--
-- Read sides:
--   - Admin customer-detail drawer tabs: Service History + Repairs.
--   - (Phase 7) Tech console job detail.
--
-- RLS: service-role only via default-deny (see 028 header).

CREATE TABLE IF NOT EXISTS public.hcp_jobs (
  hcp_id TEXT PRIMARY KEY,
  hcp_customer_id TEXT NOT NULL
    REFERENCES public.hcp_customers(hcp_id) ON DELETE CASCADE,

  -- HCP status vocabulary — mirrored as free text so future HCP
  -- status additions don't require a migration. The webhook event
  -- type "job.status_changed" writes this column.
  work_status TEXT,        -- 'needs scheduling' | 'scheduled' |
                           -- 'in progress' | 'completed' | 'canceled'

  -- HCP's "job type" label — e.g. "Service Call", "Install",
  -- "Maintenance". Not a hard enum; HCP lets admins define their
  -- own job types per tenant.
  job_type TEXT,
  description TEXT,

  -- Schedule window, if any.
  scheduled_start TIMESTAMPTZ,
  scheduled_end TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,

  -- Assigned techs as returned by HCP — name + id + avatar. Kept as
  -- JSONB because the admin drawer just renders chips; we don't
  -- join these back to our own employees table. (If/when we do,
  -- that's a Phase 7 concern.)
  assigned_employees JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Integer cents to match the same pattern preorders uses.
  total_amount_cents INTEGER,

  -- Technician notes attached to the job in HCP. Our writeback
  -- queue appends to this field (kind = 'job.note'); the webhook
  -- ingestion then re-reads the updated HCP value back into here.
  notes TEXT,

  -- Parts / labor breakdown. Admin Repairs tab filters on
  -- line_items containing any non-labor row with a part number.
  line_items JSONB NOT NULL DEFAULT '[]'::jsonb,

  hcp_created_at TIMESTAMPTZ,
  hcp_updated_at TIMESTAMPTZ,
  mirror_fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  raw JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- Drawer Service History tab fetches all jobs for one customer,
-- sorted by most recently scheduled.
CREATE INDEX IF NOT EXISTS idx_hcp_jobs_customer
  ON public.hcp_jobs (hcp_customer_id);

-- Filters on status for the upcoming tech console schedule view.
CREATE INDEX IF NOT EXISTS idx_hcp_jobs_status
  ON public.hcp_jobs (work_status);

-- Sort key for timeline rendering.
CREATE INDEX IF NOT EXISTS idx_hcp_jobs_scheduled
  ON public.hcp_jobs (scheduled_start DESC);

ALTER TABLE public.hcp_jobs ENABLE ROW LEVEL SECURITY;
