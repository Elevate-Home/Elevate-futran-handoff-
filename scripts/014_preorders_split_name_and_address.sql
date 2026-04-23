-- ============================================================
-- 014: Split full_name into first_name / last_name and make
--      the mailing address a first-class, validated part of
--      the preorder row. Motivated by Housecall Pro needing
--      discrete first/last fields on customer create -- the
--      Zapier transform step that was trying to parse a
--      combined full_name string is brittle, so we push that
--      split back to the source (the form).
--
-- Safe to re-run: all column + trigger operations use IF NOT
-- EXISTS / CREATE OR REPLACE.
-- ============================================================

-- 1. New discrete-name + full-address columns.
ALTER TABLE public.preorders
  ADD COLUMN IF NOT EXISTS first_name TEXT,
  ADD COLUMN IF NOT EXISTS last_name  TEXT,
  ADD COLUMN IF NOT EXISTS city       TEXT,
  ADD COLUMN IF NOT EXISTS state      TEXT;

-- 2. Backfill the new name columns for any rows that predate
--    this migration. Split on the first whitespace run. Rows
--    that only ever had a single-word full_name (e.g. "Josh")
--    get a NULL last_name -- those are legacy and we don't
--    surface them on any new flow, so that's fine.
UPDATE public.preorders
   SET first_name = COALESCE(NULLIF(first_name, ''), split_part(full_name, ' ', 1)),
       last_name  = COALESCE(
         NULLIF(last_name, ''),
         NULLIF(regexp_replace(full_name, '^\S+\s*', ''), '')
       )
 WHERE first_name IS NULL
    OR last_name  IS NULL;

-- 3. Keep full_name in sync automatically so any existing
--    queries / exports that still read full_name keep working
--    without the app having to compute it twice.
CREATE OR REPLACE FUNCTION public.preorders_sync_full_name()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.first_name IS NOT NULL OR NEW.last_name IS NOT NULL THEN
    NEW.full_name = TRIM(
      COALESCE(NEW.first_name, '') || ' ' || COALESCE(NEW.last_name, '')
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_preorders_sync_full_name ON public.preorders;
CREATE TRIGGER trg_preorders_sync_full_name
  BEFORE INSERT OR UPDATE ON public.preorders
  FOR EACH ROW EXECUTE FUNCTION public.preorders_sync_full_name();

-- 4. Enforce first_name at the DB level. We deliberately leave
--    last_name nullable here because a handful of legacy rows
--    may only have a single-word full_name; the server-side
--    createPreorder action enforces BOTH first_name and
--    last_name for every new insert, so future rows will be
--    fully populated regardless of this relaxed DB constraint.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
     WHERE attrelid = 'public.preorders'::regclass
       AND attname  = 'first_name'
       AND attnotnull
  ) THEN
    ALTER TABLE public.preorders ALTER COLUMN first_name SET NOT NULL;
  END IF;
END $$;

-- 5. State format sanity check. Only enforce the 2-letter USPS
--    shape if the column is populated; legacy rows with NULL
--    state are still valid.
ALTER TABLE public.preorders DROP CONSTRAINT IF EXISTS preorders_state_format;
ALTER TABLE public.preorders
  ADD CONSTRAINT preorders_state_format
  CHECK (state IS NULL OR state ~ '^[A-Z]{2}$');

-- 6. ZIP format sanity check (5 digits or 5+4). Again, only
--    enforced when populated so we don't break existing data.
ALTER TABLE public.preorders DROP CONSTRAINT IF EXISTS preorders_zip_format;
ALTER TABLE public.preorders
  ADD CONSTRAINT preorders_zip_format
  CHECK (zip IS NULL OR zip ~ '^\d{5}(-\d{4})?$');
