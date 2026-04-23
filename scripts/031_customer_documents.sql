-- 031_customer_documents.sql
-- Phase 6A.1 — Per-customer uploaded documents (MeasureQuick PDFs,
-- invoices, service photos, miscellaneous reports).
--
-- Blob access is private: the raw blob_url is stored here but NEVER
-- sent to the browser. Downloads go through the authenticated route
-- at /api/admin/customer-documents/[id] which gates on requireAdmin(),
-- resolves blob_pathname, fetches the blob server-side via the
-- authenticated Vercel Blob SDK, and streams bytes back.
--
-- RLS: service-role only via default-deny (see 028 header). The
-- streaming route re-checks auth before every download — RLS here
-- is the backstop.
--
-- Keyed by preorder_id (same reasoning as 030_customer_health_profiles)
-- so HCP mirror rebuilds never touch documents.

CREATE TABLE IF NOT EXISTS public.customer_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  preorder_id UUID NOT NULL
    REFERENCES public.preorders(id) ON DELETE CASCADE,

  -- Optional link to a specific HCP job this document belongs to
  -- (e.g., a MeasureQuick PDF attached to the install job). SET
  -- NULL on job deletion so the document survives an HCP-side
  -- job purge.
  hcp_job_id TEXT REFERENCES public.hcp_jobs(hcp_id) ON DELETE SET NULL,

  -- Vercel Blob URL. Retained for server-side SDK calls; never
  -- exposed to the browser.
  blob_url TEXT NOT NULL,

  -- Pathname portion of the blob URL, stored separately because
  -- some Blob operations want path, not full URL.
  blob_pathname TEXT NOT NULL,

  filename TEXT NOT NULL,

  -- Constrained vocabulary so the Documents tab can render type
  -- chips and filter. Broad enough to cover the sandbox's use
  -- cases; extendable later without breaking existing rows.
  doc_type TEXT NOT NULL
    CHECK (doc_type IN ('measurequick', 'invoice', 'report', 'photo', 'other')),

  size_bytes BIGINT,
  content_type TEXT,

  uploaded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Soft delete so admins can recover accidentally-deleted docs in
  -- Phase 6. A Phase 7 background job will hard-delete after a
  -- grace window.
  deleted_at TIMESTAMPTZ
);

-- Partial indexes exclude soft-deleted rows from the hot path.
CREATE INDEX IF NOT EXISTS idx_customer_documents_preorder
  ON public.customer_documents (preorder_id) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_customer_documents_job
  ON public.customer_documents (hcp_job_id) WHERE deleted_at IS NULL;

ALTER TABLE public.customer_documents ENABLE ROW LEVEL SECURITY;
