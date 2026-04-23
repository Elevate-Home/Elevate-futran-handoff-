-- Add loyalty_ledger table
CREATE TABLE IF NOT EXISTS public.loyalty_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  credits INTEGER NOT NULL,
  type TEXT DEFAULT 'earn' CHECK (type IN ('earn', 'spend', 'bonus', 'referral')),
  reason TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Add service_appointments table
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

-- Add saved_rebates table
CREATE TABLE IF NOT EXISTS public.saved_rebates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  rebate_id TEXT,
  rebate_title TEXT,
  provider TEXT,
  amount TEXT,
  saved_at TIMESTAMPTZ DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.loyalty_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_rebates ENABLE ROW LEVEL SECURITY;

-- RLS Policies
DROP POLICY IF EXISTS "Users can view own loyalty ledger" ON public.loyalty_ledger;
CREATE POLICY "Users can view own loyalty ledger" ON public.loyalty_ledger FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage own appointments" ON public.service_appointments;
CREATE POLICY "Users can manage own appointments" ON public.service_appointments FOR ALL USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage own saved rebates" ON public.saved_rebates;
CREATE POLICY "Users can manage own saved rebates" ON public.saved_rebates FOR ALL USING (auth.uid() = user_id);

-- Create triggers for updated_at
CREATE OR REPLACE FUNCTION update_loyalty_ledger_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS loyalty_ledger_timestamp ON public.loyalty_ledger;
CREATE TRIGGER loyalty_ledger_timestamp BEFORE UPDATE ON public.loyalty_ledger
FOR EACH ROW EXECUTE FUNCTION update_loyalty_ledger_timestamp();

CREATE OR REPLACE FUNCTION update_service_appointments_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS service_appointments_timestamp ON public.service_appointments;
CREATE TRIGGER service_appointments_timestamp BEFORE UPDATE ON public.service_appointments
FOR EACH ROW EXECUTE FUNCTION update_service_appointments_timestamp();
