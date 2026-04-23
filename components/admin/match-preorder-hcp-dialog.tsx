"use client"

import { useEffect, useState, useTransition } from "react"
import { X, Search, UserPlus, Link2, Loader2 } from "lucide-react"
import {
  matchPreorderToHcpAction,
  searchHcpForMatchAction,
  type HcpMatchCandidate,
} from "@/app/actions/admin-preorder-hcp"
import type { PreorderRow } from "@/lib/admin/preorder-types"

/**
 * Dialog surfaced from the preorder drawer when an admin needs to push
 * an unmatched preorder into Housecall Pro. Two tabs:
 *
 *   Create new  — POST a brand-new HCP customer using the preorder's
 *                 contact fields. Default path.
 *   Link existing — live HCP search; admin picks the right existing
 *                   customer and we stamp the id on the preorder.
 *
 * Both tabs share a "Also create kickoff job for install window"
 * checkbox because a kickoff job is what makes /tech/my-jobs assignable
 * downstream. It defaults ON — the whole reason this dialog exists is
 * to unblock tech dispatch, and leaving it OFF strands the work the
 * same way no-match does.
 */

type Props = {
  open: boolean
  preorder: PreorderRow | null
  onClose: () => void
  onMatched: () => void
}

type Tab = "create" | "link"

