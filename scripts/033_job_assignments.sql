-- 033_job_assignments.sql
-- Phase 7.5 — Per-tech job assignment.
--
-- Maps a tech (auth.users.id) to a specific HCP job (hcp_jobs.hcp_id)
-- so the Tech My-Jobs list can scope to "jobs assigned to me" without
-- depending on HCP's own `assigned_employees` JSONB mirror.
--
-- Why not use hcp_jobs.assigned_employees directly?
--   1. That field mirrors HCP's employee roster, which is keyed to
--      HCP user ids — not our auth.users ids. Bridging them reliably
--      requires admin to map each HCP employee to an EHA user, and
--      that mapping doesn't exist today.
--   2. Admins can grant EHA employees tech access *without* those
--      people existing in HCP (e.g. a dispatcher covering an after-
--      hours call). HCP's roster shouldn't gate My Jobs.
--   3. Assignments are an EHA-internal concept. Losing HCP
--      connectivity should not affect who sees what on /tech/my-jobs.
--
-- RLS: service-role only via default-deny. All access goes through
-- server actions gated by withSection("tech"|"customers", …).

CREATE TABLE IF NOT EXISTS public.job_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- HCP job mirror is the source of truth for the job side. Cascade
  -- on delete so dropped hcp_jobs rows don't leave orphaned
  -- assignments pointing at a job that no longer exists.
  hcp_job_id TEXT NOT NULL
    REFERENCES public.hcp_jobs(hcp_id) ON DELETE CASCADE,

  -- The tech is an auth.users row, not an employees row: employees
  -- carry the role template + permissions, but the *identity* a tech
  -- authenticates as is their auth user. Cascading on delete means
  -- deleting an auth user (rare but possible) cleans up assignments
  -- automatically.
  user_id UUID NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,

  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Who made the assignment. Nullable because a future auto-
  -- assignment worker (e.g. HCP dispatcher webhook → EHA mapping)
  -- would legitimately have no human author. SET NULL on delete so
  -- the assignment survives even if the assigning admin's auth row
  -- is later removed.
  assigned_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,

  -- Free-form note for the admin — e.g. "covering for Alex on
  -- vacation". Nullable and bounded so the column doesn't become a
  -- second PHI surface. If it ever grows teeth, move to a proper
  -- assignment-notes table.
  note TEXT CHECK (note IS NULL OR length(note) <= 500),

  -- A tech can only be assigned once per job. This is a data
  -- integrity constraint, not a UI concern; a second assignment
  -- from the UI is just a no-op upsert.
  UNIQUE (hcp_job_id, user_id)
);

-- /tech/my-jobs query path: filter by user_id, join to hcp_jobs,
-- sort by scheduled_start.
CREATE INDEX IF NOT EXISTS idx_job_assignments_user
  ON public.job_assignments (user_id, assigned_at DESC);

-- Admin "who's on this job?" chip on the matched-customer drawer.
CREATE INDEX IF NOT EXISTS idx_job_assignments_job
  ON public.job_assignments (hcp_job_id);

ALTER TABLE public.job_assignments ENABLE ROW LEVEL SECURITY;

-- Default-deny. No policies: only the service-role client used by
-- lib/admin-guard.ts / withSection() can read or write. Mirrors the
-- pattern in scripts/028 (hcp_customers) and scripts/030
-- (customer_health_profiles).
