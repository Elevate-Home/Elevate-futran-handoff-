import { type NextRequest, NextResponse } from "next/server"
import { get } from "@vercel/blob"

import { requireAdmin, AdminGateError } from "@/lib/admin-guard"

/**
 * Authenticated streaming route for private Vercel Blob documents.
 *
 * Phase 6 security model:
 *   - Documents are uploaded with `access: "private"` so the blob URL
 *     returned by `put()` is NOT publicly accessible. Nothing ever
 *     leaks a direct blob URL to the browser; the only link the UI
 *     knows about is this route's `/api/admin/customer-documents/<id>`
 *     form.
 *   - Every request goes through requireAdmin() — same gate the
 *     server actions use. Anyone who isn't a signed-in admin gets
 *     a 401 or 403, never a bytestream.
 *   - `?download=1` forces a Content-Disposition attachment so the
 *     browser downloads with the original filename instead of
 *     rendering inline. Default behavior is inline (nice for PDFs
 *     the admin wants to skim).
 *
 * Cache strategy mirrors the skill reference:
 *   - `Cache-Control: private, no-cache` so the browser caches but
 *     revalidates every request.
 *   - `ETag` + `If-None-Match` so revalidation is cheap when the
 *     blob hasn't changed.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  // One gate, one call. Phase 6 originally ran requireAdmin twice —
  // once as an auth-only check, then again inside the row-lookup
  // try/catch to destructure `admin`. Collapsed here so every hit on
  // this route does exactly one users-table tier lookup instead of two.
  let adminCtx
  try {
    adminCtx = await requireAdmin()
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
    const res = await adminCtx.admin
      .from("customer_documents")
      .select("id, filename, content_type, blob_pathname, deleted_at")
      .eq("id", id)
      .maybeSingle()
    if (res.error) throw new Error(res.error.message)
    row = (res.data as typeof row) ?? null
  } catch (err) {
    console.error("[v0] customer-documents: row lookup failed:", err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lookup failed" },
      { status: 500 },
    )
  }

  if (!row) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }
  if (row.deleted_at) {
    // Soft-deleted rows should 410 Gone rather than 404 so the UI
    // (and any ops tooling) can tell "deleted" from "never existed."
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
    console.error("[v0] customer-documents: blob get failed:", err)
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

  // Encode the filename for Content-Disposition. RFC 5987's
  // filename* form handles non-ASCII characters correctly.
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
