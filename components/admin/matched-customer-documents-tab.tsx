"use client"

import { useRef, useState, useTransition } from "react"
import {
  Upload,
  FileText,
  Image as ImageIcon,
  File,
  Trash2,
  Eye,
  Download,
  Loader2,
  AlertTriangle,
} from "lucide-react"

import {
  uploadMatchedCustomerDocument,
  softDeleteMatchedCustomerDocument,
} from "@/app/actions/admin-matched-customers"
import type {
  MatchedCustomerDetail,
  MatchedCustomerDocument,
} from "@/lib/admin/matched-customer-types"
import { formatRelativeShort } from "./matched-customer-detail-drawer"

const DOC_TYPES: Array<{
  value: MatchedCustomerDocument["doc_type"]
  label: string
}> = [
  { value: "measurequick", label: "MeasureQuick report" },
  { value: "invoice", label: "Invoice" },
  { value: "report", label: "Report" },
  { value: "photo", label: "Photo" },
  { value: "other", label: "Other" },
]

const MAX_BYTES = 25 * 1024 * 1024

/**
 * Documents tab — private Vercel Blob under the hood. Every view /
 * download goes through /api/admin/customer-documents/[id], which
 * re-checks admin auth and streams bytes with `get()`. Nothing here
 * ever sees the raw blob URL.
 */
export function MatchedCustomerDocumentsTab({
  detail,
  onReload,
}: {
  detail: MatchedCustomerDetail
  onReload: () => void
}) {
  return (
    <div className="flex flex-col gap-4">
      <DocumentUploader preorderId={detail.preorder_id} onUploaded={onReload} />
      <DocumentList
        documents={detail.documents}
        onChanged={onReload}
      />
    </div>
  )
}

