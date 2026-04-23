-- ENABLE RLS
ALTER TABLE public.loyalty_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_rebates ENABLE ROW LEVEL SECURITY;

-- RLS POLICIES
DROP POLICY IF EXISTS "Users can view own loyalty ledger" ON public.loyalty_ledger;
CREATE POLICY "Users can view own loyalty ledger" ON public.loyalty_ledger FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own loyalty ledger" ON public.loyalty_ledger;
CREATE POLICY "Users can insert own loyalty ledger" ON public.loyalty_ledger FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage own appointments" ON public.service_appointments;
CREATE POLICY "Users can manage own appointments" ON public.service_appointments FOR ALL USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage own saved rebates" ON public.saved_rebates;
CREATE POLICY "Users can manage own saved rebates" ON public.saved_rebates FOR ALL USING (auth.uid() = user_id);
