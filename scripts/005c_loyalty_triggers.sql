-- TRIGGERS FOR UPDATED_AT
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