function DocumentUploader({
  preorderId,
  onUploaded,
}: {
  preorderId: string
  onUploaded: () => void
}) {
  const [docType, setDocType] = useState<MatchedCustomerDocument["doc_type"]>(
    "measurequick",
  )
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const inputRef = useRef<HTMLInputElement | null>(null)

  const reset = () => {
    setFile(null)
    if (inputRef.current) inputRef.current.value = ""
  }

  const submit = () => {
    if (!file || pending) return
    if (file.size > MAX_BYTES) {
      setError(
        `File is too large (${Math.round(file.size / 1024 / 1024)} MB). Max is 25 MB.`,
      )
      return
    }

    startTransition(async () => {
      setError(null)
      const res = await uploadMatchedCustomerDocument({
        preorderId,
        docType,
        file,
      })
      if (!res.success) {
        setError(res.error)
        return
      }
      reset()
      onUploaded()
    })
  }

  return (
    <section className="rounded-xl border border-border bg-background/40">
      <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <Upload size={12} className="text-muted-foreground" />
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Upload document
        </h3>
      </div>
      <div className="flex flex-col gap-3 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[180px_1fr]">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Type
            </span>
            <select
              value={docType}
              onChange={(e) =>
                setDocType(
                  e.target.value as MatchedCustomerDocument["doc_type"],
                )
              }
              className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-foreground focus:border-[var(--elevate-yellow,#fbbf24)] focus:outline-none focus:ring-1 focus:ring-[var(--elevate-yellow,#fbbf24)]/40"
            >
              {DOC_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              File
            </span>
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.heic,.txt,.doc,.docx"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              aria-label="Document file"
              className="block w-full text-xs text-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-background file:px-3 file:py-1.5 file:text-[11px] file:font-semibold file:text-foreground hover:file:bg-muted"
            />
          </label>
        </div>

        {error && (
          <div className="inline-flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-destructive">
            <AlertTriangle size={11} className="mt-0.5 flex-none" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-[10px] text-muted-foreground">
            Stored privately. Download is auth-gated — non-admins
            cannot access the file even with the URL.
          </p>
          <div className="flex items-center gap-2">
            {file && (
              <span className="text-[11px] text-muted-foreground">
                {file.name} ({formatSize(file.size)})
              </span>
            )}
            <button
              type="button"
              onClick={submit}
              disabled={!file || pending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-[var(--elevate-yellow,#fbbf24)]/10 px-3 py-1.5 text-[11px] font-semibold text-[var(--elevate-yellow,#fbbf24)] transition hover:bg-[var(--elevate-yellow,#fbbf24)]/20 disabled:opacity-50"
            >
              {pending ? (
                <Loader2 size={11} className="animate-spin" />
              ) : (
                <Upload size={11} />
              )}
              Upload
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}

function DocumentList({
  documents,
  onChanged,
}: {
  documents: MatchedCustomerDocument[]
  onChanged: () => void
}) {
  if (documents.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-background/40 p-8 text-center">
        <FileText
          size={18}
          className="mx-auto mb-2 text-muted-foreground"
          aria-hidden="true"
        />
        <p className="text-sm font-semibold text-foreground">
          No documents yet
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Uploads appear here after they land in private Blob storage.
        </p>
      </div>
    )
  }

  return (
    <section className="rounded-xl border border-border bg-background/40">
      <div className="border-b border-border px-4 py-2.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Files ({documents.length})
        </h3>
      </div>
      <ul className="flex flex-col">
        {documents.map((d) => (
          <DocumentRow key={d.id} doc={d} onChanged={onChanged} />
        ))}
      </ul>
    </section>
  )
}

function DocumentRow({
  doc,
  onChanged,
}: {
  doc: MatchedCustomerDocument
  onChanged: () => void
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  const href = `/api/admin/customer-documents/${doc.id}`
  const downloadHref = `${href}?download=1`

  const onDelete = () => {
    startTransition(async () => {
      setError(null)
      const res = await softDeleteMatchedCustomerDocument(doc.id)
      if (!res.success) {
        setError(res.error)
        setConfirming(false)
        return
      }
      onChanged()
    })
  }

  return (
    <li className="flex items-center gap-3 border-t border-border px-4 py-3 first:border-t-0">
      <DocIcon type={doc.doc_type} content={doc.content_type} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-w-0 items-center gap-2">
          <p className="truncate text-sm font-semibold text-foreground">
            {doc.filename}
          </p>
          <span className="rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {labelForType(doc.doc_type)}
          </span>
        </div>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {doc.size_bytes !== null ? formatSize(doc.size_bytes) : "—"} ·
          uploaded {formatRelativeShort(doc.uploaded_at)}
          {doc.uploaded_by_name ? ` by ${doc.uploaded_by_name}` : ""}
          {doc.hcp_job_id ? (
            <span>
              {" "}
              · job{" "}
              <code className="rounded bg-background/80 px-1 text-[10px]">
                {doc.hcp_job_id}
              </code>
            </span>
          ) : null}
        </p>
        {error && (
          <p className="mt-1 text-[11px] text-destructive">{error}</p>
        )}
      </div>
      <div className="flex flex-none items-center gap-1.5">
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold text-foreground transition hover:bg-muted"
        >
          <Eye size={11} />
          View
        </a>
        <a
          href={downloadHref}
          className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold text-foreground transition hover:bg-muted"
        >
          <Download size={11} />
          Download
        </a>
        {confirming ? (
          <>
            <button
              type="button"
              onClick={onDelete}
              disabled={pending}
              className="inline-flex items-center gap-1 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1 text-[11px] font-semibold text-destructive transition hover:bg-destructive/20 disabled:opacity-50"
            >
              {pending ? (
                <Loader2 size={11} className="animate-spin" />
              ) : (
                <Trash2 size={11} />
              )}
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={pending}
              className="rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold text-muted-foreground transition hover:bg-muted"
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold text-muted-foreground transition hover:bg-muted"
            aria-label={`Delete ${doc.filename}`}
          >
            <Trash2 size={11} />
          </button>
        )}
      </div>
    </li>
  )
}

function DocIcon({
  type,
  content,
}: {
  type: MatchedCustomerDocument["doc_type"]
  content: string | null
}) {
  const isImage = content?.startsWith("image/") ?? type === "photo"
  const Icon = isImage ? ImageIcon : type === "measurequick" || type === "report" || content === "application/pdf" ? FileText : File
  return (
    <div className="flex h-9 w-9 flex-none items-center justify-center rounded-lg border border-border bg-background text-muted-foreground">
      <Icon size={14} aria-hidden="true" />
    </div>
  )
}

function labelForType(t: MatchedCustomerDocument["doc_type"]): string {
  switch (t) {
    case "measurequick":
      return "MeasureQuick"
    case "invoice":
      return "Invoice"
    case "report":
      return "Report"
    case "photo":
      return "Photo"
    case "other":
      return "Other"
  }
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
