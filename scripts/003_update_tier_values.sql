-- Update tier CHECK constraint to allow 'vip' tier
-- Drop old constraint and create new one with 'vip' included

ALTER TABLE public.users 
  DROP CONSTRAINT IF EXISTS users_tier_check;

ALTER TABLE public.users 
  ADD CONSTRAINT users_tier_check CHECK (tier IN ('free', 'paid', 'vip'));
