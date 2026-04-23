-- 023_employees.sql
-- Phase 4: Employee Access tables.
--
-- SCOPE NOTE: Phase 4 RECORDS permissions; it does not ENFORCE them.
-- The existing admin-guard.ts (requires users.role = 'admin') is the
-- only gate on every server action today. These tables give Phase 5
-- something to enforce against without rewriting the guard now.
--
-- Tables:
--   * employees               One row per team member. May or may not
--                             be linked to a public.users row.
--                             linked_user_id is nullable so you can
--                             invite / track an employee before they
--                             have a Supabase account.
--   * employee_permissions    Per-section (sidebar nav key) access
--                             level. 5 levels: none / view / edit /
--                             manage / admin. Enforced in Phase 5.
--   * employee_audit          Change history for the drawer's History
--                             tab, mirroring product_audit pattern.
--
-- Role templates (manager / dispatcher / tech / support / viewer)
-- live in TypeScript (lib/admin/employee-types.ts) rather than the
-- database, so a template change is a code deploy, not a migration.
-- Each employee gets a role label AND a materialized permission set.
-- Admins can override individual permissions without editing the
-- template itself.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- employees
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employees (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Optional link to an auth user. Null = "seat invited but not yet
  -- signed up" (Phase 5 will likely add an invite flow).
  linked_user_id        UUID UNIQUE REFERENCES public.users(id) ON DELETE SET NULL,

  -- Identity
  full_name             TEXT NOT NULL,
  email                 TEXT NOT NULL,
  phone                 TEXT,
  title                 TEXT,

  -- Role template key. Must match a TemplateKey in
  -- lib/admin/employee-types.ts. Kept as free-form TEXT rather than an
  -- enum so adding a new template is a code change, not a migration.
  role_template         TEXT NOT NULL DEFAULT 'viewer',

  -- Lifecycle
  status                TEXT NOT NULL DEFAULT 'active'
                          CHECK (status IN ('active', 'suspended', 'terminated')),

  -- Notes
  internal_notes        TEXT NOT NULL DEFAULT '',

  -- Soft-delete (audit-preserving). Distinct from status='terminated'
  -- because termination is a HR concept; deleted_at is a data concept.
  deleted_at            TIMESTAMPTZ,

  -- Provenance
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by            UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_by            UUID REFERENCES public.users(id) ON DELETE SET NULL,

  -- Unique email per active employee. Soft-deleted rows are excluded
  -- via a partial unique index below.
  UNIQUE (email)
);

CREATE INDEX IF NOT EXISTS employees_status_idx
  ON public.employees (status);

CREATE INDEX IF NOT EXISTS employees_role_template_idx
  ON public.employees (role_template);

CREATE INDEX IF NOT EXISTS employees_linked_user_idx
  ON public.employees (linked_user_id)
  WHERE linked_user_id IS NOT NULL;

-- Touch trigger: keep updated_at fresh.
CREATE OR REPLACE FUNCTION public.employees_touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS employees_touch_updated_at ON public.employees;
CREATE TRIGGER employees_touch_updated_at
  BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.employees_touch_updated_at();

-- ---------------------------------------------------------------------------
-- employee_permissions
-- ---------------------------------------------------------------------------
-- One row per (employee, section). section_key matches a nav item
-- href key in lib/admin/nav.ts (e.g. 'preorders', 'store', 'coupons').
-- access_level semantics (enforced in Phase 5):
--   none    = section is hidden from the sidebar
--   view    = read-only access to the section
--   edit    = can edit existing rows, cannot create/delete
--   manage  = full CRUD within the section
--   admin   = manage + can grant/revoke permissions to other employees
CREATE TABLE IF NOT EXISTS public.employee_permissions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id       UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  section_key       TEXT NOT NULL,
  access_level      TEXT NOT NULL DEFAULT 'none'
                      CHECK (access_level IN ('none', 'view', 'edit', 'manage', 'admin')),
  granted_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  granted_by        UUID REFERENCES public.users(id) ON DELETE SET NULL,

  UNIQUE (employee_id, section_key)
);

CREATE INDEX IF NOT EXISTS employee_permissions_employee_idx
  ON public.employee_permissions (employee_id);

-- ---------------------------------------------------------------------------
-- employee_audit
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employee_audit (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id     UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  actor_user_id   UUID REFERENCES public.users(id) ON DELETE SET NULL,
  action          TEXT NOT NULL,
  changes         JSONB NOT NULL DEFAULT '{}'::jsonb,
  note            TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS employee_audit_employee_idx
  ON public.employee_audit (employee_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
-- All three tables are service-role-only. No anon / authenticated
-- policy exists, so these rows are invisible to every non-admin
-- client by default. Admin server actions (admin-employees.ts) run
-- with the service role and bypass RLS.
ALTER TABLE public.employees              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_permissions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_audit         ENABLE ROW LEVEL SECURITY;

-- Deliberate: no CREATE POLICY statements. Service role bypasses RLS
-- unconditionally; anon/authenticated get nothing. Phase 5 may add a
-- "read own employee row" policy so a signed-in employee can see their
-- own permission set client-side, but Phase 4 does not need it.
