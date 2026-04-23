"use client"

/**
 * Customer Lookup — the fast office-support console.
 *
 * Built around the use case: a CSR is on the phone with a customer and
 * needs to find them in seconds. One search box, instant debounced
 * results, cards dense with context, and quick-action buttons that
 * jump to where the real work happens (full user management, preorder
 * detail, etc.) rather than duplicating it here.
 *
 * Phase 2 scope: search + result cards + deep-links.
 * Phase 3+ will wire the action buttons (Apply Coupon, Upgrade Tier)
 * to the coupon and tier systems once those tables exist.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import {
  Search,
  Phone,
  Mail,
  MapPin,
  ExternalLink,
  UserPlus,
  StickyNote,
  KeyRound,
  Ticket,
  ShoppingBag,
  TrendingUp,
  Loader2,
  User,
  Link2,
} from "lucide-react"
import { searchCustomers } from "@/app/actions/admin-customers"
import type { CustomerLookupResult } from "@/lib/admin/customer-types"
import { MatchedCustomerDetailDrawer } from "./matched-customer-detail-drawer"

// Debounce keeps the action invocation rate sane while the CSR is still
// typing. 250ms is the sweet spot -- fast enough to feel live, slow
// enough not to fire three queries on every burst of keystrokes.
const DEBOUNCE_MS = 250

export function CustomerLookupPage() {
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<CustomerLookupResult[]>([])
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [touched, setTouched] = useState(false)
  // Phase 6: the matched customer drawer is controlled at the page
  // level so a single instance is mounted regardless of how many
  // result cards exist. Cards open the drawer for their own preorder
  // id; closing clears the state.
  const [drawerPreorderId, setDrawerPreorderId] = useState<string | null>(null)
  const timerRef = useRef<number | null>(null)
  // Sequence guard: discard stale responses if the user keeps typing
  // faster than the server can respond.
  const seqRef = useRef(0)

  const runSearch = useCallback(async (q: string) => {
    const mySeq = ++seqRef.current
    if (q.trim().length < 2) {
      setResults([])
      setSearching(false)
      return
    }
    setSearching(true)
    setError(null)
    const res = await searchCustomers(q)
    if (mySeq !== seqRef.current) return // superseded
    setSearching(false)
    if (!res.success) {
      setError(res.error)
      setResults([])
      return
    }
    setResults(res.data)
  }, [])

  useEffect(() => {
    setTouched(true)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      void runSearch(query)
    }, DEBOUNCE_MS)
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [query, runSearch])

  const hasQuery = query.trim().length >= 2

  return (
    <div className="flex flex-col gap-6">
      {/* Search box */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-muted-foreground">
            Find a customer
          </span>
          {/* Phase 6: escape hatch to the HCP-only search for legacy
              customers that don't exist in EHA yet. */}
          <Link
            href="/admin/customers/upgrade"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background/60 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground transition hover:text-foreground"
          >
            <UserPlus size={10} />
            Upgrade HCP customer
          </Link>
        </div>
        <label className="flex flex-col gap-2">
          <div className="relative">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name, email, phone, address, or zip..."
              aria-label="Search customers"
              className="w-full rounded-xl border border-border bg-background py-3 pl-10 pr-10 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-[var(--elevate-yellow,#fbbf24)] focus:outline-none focus:ring-1 focus:ring-[var(--elevate-yellow,#fbbf24)]/40"
            />
            {searching && (
              <Loader2
                size={16}
                className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground"
              />
            )}
          </div>
        </label>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Type at least 2 characters. Searches across accounts AND preorder leads,
          even ones without a full user record yet.
        </p>
      </div>

      {/* Results region */}
      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          {error}
        </div>
      )}

      {!hasQuery ? (
        <EmptyState
          title="Start typing to search"
          body="Name, email, phone, street, or zip all work. Partial matches are fine."
        />
      ) : searching && results.length === 0 ? (
        <EmptyState title="Searching..." body="One moment." />
      ) : results.length === 0 && touched ? (
        <EmptyState
          title="No customers found"
          body={`Nothing matched "${query}". Check spelling or try a partial phone number.`}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {results.map((r) => (
            <CustomerCard
              key={r.key}
              result={r}
              onOpenHcpDrawer={setDrawerPreorderId}
            />
          ))}
        </div>
      )}

      {drawerPreorderId && (
        <MatchedCustomerDetailDrawer
          preorderId={drawerPreorderId}
          onClose={() => setDrawerPreorderId(null)}
        />
      )}
    </div>
  )
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-background/50 p-12 text-center">
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <p className="max-w-sm text-xs text-muted-foreground">{body}</p>
    </div>
  )
}

