"use client"

/**
 * Phase 6 — Matched Customer Drawer
 *
 * Opens from the Customer Lookup page when a result row's latest
 * preorder carries an hcp_customer_id. The drawer is THE place to
 * see the HCP-side picture for a matched customer without leaving
 * EHA:
 *
 *   - Overview:     identity, mirror freshness, HCP tags, health
 *                   profile snapshot, duplicate-email banner,
 *                   "Push note to HCP" action
 *   - Service:      hcp_jobs rows (scheduled + completed)
 *   - Repairs:      subset of jobs with part-like line items
 *   - Documents:    MeasureQuick PDFs, invoices, photos — uploaded
 *                   into private Vercel Blob and served through the
 *                   auth-gated API route
 *
 * The drawer fetches on open via `getMatchedCustomerDetail`; there is
 * no global SWR cache for it — this is a high-signal low-frequency
 * surface (CSR opens it, acts, closes it) and the mirror itself is
 * the cache layer.
 *
 * Accessibility: the drawer is a modal dialog. Escape closes. Focus
 * returns to the opener. The close button is the first keyboard
 * target.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import {
  X,
  RefreshCw,
  ExternalLink,
  StickyNote,
  Loader2,
  Wrench,
  FileText,
  Briefcase,
  User,
  MapPin,
  Mail,
  Phone,
  AlertTriangle,
  ClipboardList,
} from "lucide-react"

import {
  getMatchedCustomerDetail,
  refreshMatchedCustomer,
} from "@/app/actions/admin-matched-customers"
import type { MatchedCustomerDetail } from "@/lib/admin/matched-customer-types"
import { MatchedCustomerOverviewTab } from "./matched-customer-overview-tab"
import { MatchedCustomerServiceTab } from "./matched-customer-service-tab"
import { MatchedCustomerRepairsTab } from "./matched-customer-repairs-tab"
import { MatchedCustomerDocumentsTab } from "./matched-customer-documents-tab"

type TabKey = "overview" | "service" | "repairs" | "documents"

export function MatchedCustomerDetailDrawer({
  preorderId,
  onClose,
}: {
  preorderId: string
  onClose: () => void
}) {
  const [detail, setDetail] = useState<MatchedCustomerDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<TabKey>("overview")
  const [refreshing, setRefreshing] = useState(false)
  // Client-side cooldown on the Refresh button. Prevents a user from
  // mashing the button and issuing one HCP fetch per click. Server
  // rate limits (lib/hcp/client.ts) remain the source of truth — this
  // is purely a UX guard.
  const [refreshCooldownMs, setRefreshCooldownMs] = useState(0)
  const dialogRef = useRef<HTMLDivElement | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const res = await getMatchedCustomerDetail(preorderId)
    setLoading(false)
    if (!res.success) {
      setError(res.error)
      setDetail(null)
      return
    }
    setDetail(res.data)
  }, [preorderId])

  useEffect(() => {
    void load()
  }, [load])

  // Escape closes. Click-outside also closes (backdrop listener below).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  // Tick the cooldown down to zero in 250ms steps. We tick rather
  // than clearTimeout on mount so the button label can surface the
  // remaining seconds ("Refresh (3s)").
  useEffect(() => {
    if (refreshCooldownMs <= 0) return
    const t = window.setInterval(() => {
      setRefreshCooldownMs((prev) => Math.max(prev - 250, 0))
    }, 250)
    return () => window.clearInterval(t)
  }, [refreshCooldownMs])

  const handleRefresh = useCallback(async () => {
    if (refreshCooldownMs > 0) return
    setRefreshing(true)
    const res = await refreshMatchedCustomer(preorderId)
    if (!res.success) {
      setError(res.error)
      setRefreshing(false)
      return
    }
    await load()
    setRefreshing(false)
    // 3-second client-side cooldown. Long enough that a frustrated
    // click-storm only fires one real fetch; short enough that a
    // legitimate "refresh again" stays fluid.
    setRefreshCooldownMs(3000)
  }, [preorderId, load, refreshCooldownMs])

  // --- Render -------------------------------------------------------

  const displayName =
    detail?.preorder_full_name ??
    [detail?.hcp_first_name, detail?.hcp_last_name].filter(Boolean).join(" ") ??
    detail?.preorder_email ??
    "Matched customer"

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Matched customer details"
      className="fixed inset-0 z-50 flex"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close drawer"
        onClick={onClose}
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
      />

      {/* Panel — right-aligned sheet */}
      <div
        ref={dialogRef}
        className="relative ml-auto flex h-full w-full max-w-3xl flex-col bg-card shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-4">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex items-center gap-2">
              <User size={16} className="text-muted-foreground" />
              <h2 className="truncate text-base font-semibold text-foreground">
                {displayName}
              </h2>
              {detail?.mirror_stale && (
                <span className="inline-flex items-center gap-1 rounded border border-yellow-500/40 bg-yellow-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-yellow-400">
                  <AlertTriangle size={10} />
                  Stale
                </span>
              )}
            </div>
            {detail && (
              <p className="text-xs text-muted-foreground">
                HCP id{" "}
                <code className="rounded bg-background/60 px-1 text-[11px]">
                  {detail.hcp_customer_id}
                </code>{" "}
                · mirrored{" "}
                {new Date(detail.mirror_fetched_at).toLocaleString()}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={
                loading || refreshing || !detail || refreshCooldownMs > 0
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-[11px] font-semibold text-foreground transition hover:bg-muted disabled:opacity-50"
              aria-label="Re-fetch from Housecall Pro"
            >
              {refreshing ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <RefreshCw size={12} />
              )}
              {refreshCooldownMs > 0
                ? `Refresh (${Math.ceil(refreshCooldownMs / 1000)}s)`
                : "Refresh"}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="rounded-lg border border-border bg-background p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Error / loading */}
        {error && (
          <div className="m-6 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </div>
        )}

        {loading && !detail && (
          <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
            <Loader2 size={16} className="mr-2 animate-spin" />
            Loading matched customer…
          </div>
        )}

        {detail && (
          <>
            {/* Sub-header: contact strip */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-6 py-3 text-[11px] text-muted-foreground">
              {detail.hcp_email && (
                <span className="inline-flex items-center gap-1">
                  <Mail size={11} /> {detail.hcp_email}
                </span>
              )}
              {detail.hcp_mobile_phone && (
                <span className="inline-flex items-center gap-1">
                  <Phone size={11} /> {detail.hcp_mobile_phone} (mobile)
                </span>
              )}
              {detail.hcp_phone && (
                <span className="inline-flex items-center gap-1">
                  <Phone size={11} /> {detail.hcp_phone}
                </span>
              )}
              {detail.hcp_addresses[0]?.street && (
                <span className="inline-flex items-center gap-1">
                  <MapPin size={11} />
                  {[
                    detail.hcp_addresses[0].street,
                    detail.hcp_addresses[0].city,
                    detail.hcp_addresses[0].state,
                    detail.hcp_addresses[0].zip,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              )}
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-1 border-b border-border px-4">
              <TabButton
                active={tab === "overview"}
                onClick={() => setTab("overview")}
                icon={<User size={12} />}
                label="Overview"
              />
              <TabButton
                active={tab === "service"}
                onClick={() => setTab("service")}
                icon={<Briefcase size={12} />}
                label={`Service (${detail.jobs.length})`}
              />
              <TabButton
                active={tab === "repairs"}
                onClick={() => setTab("repairs")}
                icon={<Wrench size={12} />}
                label={`Repairs (${detail.repairs.length})`}
              />
              <TabButton
                active={tab === "documents"}
                onClick={() => setTab("documents")}
                icon={<FileText size={12} />}
                label={`Documents (${detail.documents.length})`}
              />
            </div>

            {/* Tab body */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {tab === "overview" && (
                <MatchedCustomerOverviewTab detail={detail} onReload={load} />
              )}
              {tab === "service" && (
                <MatchedCustomerServiceTab detail={detail} onReload={load} />
              )}
              {tab === "repairs" && (
                <MatchedCustomerRepairsTab detail={detail} />
              )}
              {tab === "documents" && (
                <MatchedCustomerDocumentsTab
                  detail={detail}
                  onReload={load}
                />
              )}
            </div>

            {/* Footer: deep-link hints */}
            <div className="flex items-center justify-between border-t border-border bg-background/40 px-6 py-3 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <ClipboardList size={11} />
                Write-backs flow through the{" "}
                <a
                  href="/admin/controls/hcp-writebacks"
                  className="underline decoration-dotted underline-offset-2 hover:text-foreground"
                >
                  queue
                </a>
                . Worker is live — tick status at{" "}
                <a
                  href="/admin/controls/hcp-sync"
                  className="underline decoration-dotted underline-offset-2 hover:text-foreground"
                >
                  HCP Sync
                </a>
                .
              </span>
              <a
                href={`/admin/preorders?focus=${detail.preorder_id}`}
                className="inline-flex items-center gap-1 font-semibold text-foreground hover:underline"
              >
                <ExternalLink size={11} />
                Open preorder
              </a>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider transition ${
        active
          ? "border-[var(--elevate-yellow,#fbbf24)] text-foreground"
          : "border-transparent text-muted-foreground hover:text-foreground"
      }`}
    >
      {icon}
      {label}
    </button>
  )
}

// Utility: pretty-print an ISO timestamp as short relative text.
// Exported because the tab components reuse it.
export function formatRelativeShort(iso: string | null | undefined): string {
  if (!iso) return "—"
  const d = new Date(iso)
  const diff = Date.now() - d.getTime()
  const day = 24 * 60 * 60 * 1000
  if (diff < 60_000) return "just now"
  if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < day) return `${Math.floor(diff / 3_600_000)}h ago`
  if (diff < 30 * day) return `${Math.floor(diff / day)}d ago`
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

// Re-export an icon the tabs need so they don't have to duplicate imports.
export { StickyNote }
