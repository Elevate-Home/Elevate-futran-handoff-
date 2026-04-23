-- 1. CREATE LOYALTY LEDGER TABLE
CREATE TABLE IF NOT EXISTS public.loyalty_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  credits INTEGER NOT NULL,
  type TEXT DEFAULT 'earn' CHECK (type IN ('earn', 'spend', 'bonus', 'referral')),
  reason TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 2. CREATE SERVICE APPOINTMENTS TABLE
CREATE TABLE IF NOT EXISTS public.service_appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  service_type TEXT NOT NULL,
  preferred_date DATE,
  preferred_time TIME,
  notes TEXT,
  status TEXT DEFAULT 'scheduled' CHECK (status IN ('pending', 'scheduled', 'confirmed', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 3. CREATE SAVED REBATES TABLE
CREATE TABLE IF NOT EXISTS public.saved_rebates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  rebate_id TEXT,
  rebate_title TEXT,
  provider TEXT,
  amount TEXT,
  saved_at TIMESTAMPTZ DEFAULT now()
);
