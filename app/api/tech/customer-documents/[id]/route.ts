import { type NextRequest, NextResponse } from "next/server"
import { get } from "@vercel/blob"

import {
  requireSectionAccess,
  AdminGateError,
} from "@/lib/admin-guard"

/**
 * Phase 7E — Tech-gated streaming route for private Vercel Blob
 * documents. Parallel to /api/admin/customer-documents/[id] but
 * gated by withSection("tech","view") so field techs can pull
 * MeasureQuick PDFs, photos, and invoices without also being
 * platform admins.
 *
 * Why a parallel route instead of widening the admin route:
 *   - The admin route's gate is `requireAdmin()`, which hits the
 *     platform-admin tier only. Widening it would mean teaching
 *     requireAdmin about section permissions — a larger surface
 *     change than splitting the route.
 *   - Having two routes makes the permission story greppable:
 *     `/api/admin/*` = platform admins; `/api/tech/*` = any user
 *     with the tech section's "view" capability (which includes
 *     admins via the Phase 6.5 allow-all admin override).
 *   - Audit surfaces stay clean — if a document appears in the
 *     tech audit trail, it was fetched by the tech flow; if it
 *     appears in the admin audit trail, it was fetched by admin.
 *
 * Security posture is otherwise identical to the admin route:
 *   - Blobs are written as `access: "private"`; no public URLs.
 *   - Soft-deleted rows return 410 Gone, not 200 with a bytestream.
 *   - ETag + If-None-Match keeps revalidation cheap on cellular.
 *   - `?download=1` forces Content-Disposition attachment.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  // Tech + view — same gate as getTechJobDetail. Admins pass
  // through via the section-gate's admin override.
  let ctx
  try {
    ctx = await requireSectionAccess("tech", "view")
  } catch (err) {
    const status = err instanceof AdminGateError ? err.status : 401
    const message =
      err instanceof AdminGateError ? err.message : "Unauthorized"
    return NextResponse.json({ error: message }, { status })
  }

  const { id } = await params
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 })
  }

  let row: {
    id: string
    filename: string
    content_type: string | null
    blob_pathname: string
    deleted_at: string | null
  } | null
  try {
    const res = await ctx.admin
      .from("customer_documents")
      .select("id, filename, content_type, blob_pathname, deleted_at")
      .eq("id", id)
      .maybeSingle()
    if (res.error) throw new Error(res.error.message)
    row = (res.data as typeof row) ?? null
  } catch (err) {
    console.error("[v0] tech customer-documents: row lookup failed:", err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lookup failed" },
      { status: 500 },
    )
  }

  if (!row) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }
  if (row.deleted_at) {
    return NextResponse.json({ error: "Document deleted" }, { status: 410 })
  }

  const ifNoneMatch = request.headers.get("if-none-match") ?? undefined

  let result
  try {
    result = await get(row.blob_pathname, {
      access: "private",
      ifNoneMatch,
    })
  } catch (err) {
    console.error("[v0] tech customer-documents: blob get failed:", err)
    return NextResponse.json(
      { error: "Failed to fetch blob" },
      { status: 502 },
    )
  }

  if (!result) {
    return NextResponse.json({ error: "Blob missing" }, { status: 404 })
  }

  if (result.statusCode === 304) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: result.blob.etag,
        "Cache-Control": "private, no-cache",
      },
    })
  }

  const download = request.nextUrl.searchParams.get("download") === "1"
  const contentType =
    result.blob.contentType ??
    row.content_type ??
    "application/octet-stream"

  const encodedName = encodeURIComponent(row.filename)
  const disposition = `${
    download ? "attachment" : "inline"
  }; filename="${row.filename.replace(/"/g, "")}"; filename*=UTF-8''${encodedName}`

  return new NextResponse(result.stream, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": disposition,
      ETag: result.blob.etag,
      "Cache-Control": "private, no-cache",
    },
  })
}
