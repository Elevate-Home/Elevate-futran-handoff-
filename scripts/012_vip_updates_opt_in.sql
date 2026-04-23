-- ============================================================
-- Migration 012: record whether a user has already opted in to
-- VIP launch-update emails so we can't spam them by accident.
--
-- Adds a nullable timestamp on public.users. Null = never opted
-- in. A non-null value = the moment they first clicked "Keep me
-- updated". The server action claimVipUpdateOptIn() uses a
-- conditional UPDATE so a second tap is a no-op (see
-- app/actions/vip-updates.ts).
--
-- Idempotent: re-running is safe.
-- ============================================================

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS vip_updates_opt_in_at TIMESTAMPTZ;

-- Small helper index: admins may later want to see who's on the
-- launch list, sorted by signup. Partial index keeps it free for
-- the common case where most users haven't opted in yet.
CREATE INDEX IF NOT EXISTS idx_users_vip_updates_opt_in
  ON public.users (vip_updates_opt_in_at DESC)
  WHERE vip_updates_opt_in_at IS NOT NULL;
