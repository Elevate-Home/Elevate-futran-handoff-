-- ============================================================================
-- Migration 010: Admin tier, employee tier, error_logs table, and the seeded
-- master admin account (Admin@elevatekspros.com / Elevate0000).
--
-- Why a SQL-only seed? Supabase bcrypts passwords via pgcrypto's crypt() with
-- a bf salt -- the exact same format supabase-js uses when signInWithPassword
-- verifies a credential, so an INSERT here is a real, loginable account
-- without needing a service-role JS call.
--
-- Idempotent: ON CONFLICT guards make this safe to re-run against environments
-- that already have any of the admin rows.
-- ============================================================================

-- 1. Expand the tier CHECK constraint. The existing constraint only allows
--    ('free', 'paid', 'vip'); we need 'admin' for full-access master users
--    and 'employee' for future field-technician accounts.
ALTER TABLE public.users
  DROP CONSTRAINT IF EXISTS users_tier_check;

ALTER TABLE public.users
  ADD CONSTRAINT users_tier_check
  CHECK (tier IN ('free', 'paid', 'vip', 'admin', 'employee'));

-- 2. Error log table. The admin dashboard surfaces these so operators can see
--    server-side failures without digging through Vercel logs. Writes come
--    from the new logError() action; reads are admin-only via server action.
CREATE TABLE IF NOT EXISTS public.error_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  context TEXT NOT NULL,        -- short label, e.g. "upgrade-to-vip"
  message TEXT NOT NULL,        -- the error message
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_error_logs_created_at
  ON public.error_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_error_logs_context
  ON public.error_logs (context);

-- RLS. We never let the client read/write this table directly; all access is
-- through admin-guarded server actions using the service role. Leave RLS on
-- with no policies so any stray anon/auth attempt is blocked.
ALTER TABLE public.error_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "error_logs_block_all" ON public.error_logs;

-- 3. Seed the master admin account. We use the exact column shape that
--    supabase-js's GoTrue expects -- any missing "empty-string" field will
--    cause sign-in to silently fail.
DO $seed$
DECLARE
  admin_uid UUID;
BEGIN
  -- If an admin row already exists (any case), reuse it. Otherwise provision.
  SELECT id INTO admin_uid
  FROM auth.users
  WHERE lower(email) = lower('Admin@elevatekspros.com')
  LIMIT 1;

  IF admin_uid IS NULL THEN
    admin_uid := gen_random_uuid();

    INSERT INTO auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token,
      email_change,
      email_change_token_new,
      recovery_token
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      admin_uid,
      'authenticated',
      'authenticated',
      'Admin@elevatekspros.com',
      crypt('Elevate0000', gen_salt('bf')),
      NOW(),
      '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
      '{"tier":"admin","full_name":"Elevate Admin"}'::jsonb,
      NOW(),
      NOW(),
      '', '', '', ''
    );

    -- Matching identity row so the email provider binds correctly.
    INSERT INTO auth.identities (
      id,
      user_id,
      provider_id,
      identity_data,
      provider,
      last_sign_in_at,
      created_at,
      updated_at
    ) VALUES (
      gen_random_uuid(),
      admin_uid,
      admin_uid::text,
      jsonb_build_object(
        'sub', admin_uid::text,
        'email', 'Admin@elevatekspros.com',
        'email_verified', true
      ),
      'email',
      NOW(),
      NOW(),
      NOW()
    );
  ELSE
    -- Admin auth user already exists -- refresh the password and metadata so
    -- re-running the migration always restores the documented credentials.
    UPDATE auth.users
    SET
      encrypted_password = crypt('Elevate0000', gen_salt('bf')),
      raw_app_meta_data = '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
      raw_user_meta_data = jsonb_build_object(
        'tier', 'admin',
        'full_name', COALESCE(raw_user_meta_data->>'full_name', 'Elevate Admin')
      ),
      email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
      updated_at = NOW()
    WHERE id = admin_uid;
  END IF;

  -- Mirror the row in public.users so the rest of the app (tier lookups,
  -- avatar, name) sees the admin as a first-class user.
  INSERT INTO public.users (id, email, full_name, tier, created_at, updated_at)
  VALUES (admin_uid, 'Admin@elevatekspros.com', 'Elevate Admin', 'admin', NOW(), NOW())
  ON CONFLICT (id) DO UPDATE
  SET tier = 'admin',
      email = EXCLUDED.email,
      full_name = COALESCE(public.users.full_name, EXCLUDED.full_name),
      updated_at = NOW();
END
$seed$;
