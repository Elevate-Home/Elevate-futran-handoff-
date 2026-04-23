"use client"

import { X, ExternalLink } from "lucide-react"
import { AUDIT_ENTITY_LABELS } from "@/lib/admin/audit-types"
import type { AuditFeedRowWithActor } from "@/app/actions/admin-audit"

/**
 * Read-only drawer for a single audit event. Shows:
 *   - Header chips (entity_type, action, when, actor)
 *   - Note (if present)
 *   - Full changes payload as a syntax-highlighted-ish jsonb dump
 *   - Deep-link button back to the source section if the entity is
 *     still navigable (we can't always assume the entity exists —
 *     a deleted product audit row, for instance, has no live page).
 *
 * No mutations possible. Audit history is append-only by design.
 */
export function AuditDetailDrawer({
  row,
  onClose,
}: {
  row: AuditFeedRowWithActor | null
  onClose: () => void
}) {
  if (!row) return null

  const sectionHref = entityToSectionHref(row.entity_type)
  const typeLabel = AUDIT_ENTITY_LABELS[row.entity_type] ?? row.entity_type

  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true">
      <div
        className="absolute inset-0 bg-background/60 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden
      />
      <aside
        className="relative ml-auto flex h-full w-full max-w-xl flex-col overflow-hidden border-l border-border bg-card"
        aria-label="Audit event detail"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span>{typeLabel}</span>
              <span>•</span>
              <span className="font-mono normal-case">{row.action}</span>
            </div>
            <h2 className="mt-0.5 truncate text-base font-bold leading-tight text-foreground">
              {row.note ?? `${typeLabel} ${row.action}`}
            </h2>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
              {new Date(row.created_at).toLocaleString()} ·{" "}
              {row.actor_email ?? "system"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <Section title="Event">
            <KeyValueGrid
              rows={[
                ["Entity type", typeLabel],
                ["Entity id", row.entity_id ?? "—"],
                ["Action", row.action],
                ["When", new Date(row.created_at).toLocaleString()],
                ["Actor", row.actor_email ?? "system"],
                ["Actor name", row.actor_name ?? "—"],
              ]}
            />
          </Section>

          {row.note && (
            <Section title="Note">
              <p className="rounded-md border border-border/60 bg-muted/30 p-3 text-xs text-foreground whitespace-pre-wrap">
                {row.note}
              </p>
            </Section>
          )}

          <Section title="Changes">
            <ChangesViewer changes={row.changes} />
          </Section>
        </div>

        {/* Footer */}
        {sectionHref && (
          <div className="border-t border-border px-4 py-3">
            <a
              href={sectionHref}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
            >
              <ExternalLink size={12} />
              Open {typeLabel.toLowerCase()} section
            </a>
          </div>
        )}
      </aside>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Subcomponents
// ---------------------------------------------------------------------------

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h3>
      {children}
    </div>
  )
}

function KeyValueGrid({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl className="grid grid-cols-[140px_1fr] gap-y-1.5 text-xs">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="break-all text-foreground">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function ChangesViewer({ changes }: { changes: Record<string, unknown> }) {
  if (!changes || Object.keys(changes).length === 0) {
    return (
      <p className="rounded-md border border-border/60 bg-muted/20 p-3 text-xs italic text-muted-foreground">
        No structured changes were recorded for this event.
      </p>
    )
  }
  let pretty = ""
  try {
    pretty = JSON.stringify(changes, null, 2)
  } catch {
    pretty = String(changes)
  }
  return (
    <pre className="max-h-[480px] overflow-auto rounded-md border border-border/60 bg-muted/20 p-3 font-mono text-[11px] leading-snug text-foreground">
      {pretty}
    </pre>
  )
}

// Map an entity_type to the admin section URL where the underlying
// row lives, so the drawer can offer a "go look at it" deep link.
// Entity ids that don't map cleanly (or sections not yet implemented)
// just don't get a link — better than dead-ending the user.
function entityToSectionHref(entityType: string): string | null {
  switch (entityType) {
    case "product":
      return "/admin/store"
    case "coupon":
      return "/admin/coupons"
    case "content_block":
      return "/admin/content"
    case "employee":
      return "/admin/employees"
    case "preorder":
      return "/admin/preorders"
    case "feature_flag":
    case "tier_entitlement":
    case "app_config":
      return "/admin/controls"
    case "admin_setting":
      return "/admin/settings"
    default:
      return null
  }
}
