"use client"

import { useRef, useState, useTransition } from "react"
import {
  Camera,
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
  uploadTechJobDocument,
  softDeleteTechJobDocument,
} from "@/app/actions/tech-jobs"
import type { TechJobDocument } from "@/lib/tech/customer-types"

// ---------------------------------------------------------------------
// Shared constants — kept identical to the admin upload surface so a
// file that uploads in one flow also uploads in the other.
// ---------------------------------------------------------------------

const DOC_TYPES: Array<{ value: TechJobDocument["doc_type"]; label: string }> =
  [
    { value: "measurequick", label: "MeasureQuick" },
    { value: "photo", label: "Photo" },
    { value: "invoice", label: "Invoice" },
    { value: "report", label: "Report" },
    { value: "other", label: "Other" },
  ]

const MAX_BYTES = 25 * 1024 * 1024 // 25 MB — match admin + server

/**
 * Phase 7E — Field documents panel.
 *
 * Three responsibilities:
 *   1. Capture — a big camera/upload button with `capture="environment"`
 *      so iOS / Android open the rear camera directly. Field techs
 *      almost always want a picture of the equipment, not a file picker.
 *   2. Classify — a slim doc-type picker. MeasureQuick is the most
 *      common field upload, so it's the default.
 *   3. Retrieve — list of this-job-plus-unattached documents with
 *      View / Download / (optionally) Delete affordances. All bytes
 *      stream through /api/tech/customer-documents/[id], never via a
 *      raw blob URL.
 *
 * Deletion policy:
 *   Techs can soft-delete ONLY documents they themselves uploaded in
 *   the current tenancy (enforced server-side). Admin-uploaded docs
 *   (e.g., intake MeasureQuick from the front-office) are read-only
 *   from the field. Admins use the admin drawer to manage those.
 */
