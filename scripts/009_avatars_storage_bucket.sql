-- ============================================================================
-- 009 — Avatars Storage Bucket + RLS Policies
-- ============================================================================
-- Fixes the "profile picture doesn't save" bug. Earlier migrations only
-- described the bucket in a comment and relied on a human creating it via the
-- Supabase Dashboard. This migration creates it programmatically so fresh
-- environments (and any environment where the bucket was never clicked into
-- existence) work the first time.
--
-- Bucket config mirrors app/actions/settings.ts#uploadAvatar:
--   * Public read (so the rendered <img src> works without signed URLs)
--   * 5 MB file size cap (matches client-side validation)
--   * jpeg / png / webp / gif only (matches client-side validation)
-- ============================================================================

-- 1) Bucket row. ON CONFLICT DO UPDATE keeps the config in sync if this
--    script is re-run after someone tweaked values manually.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  TRUE,
  5242880, -- 5 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2) RLS policies on storage.objects scoped to this bucket.
--    The upload path is `<user_id>-<timestamp>.<ext>` (see uploadAvatar),
--    so we gate writes by checking that the filename starts with the
--    caller's auth.uid(). Reads are public because the bucket is public.

-- Drop any prior versions so the script is idempotent.
DROP POLICY IF EXISTS "avatars_public_read" ON storage.objects;
DROP POLICY IF EXISTS "avatars_auth_insert" ON storage.objects;
DROP POLICY IF EXISTS "avatars_auth_update" ON storage.objects;
DROP POLICY IF EXISTS "avatars_auth_delete" ON storage.objects;

-- Public read — anyone can GET an object in the avatars bucket. The bucket
-- is already marked public, but an explicit policy keeps behavior obvious.
CREATE POLICY "avatars_public_read"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'avatars');

-- Authenticated insert — user may only upload files whose name starts with
-- their own UID (the prefix pattern uploadAvatar uses).
CREATE POLICY "avatars_auth_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND name LIKE auth.uid()::text || '-%'
  );

-- Authenticated update — same prefix check. Needed because uploadAvatar
-- calls `.upload(..., { upsert: true })`, which becomes an UPDATE on
-- re-upload of the same path.
CREATE POLICY "avatars_auth_update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND name LIKE auth.uid()::text || '-%'
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND name LIKE auth.uid()::text || '-%'
  );

-- Authenticated delete — lets the Delete Account flow (and any future
-- "remove my photo" UI) clean up the user's own files.
CREATE POLICY "avatars_auth_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND name LIKE auth.uid()::text || '-%'
  );