// Tier-colored badge matching the style of the User Management page so
// admins don't have to learn two color vocabularies.
function TierBadge({ tier }: { tier: string | null }) {
  if (!tier) {
    return (
      <span className="rounded-md border border-border bg-background/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
        Lead
      </span>
    )
  }
  const classes: Record<string, string> = {
    admin: "border-destructive/40 bg-destructive/10 text-destructive",
    employee: "border-blue-500/30 bg-blue-500/10 text-blue-400",
    vip: "border-[var(--elevate-yellow,#fbbf24)]/40 bg-[var(--elevate-yellow,#fbbf24)]/10 text-[var(--elevate-yellow,#fbbf24)]",
    paid: "border-green-500/30 bg-green-500/10 text-green-400",
    free: "border-border bg-background/60 text-muted-foreground",
  }
  return (
    <span
      className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
        classes[tier] ?? "border-border bg-background/60 text-muted-foreground"
      }`}
    >
      {tier}
    </span>
  )
}

function StatusBadge({ status }: { status: string | null }) {
  if (!status) return null
  const colors: Record<string, string> = {
    pending: "border-yellow-500/30 bg-yellow-500/10 text-yellow-400",
    pending_payment: "border-yellow-500/30 bg-yellow-500/10 text-yellow-400",
    invoiced: "border-blue-500/30 bg-blue-500/10 text-blue-400",
    paid: "border-green-500/30 bg-green-500/10 text-green-400",
    fulfilled: "border-green-500/30 bg-green-500/10 text-green-400",
    payment_failed: "border-destructive/40 bg-destructive/10 text-destructive",
    cancelled: "border-border bg-background/60 text-muted-foreground",
    refunded: "border-border bg-background/60 text-muted-foreground",
  }
  return (
    <span
      className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
        colors[status] ?? "border-border bg-background/60 text-muted-foreground"
      }`}
    >
      {status.replace("_", " ")}
    </span>
  )
}

function formatRelative(iso: string | null): string {
  if (!iso) return "never"
  const d = new Date(iso)
  const diff = Date.now() - d.getTime()
  const day = 24 * 60 * 60 * 1000
  if (diff < day) return "today"
  if (diff < 2 * day) return "yesterday"
  if (diff < 7 * day) return `${Math.floor(diff / day)} days ago`
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
}

