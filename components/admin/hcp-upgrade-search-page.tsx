"use client"

/**
 * HCP-only upgrade search surface.
 *
 * The admin types a name/phone/email. We search HCP directly (not
 * the mirror) and surface only candidates NOT already matched to an
 * EHA preorder. The admin clicks "Upgrade to EHA" on any candidate
 * to insert a preorder row with source='in_app_upgrade' and jump
 * straight into the matched-customer drawer.
 *
 * Distinct from `/admin/customers` in one important way: that page
 * never touches the HCP API at search time; it only searches our
 * own DB. This page does the opposite — it's the one place where a
 * CSR can pull a net-new customer out of HCP into EHA.
 */

import { useCallback, useRef, useState, useTransition } from "react"
import { Search, UserPlus, Loader2, AlertTriangle, Link2 } from "lucide-react"

import {
  searchHcpOnly,
  upgradeHcpCustomerToEha,
  type HcpUpgradeCandidate,
} from "@/app/actions/admin-hcp-upgrade"
import { MatchedCustomerDetailDrawer } from "./matched-customer-detail-drawer"

export function HcpUpgradeSearchPage() {
  const [query, setQuery] = useState("")
  const [candidates, setCandidates] = useState<HcpUpgradeCandidate[]>([])
  const [filteredCount, setFilteredCount] = useState(0)
  const [err, setErr] = useState<string | null>(null)
  const [touched, setTouched] = useState(false)
  const [isSearching, startSearch] = useTransition()
  const [drawerPreorderId, setDrawerPreorderId] = useState<string | null>(null)
  // Sequence guard — searches go through HCP's API so we defend
  // against out-of-order responses the same way the main lookup
  // page does.
  const seqRef = useRef(0)

  const runSearch = useCallback(() => {
    const trimmed = query.trim()
    if (trimmed.length < 2) {
      setCandidates([])
      setFilteredCount(0)
      setErr(null)
      return
    }
    setTouched(true)
    const mySeq = ++seqRef.current
    startSearch(async () => {
      setErr(null)
      const res = await searchHcpOnly(trimmed)
      if (mySeq !== seqRef.current) return
      if (!res.success) {
        setErr(res.error)
        setCandidates([])
        setFilteredCount(0)
        return
      }
      setCandidates(res.data.candidates)
      setFilteredCount(res.data.filtered_already_matched)
    })
  }, [query])

  const handleUpgraded = useCallback((preorderId: string) => {
    setDrawerPreorderId(preorderId)
    // Remove the upgraded row from the local list so the admin can
    // tell at a glance which ones they've already handled.
    // We don't re-run the search — the admin will close the drawer
    // and may want to keep scanning.
  }, [])

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Upgrade HCP Customer to EHA
        </h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Search Housecall Pro directly. Matches that already have a preorder
          in EHA are filtered out — use the main Customer Lookup for those.
        </p>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          runSearch()
        }}
        className="flex items-center gap-2"
      >
        <div className="relative flex-1">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name, email, or phone"
            aria-label="Search Housecall Pro"
            className="w-full rounded-md border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
          />
        </div>
        <button
          type="submit"
          disabled={isSearching || query.trim().length < 2}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
        >
          {isSearching ? <Loader2 size={12} className="animate-spin" /> : <Search size={12} />}
          Search HCP
        </button>
      </form>

      {err && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
          <AlertTriangle size={12} className="mt-0.5 flex-none" />
          <span>{err}</span>
        </div>
      )}

      {!err && touched && !isSearching && candidates.length === 0 && (
        <div className="rounded-md border border-border bg-background/40 p-4 text-center text-xs text-muted-foreground">
          No HCP-only matches.
          {filteredCount > 0 && (
            <>
              {" "}
              ({filteredCount} HCP result
              {filteredCount === 1 ? "" : "s"} already in EHA — search there
              instead.)
            </>
          )}
        </div>
      )}

      {candidates.length > 0 && (
        <div className="flex flex-col gap-2">
          {filteredCount > 0 && (
            <p className="text-[11px] text-muted-foreground">
              {filteredCount} result{filteredCount === 1 ? "" : "s"} hidden —
              already matched to an EHA preorder.
            </p>
          )}
          {candidates.map((c) => (
            <HcpCandidateRow
              key={c.hcp_id}
              candidate={c}
              onUpgraded={handleUpgraded}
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

function HcpCandidateRow({
  candidate,
  onUpgraded,
}: {
  candidate: HcpUpgradeCandidate
  onUpgraded: (preorderId: string) => void
}) {
  const [isUpgrading, startUpgrade] = useTransition()
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const handleUpgrade = useCallback(() => {
    startUpgrade(async () => {
      setErr(null)
      const res = await upgradeHcpCustomerToEha({
        hcpId: candidate.hcp_id,
        fullName: candidate.full_name,
        email: candidate.email,
        phone: candidate.phone,
      })
      if (!res.success) {
        setErr(res.error)
        return
      }
      setDone(true)
      onUpgraded(res.data.preorder_id)
    })
  }, [candidate, onUpgraded])

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-background/60 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold text-foreground">
              {candidate.full_name || "Unnamed HCP customer"}
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
              <Link2 size={9} />
              {candidate.hcp_id.slice(0, 8)}
            </span>
            {candidate.company && (
              <span className="truncate text-[11px] text-muted-foreground">
                {candidate.company}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
            {candidate.email && <span className="truncate">{candidate.email}</span>}
            {candidate.phone && <span>{candidate.phone}</span>}
            {candidate.primary_address && (
              <span className="truncate">{candidate.primary_address}</span>
            )}
          </div>
          {candidate.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {candidate.tags.slice(0, 6).map((t) => (
                <span
                  key={t}
                  className="rounded-sm border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground"
                >
                  {t}
                </span>
              ))}
              {candidate.tags.length > 6 && (
                <span className="text-[10px] text-muted-foreground">
                  +{candidate.tags.length - 6}
                </span>
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={handleUpgrade}
          disabled={isUpgrading || done}
          className="inline-flex flex-none items-center gap-1.5 self-start rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1.5 text-[11px] font-semibold text-primary transition hover:bg-primary/20 disabled:opacity-60"
        >
          {isUpgrading ? (
            <Loader2 size={11} className="animate-spin" />
          ) : (
            <UserPlus size={11} />
          )}
          {done ? "Upgraded" : "Upgrade to EHA"}
        </button>
      </div>
      {err && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-[11px] text-destructive">
          <AlertTriangle size={11} className="mt-0.5 flex-none" />
          <span>{err}</span>
        </div>
      )}
    </div>
  )
}