export function MatchPreorderHcpDialog({
  open,
  preorder,
  onClose,
  onMatched,
}: Props) {
  const [tab, setTab] = useState<Tab>("create")
  const [createKickoffJob, setCreateKickoffJob] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  // Link-tab state
  const [query, setQuery] = useState("")
  const [candidates, setCandidates] = useState<HcpMatchCandidate[]>([])
  const [isSearching, startSearch] = useTransition()
  const [searchedOnce, setSearchedOnce] = useState(false)

  // Reset everything whenever the dialog reopens.
  useEffect(() => {
    if (!open) return
    setTab("create")
    setCreateKickoffJob(true)
    setErrorMsg(null)
    setQuery(defaultQuery(preorder))
    setCandidates([])
    setSearchedOnce(false)
  }, [open, preorder])

  // Lock page scroll while the dialog is open.
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  if (!open || !preorder) return null

  function runSearch() {
    const q = query.trim()
    if (q.length < 2 || !preorder) return
    setErrorMsg(null)
    startSearch(async () => {
      const res = await searchHcpForMatchAction({ query: q })
      setSearchedOnce(true)
      if (!res.success) {
        setErrorMsg(res.error)
        setCandidates([])
        return
      }
      setCandidates(res.data)
    })
  }

  function handleCreate() {
    if (!preorder) return
    setErrorMsg(null)
    startTransition(async () => {
      const res = await matchPreorderToHcpAction({
        preorderId: preorder.id,
        mode: "create",
        createKickoffJob,
      })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMatched()
      onClose()
    })
  }

  function handleLink(candidate: HcpMatchCandidate) {
    if (!preorder) return
    setErrorMsg(null)
    startTransition(async () => {
      const res = await matchPreorderToHcpAction({
        preorderId: preorder.id,
        mode: "link",
        hcpCustomerId: candidate.id,
        createKickoffJob,
      })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMatched()
      onClose()
    })
  }

  const contactMissing =
    !preorder.email?.trim() && !preorder.phone?.trim()

  return (
    <>
      <div
        className="fixed inset-0 bg-background/80 backdrop-blur-sm z-[60]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-label="Match preorder to Housecall Pro"
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-lg max-h-[90vh] overflow-y-auto bg-card border border-border/60 rounded-xl shadow-2xl z-[70]"
      >
        {/* Header */}
        <div className="sticky top-0 bg-card/95 backdrop-blur-md border-b border-border/60 px-5 py-3.5 flex items-center justify-between">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-foreground truncate">
              Match to Housecall Pro
            </h2>
            <p className="text-[11px] text-muted-foreground truncate">
              {preorder.full_name || preorder.email} · Preorder #
              {preorder.id.slice(0, 8)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            aria-label="Close dialog"
          >
            <X size={16} />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-4">
          <div className="flex items-center gap-1 rounded-lg bg-secondary p-1">
            <TabBtn
              active={tab === "create"}
              onClick={() => setTab("create")}
              icon={<UserPlus size={12} />}
              label="Create new"
            />
            <TabBtn
              active={tab === "link"}
              onClick={() => setTab("link")}
              icon={<Link2 size={12} />}
              label="Link existing"
            />
          </div>
        </div>

        <div className="px-5 py-4 space-y-4">
          {errorMsg && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMsg}
            </div>
          )}

          {tab === "create" ? (
            <CreateTab
              preorder={preorder}
              contactMissing={contactMissing}
              createKickoffJob={createKickoffJob}
              setCreateKickoffJob={setCreateKickoffJob}
              onCreate={handleCreate}
              onCancel={onClose}
              isPending={isPending}
            />
          ) : (
            <LinkTab
              query={query}
              setQuery={setQuery}
              runSearch={runSearch}
              isSearching={isSearching}
              searchedOnce={searchedOnce}
              candidates={candidates}
              onPick={handleLink}
              createKickoffJob={createKickoffJob}
              setCreateKickoffJob={setCreateKickoffJob}
              isPending={isPending}
            />
          )}
        </div>
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// Tab buttons
// ---------------------------------------------------------------------------
function TabBtn({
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
      onClick={onClick}
      className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${
        active
          ? "bg-card text-foreground shadow-sm"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {icon}
      {label}
    </button>
  )
}

// ---------------------------------------------------------------------------
// Create tab body
// ---------------------------------------------------------------------------
function CreateTab({
  preorder,
  contactMissing,
  createKickoffJob,
  setCreateKickoffJob,
  onCreate,
  onCancel,
  isPending,
}: {
  preorder: PreorderRow
  contactMissing: boolean
  createKickoffJob: boolean
  setCreateKickoffJob: (v: boolean) => void
  onCreate: () => void
  onCancel: () => void
  isPending: boolean
}) {
  const hasWindow = !!preorder.install_target_start
  return (
    <>
      <p className="text-[11px] text-muted-foreground leading-relaxed">
        A new customer will be created in Housecall Pro using the preorder&apos;s
        contact and address fields shown below. If your customer already exists
        in HCP, use <span className="font-semibold">Link existing</span> instead.
      </p>

      <div className="rounded-lg border border-border/60 bg-background p-3 space-y-1.5">
        <ReviewRow label="Name" value={displayName(preorder)} />
        <ReviewRow label="Email" value={preorder.email || "—"} />
        <ReviewRow label="Phone" value={preorder.phone || "—"} />
        <ReviewRow label="Address" value={displayAddress(preorder)} />
      </div>

      {contactMissing && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] text-destructive">
          This preorder has no email or phone. HCP requires at least one to
          create a customer. Close this dialog, fill contact info, save, then
          try again.
        </div>
      )}

      <label className="flex items-start gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={createKickoffJob}
          onChange={(e) => setCreateKickoffJob(e.target.checked)}
          className="mt-0.5 h-3.5 w-3.5 rounded border-border/60 bg-background text-primary focus:ring-primary"
        />
        <span className="text-[11px] text-foreground leading-relaxed">
          <span className="font-semibold">Also create a kickoff job</span>
          {hasWindow ? " for the install window on the preorder. " : ". "}
          <span className="text-muted-foreground">
            Required for tech assignment — without a job there&apos;s nothing
            to assign.
          </span>
        </span>
      </label>

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 rounded-md border border-border/60 text-[11px] font-semibold text-foreground hover:bg-secondary transition-colors"
          disabled={isPending}
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onCreate}
          disabled={isPending || contactMissing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
        >
          {isPending ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <UserPlus size={12} />
          )}
          Create HCP customer
        </button>
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// Link tab body
// ---------------------------------------------------------------------------
function LinkTab({
  query,
  setQuery,
  runSearch,
  isSearching,
  searchedOnce,
  candidates,
  onPick,
  createKickoffJob,
  setCreateKickoffJob,
  isPending,
}: {
  query: string
  setQuery: (v: string) => void
  runSearch: () => void
  isSearching: boolean
  searchedOnce: boolean
  candidates: HcpMatchCandidate[]
  onPick: (c: HcpMatchCandidate) => void
  createKickoffJob: boolean
  setCreateKickoffJob: (v: boolean) => void
  isPending: boolean
}) {
  return (
    <>
      <p className="text-[11px] text-muted-foreground leading-relaxed">
        Search Housecall Pro by name, email, phone, or address. Click a
        matching customer to link this preorder to them — no new HCP customer
        will be created.
      </p>

      <div className="flex items-center gap-2">
        <div className="flex-1 relative">
          <Search
            size={12}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                runSearch()
              }
            }}
            placeholder="Name, email, phone…"
            className="w-full pl-7 pr-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground placeholder:text-muted-foreground focus:border-primary outline-none"
          />
        </div>
        <button
          type="button"
          onClick={runSearch}
          disabled={isSearching || query.trim().length < 2}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
        >
          {isSearching ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <Search size={12} />
          )}
          Search
        </button>
      </div>

      <div className="max-h-64 overflow-y-auto rounded-lg border border-border/60 bg-background">
        {!searchedOnce && (
          <div className="p-4 text-center text-[11px] text-muted-foreground italic">
            Enter a name or email and press Search.
          </div>
        )}
        {searchedOnce && candidates.length === 0 && !isSearching && (
          <div className="p-4 text-center text-[11px] text-muted-foreground italic">
            No HCP customers match that query.
          </div>
        )}
        {candidates.length > 0 && (
          <ul className="divide-y divide-border/60">
            {candidates.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onPick(c)}
                  disabled={isPending}
                  className="w-full text-left px-3 py-2.5 hover:bg-secondary disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-foreground truncate">
                        {[c.first_name, c.last_name].filter(Boolean).join(" ") ||
                          "(no name)"}
                      </div>
                      <div className="text-[10px] text-muted-foreground truncate">
                        {c.email || c.mobile_number || c.home_number || "—"}
                      </div>
                      {(c.street || c.city) && (
                        <div className="text-[10px] text-muted-foreground truncate">
                          {[c.street, c.city, c.state, c.zip]
                            .filter(Boolean)
                            .join(", ")}
                        </div>
                      )}
                    </div>
                    <span className="text-[9px] font-mono text-muted-foreground shrink-0 pt-0.5">
                      {c.id.slice(-8)}
                    </span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <label className="flex items-start gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={createKickoffJob}
          onChange={(e) => setCreateKickoffJob(e.target.checked)}
          className="mt-0.5 h-3.5 w-3.5 rounded border-border/60 bg-background text-primary focus:ring-primary"
        />
        <span className="text-[11px] text-foreground leading-relaxed">
          <span className="font-semibold">Create a kickoff job after linking.</span>{" "}
          <span className="text-muted-foreground">
            Recommended — gives the preorder an assignable target in HCP.
          </span>
        </span>
      </label>
    </>
  )
}

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------
function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 text-[11px]">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <span className="text-foreground text-right font-medium truncate">
        {value}
      </span>
    </div>
  )
}

function displayName(p: PreorderRow): string {
  const f = (p.first_name ?? "").trim()
  const l = (p.last_name ?? "").trim()
  const joined = [f, l].filter(Boolean).join(" ")
  if (joined) return joined
  return (p.full_name ?? "").trim() || "—"
}

function displayAddress(p: PreorderRow): string {
  const parts = [
    (p.address ?? "").trim(),
    [p.city, p.state].filter(Boolean).join(", "),
    (p.zip ?? "").trim(),
  ].filter(Boolean)
  if (parts.length === 0) return "—"
  return parts.join(" · ")
}

function defaultQuery(p: PreorderRow | null): string {
  if (!p) return ""
  if (p.email?.trim()) return p.email.trim()
  const name = [p.first_name, p.last_name].filter(Boolean).join(" ").trim()
  if (name) return name
  return (p.full_name ?? "").trim()
}