function CustomerCard({
  result,
  onOpenHcpDrawer,
}: {
  result: CustomerLookupResult
  onOpenHcpDrawer: (preorderId: string) => void
}) {
  const displayName = result.full_name || result.email || result.phone || "Unknown"

  // Quick-action buttons. Ones that route to existing surfaces are
  // enabled; coupon/tier actions are disabled until Phase 3 ships
  // their backing tables. We show them all so the eventual UX is
  // predictable.
  const profileHref = result.user_id ? `/admin/users?focus=${result.user_id}` : null
  const preorderHref = result.latest_preorder_id
    ? `/admin/preorders?focus=${result.latest_preorder_id}`
    : null
  // Phase 6: the HCP-data drawer is only meaningful once the preorder
  // row carries an HCP customer id. On lead-only rows or paid rows
  // still waiting on the Zap, the button shows as disabled with an
  // explanatory tooltip so the CSR knows it isn't broken.
  const hasHcpMatch = Boolean(
    result.latest_preorder_id && result.latest_preorder_hcp_customer_id,
  )

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 hover:border-[var(--elevate-yellow,#fbbf24)]/30">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-background/60 text-muted-foreground">
            <User size={18} />
          </div>
          <div className="flex flex-col">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-foreground">{displayName}</p>
              <TierBadge tier={result.tier} />
              {result.preorder_count > 0 && (
                <span className="rounded-md border border-border bg-background/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {result.preorder_count} preorder
                  {result.preorder_count === 1 ? "" : "s"}
                </span>
              )}
              <StatusBadge status={result.latest_preorder_status} />
              {hasHcpMatch && (
                <span
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--elevate-yellow,#fbbf24)]/40 bg-[var(--elevate-yellow,#fbbf24)]/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--elevate-yellow,#fbbf24)]"
                  title={`Matched to HCP customer ${result.latest_preorder_hcp_customer_id}`}
                >
                  <Link2 size={10} />
                  HCP matched
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              {result.email && (
                <span className="inline-flex items-center gap-1">
                  <Mail size={11} />
                  {result.email}
                </span>
              )}
              {result.phone && (
                <span className="inline-flex items-center gap-1">
                  <Phone size={11} />
                  {result.phone}
                </span>
              )}
              {(result.address || result.city || result.zip) && (
                <span className="inline-flex items-center gap-1">
                  <MapPin size={11} />
                  {[result.address, result.city, result.state, result.zip]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 text-[11px] text-muted-foreground">
          {result.credits !== null && result.credits > 0 && (
            <span className="font-semibold text-[var(--elevate-yellow,#fbbf24)]">
              ${result.credits.toFixed(2)} credits
            </span>
          )}
          {result.last_sign_in_at && (
            <span>Last sign-in {formatRelative(result.last_sign_in_at)}</span>
          )}
          {result.latest_assigned_name && (
            <span>Rep: {result.latest_assigned_name}</span>
          )}
        </div>
      </div>

      {/* Action row */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        {profileHref ? (
          <Link
            href={profileHref}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-[11px] font-semibold text-foreground hover:bg-muted"
          >
            <ExternalLink size={12} />
            Open profile
          </Link>
        ) : (
          <button
            type="button"
            disabled
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/40 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground opacity-60"
            title="This is a lead only — no user account yet"
          >
            <UserPlus size={12} />
            Promote to account
          </button>
        )}
        {preorderHref && (
          <Link
            href={preorderHref}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-[11px] font-semibold text-foreground hover:bg-muted"
          >
            <ShoppingBag size={12} />
            Latest preorder
          </Link>
        )}
        {hasHcpMatch ? (
          <button
            type="button"
            onClick={() => onOpenHcpDrawer(result.latest_preorder_id as string)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--elevate-yellow,#fbbf24)]/40 bg-[var(--elevate-yellow,#fbbf24)]/10 px-3 py-1.5 text-[11px] font-semibold text-[var(--elevate-yellow,#fbbf24)] hover:bg-[var(--elevate-yellow,#fbbf24)]/20"
            aria-label="Open HCP data drawer"
          >
            <Link2 size={12} />
            HCP data
          </button>
        ) : (
          <button
            type="button"
            disabled
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/40 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground opacity-60"
            title={
              result.latest_preorder_id
                ? "HCP id not on the preorder row yet — the Zap writes it after payment clears."
                : "No preorder on file, so nothing to match."
            }
          >
            <Link2 size={12} />
            HCP data
          </button>
        )}
        <Link
          href="/admin/preorders"
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-[11px] font-semibold text-foreground hover:bg-muted"
        >
          <ShoppingBag size={12} />
          Create preorder
        </Link>
        <button
          type="button"
          disabled
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/40 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground opacity-60"
          title="Phase 3 — notes table"
        >
          <StickyNote size={12} />
          Add note
        </button>
        <button
          type="button"
          disabled
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/40 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground opacity-60"
          title="Phase 3 — password reset action"
        >
          <KeyRound size={12} />
          Send reset
        </button>
        <button
          type="button"
          disabled
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/40 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground opacity-60"
          title="Phase 3 — coupons table"
        >
          <Ticket size={12} />
          Apply coupon
        </button>
        <button
          type="button"
          disabled
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/40 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground opacity-60"
          title="Phase 3 — tier entitlements"
        >
          <TrendingUp size={12} />
          Upgrade tier
        </button>
      </div>
    </div>
  )
}
