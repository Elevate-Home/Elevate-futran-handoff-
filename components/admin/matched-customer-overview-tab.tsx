"use client"

import { useState, useTransition } from "react"
import {
  Send,
  Tag,
  Heart,
  AlertTriangle,
  Loader2,
  Check,
  Pencil,
  Plus,
} from "lucide-react"

import { pushMatchedCustomerNote } from "@/app/actions/admin-matched-customers"
import type { MatchedCustomerDetail } from "@/lib/admin/matched-customer-types"
import { MatchedCustomerDuplicateBanner } from "./matched-customer-duplicate-banner"
import { formatRelativeShort } from "./matched-customer-detail-drawer"
import { CustomerHealthProfileEditor } from "./customer-health-profile-editor"

/**
 * Overview tab:
 *   - Preorder vs HCP identity comparison (side-by-side field pairs)
 *   - HCP tags
 *   - Health profile snapshot (if set)
 *   - Duplicate-email banner
 *   - Push-note composer (customer-scope)
 */
export function MatchedCustomerOverviewTab({
  detail,
  onReload,
}: {
  detail: MatchedCustomerDetail
  onReload: () => void
}) {
  const health = detail.health_profile
  const [editorOpen, setEditorOpen] = useState(false)

  return (
    <div className="flex flex-col gap-5">
      {editorOpen && (
        <CustomerHealthProfileEditor
          preorderId={detail.preorder_id}
          existing={health}
          onClose={() => setEditorOpen(false)}
          onSaved={onReload}
        />
      )}

      <MatchedCustomerDuplicateBanner
        preorderId={detail.preorder_id}
        duplicates={detail.duplicate_profiles}
      />

      {/* Identity comparison */}
      <section className="rounded-xl border border-border bg-background/40">
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Identity comparison
          </h3>
          <span className="text-[10px] text-muted-foreground">
            EHA (preorder) ↔ HCP (mirror)
          </span>
        </div>
        <div className="grid grid-cols-1 gap-x-6 gap-y-3 p-4 sm:grid-cols-2">
          <FieldPair
            label="Name"
            eha={detail.preorder_full_name}
            hcp={
              [detail.hcp_first_name, detail.hcp_last_name]
                .filter(Boolean)
                .join(" ") || null
            }
          />
          <FieldPair
            label="Email"
            eha={detail.preorder_email}
            hcp={detail.hcp_email}
          />
          <FieldPair
            label="Phone"
            eha={detail.preorder_phone}
            hcp={detail.hcp_mobile_phone ?? detail.hcp_phone}
          />
          <FieldPair
            label="Address"
            eha={
              [
                detail.preorder_address,
                detail.preorder_city,
                detail.preorder_state,
                detail.preorder_zip,
              ]
                .filter(Boolean)
                .join(", ") || null
            }
            hcp={
              detail.hcp_addresses[0]
                ? [
                    detail.hcp_addresses[0].street,
                    detail.hcp_addresses[0].city,
                    detail.hcp_addresses[0].state,
                    detail.hcp_addresses[0].zip,
                  ]
                    .filter(Boolean)
                    .join(", ") || null
                : null
            }
          />
        </div>
      </section>

      {/* Tags */}
      <section className="rounded-xl border border-border bg-background/40">
        <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
          <Tag size={12} className="text-muted-foreground" />
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            HCP tags
          </h3>
        </div>
        <div className="flex flex-wrap gap-1.5 p-4">
          {detail.hcp_tags.length === 0 ? (
            <span className="text-xs text-muted-foreground">No tags.</span>
          ) : (
            detail.hcp_tags.map((t) => (
              <span
                key={t}
                className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-semibold text-foreground"
              >
                {t}
              </span>
            ))
          )}
        </div>
      </section>

      {/* Health profile */}
      <section className="rounded-xl border border-border bg-background/40">
        <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
          <Heart size={12} className="text-muted-foreground" />
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Health profile (EHA-private)
          </h3>
          {health?.updated_at && (
            <span className="ml-auto text-[10px] text-muted-foreground">
              updated {formatRelativeShort(health.updated_at)}
            </span>
          )}
          {/*
            Trigger lives in the section header so the editor is one
            click from the value it edits. Using ml-auto when there's
            no updated_at stamp keeps the button right-aligned either
            way.
          */}
          <button
            type="button"
            onClick={() => setEditorOpen(true)}
            className={`inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-foreground transition hover:bg-muted ${
              health?.updated_at ? "" : "ml-auto"
            }`}
            aria-label={health ? "Edit health profile" : "Create health profile"}
          >
            {health ? (
              <>
                <Pencil size={10} /> Edit
              </>
            ) : (
              <>
                <Plus size={10} /> Create
              </>
            )}
          </button>
        </div>
        <div className="p-4">
          {!health ? (
            <p className="text-xs text-muted-foreground">
              No health profile has been captured for this customer yet.
              Health fields never leave EHA and are never pushed to HCP.
            </p>
          ) : (
            <div className="flex flex-col gap-3 text-xs">
              {health.template_key && (
                <div>
                  <span className="text-muted-foreground">Template: </span>
                  <span className="font-semibold text-foreground">
                    {health.template_key}
                  </span>
                </div>
              )}
              {health.conditions.length > 0 && (
                <div>
                  <span className="text-muted-foreground">
                    Conditions:{" "}
                  </span>
                  <span className="font-semibold text-foreground">
                    {health.conditions
                      .map((c) => c.label)
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </div>
              )}
              {health.sensitivities.length > 0 && (
                <div>
                  <span className="text-muted-foreground">
                    Sensitivities:{" "}
                  </span>
                  <span className="font-semibold text-foreground">
                    {health.sensitivities.join(", ")}
                  </span>
                </div>
              )}
              {(health.preferred_humidity_min !== null ||
                health.preferred_humidity_max !== null) && (
                <div>
                  <span className="text-muted-foreground">Humidity: </span>
                  <span className="font-semibold text-foreground">
                    {health.preferred_humidity_min ?? "?"}–
                    {health.preferred_humidity_max ?? "?"}%
                  </span>
                </div>
              )}
              {(health.preferred_temp_min !== null ||
                health.preferred_temp_max !== null) && (
                <div>
                  <span className="text-muted-foreground">
                    Temperature:{" "}
                  </span>
                  <span className="font-semibold text-foreground">
                    {health.preferred_temp_min ?? "?"}°–
                    {health.preferred_temp_max ?? "?"}°
                  </span>
                </div>
              )}
              {health.notes && (
                <p className="whitespace-pre-wrap text-muted-foreground">
                  {health.notes}
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Push note composer */}
      <PushNoteComposer
        preorderId={detail.preorder_id}
        onQueued={onReload}
      />
    </div>
  )
}

function FieldPair({
  label,
  eha,
  hcp,
}: {
  label: string
  eha: string | null
  hcp: string | null
}) {
  // "Mismatch" when both sides present and differ after trimming.
  const mismatch =
    eha !== null &&
    hcp !== null &&
    eha.trim().toLowerCase() !== hcp.trim().toLowerCase()
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
        {label}
        {mismatch && (
          <span className="inline-flex items-center gap-1 rounded border border-yellow-500/40 bg-yellow-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-yellow-400">
            <AlertTriangle size={9} />
            Mismatch
          </span>
        )}
      </div>
      <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-[11px]">
        <span className="text-muted-foreground">EHA</span>
        <span className="truncate text-foreground">{eha ?? "—"}</span>
        <span className="text-muted-foreground">HCP</span>
        <span className="truncate text-foreground">{hcp ?? "—"}</span>
      </div>
    </div>
  )
}

function PushNoteComposer({
  preorderId,
  onQueued,
}: {
  preorderId: string
  onQueued: () => void
}) {
  const [text, setText] = useState("")
  const [pending, startTransition] = useTransition()
  const [status, setStatus] = useState<
    | { kind: "idle" }
    | { kind: "error"; message: string }
    | { kind: "ok" }
  >({ kind: "idle" })

  const disabled = pending || text.trim().length === 0

  const submit = () => {
    if (disabled) return
    startTransition(async () => {
      setStatus({ kind: "idle" })
      const res = await pushMatchedCustomerNote({
        preorderId,
        scope: "customer",
        text,
      })
      if (!res.success) {
        setStatus({ kind: "error", message: res.error })
        return
      }
      setText("")
      setStatus({ kind: "ok" })
      onQueued()
      // Auto-clear the success chip after a moment.
      window.setTimeout(() => setStatus({ kind: "idle" }), 3000)
    })
  }

  return (
    <section className="rounded-xl border border-border bg-background/40">
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Send size={12} className="text-muted-foreground" />
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Push note to HCP customer
          </h3>
        </div>
        <span className="text-[10px] text-muted-foreground">
          {text.length}/4000
        </span>
      </div>
      <div className="flex flex-col gap-2 p-4">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 4000))}
          rows={3}
          placeholder="Note to append to the HCP customer record…"
          aria-label="HCP customer note"
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-[var(--elevate-yellow,#fbbf24)] focus:outline-none focus:ring-1 focus:ring-[var(--elevate-yellow,#fbbf24)]/40"
        />
        <div className="flex items-center justify-between">
          <p className="text-[10px] text-muted-foreground">
            Queued for the write-back worker. Nothing pushes to HCP until
            Phase 7 enables the worker.
          </p>
          <div className="flex items-center gap-2">
            {status.kind === "error" && (
              <span className="text-[11px] text-destructive">
                {status.message}
              </span>
            )}
            {status.kind === "ok" && (
              <span className="inline-flex items-center gap-1 text-[11px] text-green-400">
                <Check size={11} />
                Queued
              </span>
            )}
            <button
              type="button"
              onClick={submit}
              disabled={disabled}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-[var(--elevate-yellow,#fbbf24)]/10 px-3 py-1.5 text-[11px] font-semibold text-[var(--elevate-yellow,#fbbf24)] transition hover:bg-[var(--elevate-yellow,#fbbf24)]/20 disabled:opacity-50"
            >
              {pending ? (
                <Loader2 size={11} className="animate-spin" />
              ) : (
                <Send size={11} />
              )}
              Queue note
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