export function TechJobDocumentsPanel({
  preorderId,
  hcpJobId,
  documents,
  onReload,
}: {
  preorderId: string
  hcpJobId: string
  documents: TechJobDocument[]
  onReload: () => void
}) {
  return (
    <section
      aria-labelledby="tech-docs-heading"
      className="flex flex-col rounded-2xl border border-border bg-card"
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <FileText
          size={14}
          className="text-muted-foreground"
          aria-hidden="true"
        />
        <h2
          id="tech-docs-heading"
          className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Documents
        </h2>
        <span className="ml-auto text-[10px] tabular-nums text-muted-foreground">
          {documents.length}
        </span>
      </header>

      <div className="flex flex-col gap-4 p-4">
        <UploadPanel
          preorderId={preorderId}
          hcpJobId={hcpJobId}
          onUploaded={onReload}
        />

        {documents.length === 0 ? (
          <EmptyState />
        ) : (
          <ul className="flex flex-col gap-2">
            {documents.map((doc) => (
              <DocumentRow key={doc.id} doc={doc} onChanged={onReload} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------
// Upload panel
// ---------------------------------------------------------------------

function UploadPanel({
  preorderId,
  hcpJobId,
  onUploaded,
}: {
  preorderId: string
  hcpJobId: string
  onUploaded: () => void
}) {
  const [docType, setDocType] =
    useState<TechJobDocument["doc_type"]>("measurequick")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const filePickerRef = useRef<HTMLInputElement | null>(null)

  const handleFile = (file: File | null) => {
    if (!file) return
    setError(null)

    if (file.size > MAX_BYTES) {
      setError(
        `File is ${(file.size / 1024 / 1024).toFixed(1)} MB — max is 25 MB.`,
      )
      return
    }

    startTransition(async () => {
      const res = await uploadTechJobDocument({
        preorderId,
        hcpJobId,
        docType,
        file,
      })
      // Reset both inputs regardless of outcome so the user can
      // retry without manually clearing the previous selection.
      if (cameraInputRef.current) cameraInputRef.current.value = ""
      if (filePickerRef.current) filePickerRef.current.value = ""
      if (!res.success) {
        setError(res.error)
        return
      }
      onUploaded()
    })
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Doc-type picker — chip group. Bigger tap targets than a
          select control and visible on small screens without a
          dropdown. */}
      <div
        className="flex flex-wrap gap-1.5"
        role="radiogroup"
        aria-label="Document type"
      >
        {DOC_TYPES.map((t) => {
          const active = docType === t.value
          return (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setDocType(t.value)}
              className={`rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${
                active
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {/* Camera + file picker — two big buttons. Camera is primary
          (env-facing so the rear camera opens) and sized for gloved
          hands (min 44px tap, 56px padded). File picker is the
          secondary option for when the tech already has the PDF. */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => cameraInputRef.current?.click()}
          disabled={pending}
          className="flex min-h-[56px] items-center justify-center gap-2 rounded-xl border border-border bg-primary/5 px-4 py-3 text-sm font-semibold text-primary transition hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? (
            <Loader2 size={18} className="animate-spin" aria-hidden="true" />
          ) : (
            <Camera size={18} aria-hidden="true" />
          )}
          <span>{pending ? "Uploading..." : "Take photo"}</span>
        </button>
        <button
          type="button"
          onClick={() => filePickerRef.current?.click()}
          disabled={pending}
          className="flex min-h-[56px] items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 py-3 text-sm font-semibold text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Upload size={18} aria-hidden="true" />
          <span>Choose file</span>
        </button>
      </div>

      {/* Camera: image-only, rear-facing. Android honors capture
          reliably; iOS shows camera/photo library prompt. */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => handleFile(e.currentTarget.files?.[0] ?? null)}
      />
      {/* File picker: broader accept list matching the server
          allowlist. We don't enforce client-side beyond this — the
          server rejects anything not in ALLOWED_CONTENT_TYPES. */}
      <input
        ref={filePickerRef}
        type="file"
        accept="application/pdf,image/*,.doc,.docx,.txt"
        className="sr-only"
        onChange={(e) => handleFile(e.currentTarget.files?.[0] ?? null)}
      />

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-[11px] text-destructive"
        >
          <AlertTriangle
            size={12}
            className="mt-0.5 flex-shrink-0"
            aria-hidden="true"
          />
          <span className="leading-relaxed">{error}</span>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------
// Row + helpers
// ---------------------------------------------------------------------

function DocumentRow({
  doc,
  onChanged,
}: {
  doc: TechJobDocument
  onChanged: () => void
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const Icon = pickIcon(doc)
  const typeLabel =
    DOC_TYPES.find((t) => t.value === doc.doc_type)?.label ?? "Document"
  const size = doc.size_bytes ? humanBytes(doc.size_bytes) : null

  const viewUrl = `/api/tech/customer-documents/${doc.id}`
  const downloadUrl = `${viewUrl}?download=1`

  const handleDelete = () => {
    setError(null)
    startTransition(async () => {
      const res = await softDeleteTechJobDocument(doc.id)
      if (!res.success) {
        setError(res.error)
        return
      }
      onChanged()
    })
  }

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border bg-background/60 p-3">
      <div className="flex items-start gap-3">
        <div
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
          aria-hidden="true"
        >
          <Icon size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-foreground">
            {doc.filename}
          </p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
            <span>{typeLabel}</span>
            {size && <span aria-hidden="true">·</span>}
            {size && <span className="tabular-nums normal-case">{size}</span>}
            <span aria-hidden="true">·</span>
            <span className="normal-case">{formatShortDate(doc.uploaded_at)}</span>
            {doc.uploaded_by_self && (
              <>
                <span aria-hidden="true">·</span>
                <span className="rounded-sm bg-primary/10 px-1 py-[1px] text-[9px] text-primary normal-case">
                  You
                </span>
              </>
            )}
          </p>
        </div>
      </div>

      {/* Action row — three big buttons on mobile. */}
      <div className="flex flex-wrap gap-2">
        <a
          href={viewUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-[12px] font-semibold text-foreground transition hover:bg-muted"
        >
          <Eye size={14} aria-hidden="true" /> View
        </a>
        <a
          href={downloadUrl}
          className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-[12px] font-semibold text-foreground transition hover:bg-muted"
        >
          <Download size={14} aria-hidden="true" /> Save
        </a>
        {doc.uploaded_by_self && (
          <button
            type="button"
            onClick={handleDelete}
            disabled={pending}
            className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-destructive/40 bg-background px-3 py-1.5 text-[12px] font-semibold text-destructive transition hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-50"
            aria-label={`Delete ${doc.filename}`}
          >
            {pending ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 size={14} aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-[11px] text-destructive">
          {error}
        </p>
      )}
    </li>
  )
}

function EmptyState() {
  return (
    <div className="rounded-xl border border-dashed border-border bg-background/40 px-4 py-6 text-center">
      <FileText
        size={20}
        className="mx-auto mb-2 text-muted-foreground"
        aria-hidden="true"
      />
      <p className="text-[12px] font-medium text-foreground">
        No documents yet
      </p>
      <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
        Photos or MeasureQuick PDFs you upload here will be attached to
        this job.
      </p>
    </div>
  )
}

function pickIcon(doc: TechJobDocument) {
  if (doc.doc_type === "photo") return ImageIcon
  if (doc.content_type?.startsWith("image/")) return ImageIcon
  if (doc.content_type === "application/pdf") return FileText
  if (doc.content_type?.startsWith("text/")) return FileText
  return File
}

function humanBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

// Short, absolute date for field readability. Matches the console's
// formatter tone — no "5 min ago" relative strings on a document row
// (the audit feed is the authority for precise timing).
function formatShortDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year:
      d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
  })
}
