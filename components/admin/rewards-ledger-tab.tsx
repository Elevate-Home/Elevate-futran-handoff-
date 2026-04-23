"use client"

import { useCallback, useEffect, useState } from "react"
import { Search, RefreshCw, Plus, Minus, Award, AlertTriangle, ChevronDown, CheckCircle2, XCircle, PackageCheck, RotateCcw } from "lucide-react"
import {
  searchUsersForLedger,
  getCustomerLedger,
  adminGrantCredits,
  adminDeductCredits,
  getRedemptions,
  updateRedemptionStatus,
  getAchievements,
  awardAchievementToUser,
} from "@/app/actions/admin-rewards"
import type { LedgerEntry, Redemption, RedemptionStatus, Achievement } from "@/lib/admin/rewards-types"

type UserRow = { id: string; name: string | null; email: string; credits: number }

const STATUS_CONFIG: Record<RedemptionStatus, { label: string; colorClass: string }> = {
  pending:   { label: "Pending",   colorClass: "border-amber-500/30 bg-amber-500/10 text-amber-400"  },
  approved:  { label: "Approved",  colorClass: "border-blue-500/30 bg-blue-500/10 text-blue-400"     },
  fulfilled: { label: "Fulfilled", colorClass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" },
  rejected:  { label: "Rejected",  colorClass: "border-red-500/30 bg-red-500/10 text-red-400"        },
  refunded:  { label: "Refunded",  colorClass: "border-purple-500/30 bg-purple-500/10 text-purple-400" },
}

function formatCredits(n: number) {
  return n.toLocaleString() + " Credits"
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

function LedgerTypeChip({ type }: { type: string }) {
  const positive = ["welcome_bonus", "referral_bonus", "bonus", "adjustment", "redemption_release"]
  const isPositive = positive.includes(type)
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] border ${isPositive ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" : "border-red-500/30 bg-red-500/10 text-red-400"}`}>
      {type.replace(/_/g, " ")}
    </span>
  )
}

export function RewardsLedgerTab() {
  // Customer search
  const [query, setQuery] = useState("")
  const [searchResults, setSearchResults] = useState<UserRow[]>([])
  const [searching, setSearching] = useState(false)
  const [selectedUser, setSelectedUser] = useState<UserRow | null>(null)
  const [balance, setBalance] = useState<number | null>(null)
  const [ledger, setLedger] = useState<LedgerEntry[]>([])
  const [loadingLedger, setLoadingLedger] = useState(false)

  // Grant/Deduct form
  const [adjustMode, setAdjustMode] = useState<"grant" | "deduct" | null>(null)
  const [adjustAmount, setAdjustAmount] = useState("")
  const [adjustReason, setAdjustReason] = useState("")
  const [adjustConfirm, setAdjustConfirm] = useState(false)
  const [adjusting, setAdjusting] = useState(false)

  // Award achievement
  const [achievements, setAchievements] = useState<Achievement[]>([])
  const [selectedAchievement, setSelectedAchievement] = useState("")
  const [awardNotes, setAwardNotes] = useState("")
  const [awarding, setAwarding] = useState(false)

  // Redemptions
  const [redemptions, setRedemptions] = useState<Redemption[]>([])
  const [redemptionStatus, setRedemptionStatus] = useState<RedemptionStatus | "all">("pending")
  const [loadingRedemptions, setLoadingRedemptions] = useState(true)
  const [actioningId, setActioningId] = useState<string | null>(null)
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({})

  // Error
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const loadRedemptions = useCallback(async () => {
    setLoadingRedemptions(true)
    const res = await getRedemptions(redemptionStatus === "all" ? undefined : redemptionStatus)
    if (res.success) setRedemptions(res.data)
    else setError(res.error)
    setLoadingRedemptions(false)
  }, [redemptionStatus])

  useEffect(() => { loadRedemptions() }, [loadRedemptions])

  useEffect(() => {
    getAchievements().then((res) => {
      if (res.success) setAchievements(res.data.filter((a) => a.is_active))
    })
  }, [])

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    if (!query.trim()) return
    setSearching(true)
    const res = await searchUsersForLedger(query.trim())
    if (res.success) setSearchResults(res.data)
    else setError(res.error)
    setSearching(false)
  }

  async function selectUser(user: UserRow) {
    setSelectedUser(user)
    setSearchResults([])
    setQuery(user.email)
    setLoadingLedger(true)
    const res = await getCustomerLedger(user.id)
    if (res.success) {
      setBalance(res.data.balance)
      setLedger(res.data.entries)
    } else {
      setError(res.error)
    }
    setLoadingLedger(false)
    setAdjustMode(null)
    setAdjustAmount("")
    setAdjustReason("")
    setAdjustConfirm(false)
  }

  async function handleAdjust() {
    if (!selectedUser || !adjustAmount || !adjustReason.trim()) return
    const amount = parseInt(adjustAmount, 10)
    if (isNaN(amount) || amount <= 0) return

    setAdjusting(true)
    setError(null)
    const fn = adjustMode === "grant" ? adminGrantCredits : adminDeductCredits
    const res = await fn({ user_id: selectedUser.id, amount, reason: adjustReason })
    if (res.success) {
      setBalance(res.data)
      setSuccess(`Credits ${adjustMode === "grant" ? "granted" : "deducted"} successfully.`)
      setAdjustMode(null)
      setAdjustAmount("")
      setAdjustReason("")
      setAdjustConfirm(false)
      // Reload ledger
      const ledgerRes = await getCustomerLedger(selectedUser.id)
      if (ledgerRes.success) setLedger(ledgerRes.data.entries)
    } else {
      setError(res.error)
    }
    setAdjusting(false)
    setTimeout(() => setSuccess(null), 4000)
  }

  async function handleAwardAchievement() {
    if (!selectedUser || !selectedAchievement) return
    setAwarding(true)
    setError(null)
    const res = await awardAchievementToUser(selectedUser.id, selectedAchievement, awardNotes || undefined)
    if (res.success) {
      setSuccess("Achievement awarded successfully.")
      setSelectedAchievement("")
      setAwardNotes("")
      const ledgerRes = await getCustomerLedger(selectedUser.id)
      if (ledgerRes.success) {
        setBalance(ledgerRes.data.entries[0] ? undefined : balance)
        setLedger(ledgerRes.data.entries)
      }
    } else {
      setError(res.error)
    }
    setAwarding(false)
    setTimeout(() => setSuccess(null), 4000)
  }

  async function handleRedemptionAction(redemption: Redemption, status: RedemptionStatus) {
    setActioningId(redemption.id)
    setError(null)
    const res = await updateRedemptionStatus(redemption.id, status, adminNotes[redemption.id])
    if (res.success) {
      setSuccess(`Redemption marked as ${status}.`)
      await loadRedemptions()
    } else {
      setError(res.error)
    }
    setActioningId(null)
    setTimeout(() => setSuccess(null), 4000)
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Feedback */}
      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-400">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />{error}
          <button onClick={() => setError(null)} className="ml-auto text-red-400/60 hover:text-red-400">×</button>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />{success}
        </div>
      )}

      {/* ── Section 1: Customer Ledger ── */}
      <div className="flex flex-col gap-4">
        <h3 className="text-sm font-semibold text-foreground border-b border-border pb-2">Customer Ledger</h3>

        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name or email..."
              className="w-full rounded-md border border-border bg-background pl-9 pr-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none"
            />
          </div>
          <button type="submit" disabled={searching} className="flex items-center gap-1.5 rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-black hover:bg-amber-400 disabled:opacity-50 transition-colors">
            {searching ? "Searching..." : "Search"}
          </button>
        </form>

        {/* Search results dropdown */}
        {searchResults.length > 0 && (
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            {searchResults.map((user) => (
              <button
                key={user.id}
                onClick={() => selectUser(user)}
                className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/40 transition-colors border-b border-border last:border-0"
              >
                <div className="text-left">
                  <p className="text-sm font-medium text-foreground">{user.name ?? "—"}</p>
                  <p className="text-xs text-muted-foreground">{user.email}</p>
                </div>
                <span className="font-mono text-sm text-amber-400">{formatCredits(user.credits)}</span>
              </button>
            ))}
          </div>
        )}

        {/* Selected user panel */}
        {selectedUser && (
          <div className="rounded-xl border border-border bg-card p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-foreground">{selectedUser.name ?? selectedUser.email}</p>
                <p className="text-xs text-muted-foreground">{selectedUser.email}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Current Balance</p>
                <p className="text-xl font-semibold font-mono text-amber-400">{formatCredits(balance ?? 0)}</p>
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setAdjustMode(adjustMode === "grant" ? null : "grant")}
                className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${adjustMode === "grant" ? "border-emerald-500 bg-emerald-500/10 text-emerald-400" : "border-border text-muted-foreground hover:text-foreground"}`}
              >
                <Plus className="h-3.5 w-3.5" />Grant Credits
              </button>
              <button
                onClick={() => setAdjustMode(adjustMode === "deduct" ? null : "deduct")}
                className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${adjustMode === "deduct" ? "border-red-500 bg-red-500/10 text-red-400" : "border-border text-muted-foreground hover:text-foreground"}`}
              >
                <Minus className="h-3.5 w-3.5" />Deduct Credits
              </button>
            </div>

            {/* Grant/Deduct form */}
            {adjustMode && (
              <div className={`rounded-lg border p-4 flex flex-col gap-3 ${adjustMode === "grant" ? "border-emerald-500/20 bg-emerald-500/5" : "border-red-500/20 bg-red-500/5"}`}>
                <p className="text-sm font-medium text-foreground">{adjustMode === "grant" ? "Grant Credits" : "Deduct Credits"}</p>
                <div className="flex gap-3">
                  <input
                    type="number"
                    min={1}
                    value={adjustAmount}
                    onChange={(e) => setAdjustAmount(e.target.value)}
                    placeholder="Amount"
                    className="w-32 rounded-md border border-border bg-background px-3 py-2 text-sm font-mono text-foreground focus:border-amber-400 focus:outline-none"
                  />
                  <input
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value)}
                    placeholder="Reason (required)"
                    className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none"
                  />
                </div>
                {adjustMode === "deduct" && adjustAmount && adjustReason && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={adjustConfirm} onChange={(e) => setAdjustConfirm(e.target.checked)} className="accent-red-500 h-4 w-4" />
                    <span className="text-xs text-muted-foreground">I confirm deducting <span className="font-mono text-red-400">{parseInt(adjustAmount || "0").toLocaleString()} Credits</span> from this account.</span>
                  </label>
                )}
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleAdjust}
                    disabled={adjusting || !adjustAmount || !adjustReason.trim() || (adjustMode === "deduct" && !adjustConfirm)}
                    className={`flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${adjustMode === "grant" ? "bg-emerald-500 text-black hover:bg-emerald-400" : "bg-red-500 text-white hover:bg-red-400"}`}
                  >
                    {adjusting ? "Processing..." : adjustMode === "grant" ? "Grant" : "Deduct"}
                  </button>
                  <button onClick={() => setAdjustMode(null)} className="text-xs text-muted-foreground hover:text-foreground transition-colors">Cancel</button>
                </div>
              </div>
            )}

            {/* Award achievement */}
            <div className="rounded-lg border border-border bg-muted/10 p-4 flex flex-col gap-3">
              <p className="text-sm font-medium text-foreground flex items-center gap-2">
                <Award className="h-4 w-4 text-amber-400" />Award Achievement
              </p>
              <div className="flex gap-3 flex-wrap">
                <select
                  value={selectedAchievement}
                  onChange={(e) => setSelectedAchievement(e.target.value)}
                  className="flex-1 min-w-[200px] rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-amber-400 focus:outline-none"
                >
                  <option value="">— Select achievement —</option>
                  {achievements.map((a) => (
                    <option key={a.id} value={a.id}>{a.title}</option>
                  ))}
                </select>
                <input
                  value={awardNotes}
                  onChange={(e) => setAwardNotes(e.target.value)}
                  placeholder="Optional notes..."
                  className="flex-1 min-w-[160px] rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none"
                />
                <button
                  onClick={handleAwardAchievement}
                  disabled={awarding || !selectedAchievement}
                  className="flex items-center gap-1.5 rounded-md bg-amber-500 px-4 py-2 text-xs font-medium text-black hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {awarding ? "Awarding..." : "Award"}
                </button>
              </div>
            </div>

            {/* Ledger entries */}
            {loadingLedger ? (
              <div className="text-center text-xs text-muted-foreground py-4">Loading ledger...</div>
            ) : (
              <div className="rounded-lg border border-border overflow-hidden">
                <div className="border-b border-border px-4 py-2 bg-muted/20">
                  <p className="text-xs font-medium text-muted-foreground">Last 20 Ledger Entries</p>
                </div>
                {ledger.length === 0 ? (
                  <div className="p-4 text-center text-xs text-muted-foreground">No ledger entries yet.</div>
                ) : (
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-border">
                      {ledger.map((entry) => (
                        <tr key={entry.id} className="hover:bg-muted/20 transition-colors">
                          <td className="px-4 py-2.5">
                            <LedgerTypeChip type={entry.type} />
                          </td>
                          <td className="px-4 py-2.5 text-muted-foreground max-w-[200px] truncate">{entry.reason ?? "—"}</td>
                          <td className="px-4 py-2.5 font-mono text-right">
                            <span className={entry.credits >= 0 ? "text-emerald-400" : "text-red-400"}>
                              {entry.credits >= 0 ? "+" : ""}{entry.credits.toLocaleString()}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-muted-foreground text-right whitespace-nowrap hidden sm:table-cell">
                            {formatDate(entry.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Section 2: Redemptions Queue ── */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 border-b border-border pb-2">
          <h3 className="text-sm font-semibold text-foreground">Redemptions Queue</h3>
          <div className="flex items-center gap-2">
            <select
              value={redemptionStatus}
              onChange={(e) => setRedemptionStatus(e.target.value as RedemptionStatus | "all")}
              className="rounded-md border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground focus:outline-none focus:border-amber-400"
            >
              <option value="all">All Status</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="fulfilled">Fulfilled</option>
              <option value="rejected">Rejected</option>
              <option value="refunded">Refunded</option>
            </select>
            <button onClick={loadRedemptions} className="flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card overflow-hidden">
          {loadingRedemptions ? (
            <div className="flex items-center justify-center p-10 text-xs text-muted-foreground">Loading redemptions...</div>
          ) : redemptions.length === 0 ? (
            <div className="p-10 text-center text-xs text-muted-foreground">No {redemptionStatus !== "all" ? redemptionStatus : ""} redemptions found.</div>
          ) : (
            <div className="divide-y divide-border">
              {redemptions.map((r) => {
                const cfg = STATUS_CONFIG[r.status]
                return (
                  <div key={r.id} className="p-4 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-foreground text-sm">{r.item_title ?? "—"}</span>
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] ${cfg.colorClass}`}>{cfg.label}</span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {r.user_name ?? "—"} &middot; {r.user_email ?? "—"} &middot; {formatDate(r.created_at)}
                        </p>
                        <p className="font-mono text-sm text-amber-400 mt-1">{formatCredits(r.credits_spent)}</p>
                      </div>
                    </div>

                    {/* Admin notes field */}
                    <input
                      value={adminNotes[r.id] ?? ""}
                      onChange={(e) => setAdminNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                      placeholder="Admin note (optional)..."
                      className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none"
                    />

                    {/* Action buttons */}
                    <div className="flex flex-wrap items-center gap-2">
                      {r.status === "pending" && (
                        <>
                          <button
                            onClick={() => handleRedemptionAction(r, "approved")}
                            disabled={actioningId === r.id}
                            className="flex items-center gap-1.5 rounded-md border border-blue-500/30 bg-blue-500/10 px-3 py-1.5 text-xs font-medium text-blue-400 hover:bg-blue-500/20 disabled:opacity-50 transition-colors"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />Approve
                          </button>
                          <button
                            onClick={() => handleRedemptionAction(r, "rejected")}
                            disabled={actioningId === r.id}
                            className="flex items-center gap-1.5 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20 disabled:opacity-50 transition-colors"
                          >
                            <XCircle className="h-3.5 w-3.5" />Reject &amp; Refund
                          </button>
                        </>
                      )}
                      {r.status === "approved" && (
                        <button
                          onClick={() => handleRedemptionAction(r, "fulfilled")}
                          disabled={actioningId === r.id}
                          className="flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-50 transition-colors"
                        >
                          <PackageCheck className="h-3.5 w-3.5" />Mark Fulfilled
                        </button>
                      )}
                      {(r.status === "approved" || r.status === "fulfilled") && (
                        <button
                          onClick={() => handleRedemptionAction(r, "refunded")}
                          disabled={actioningId === r.id}
                          className="flex items-center gap-1.5 rounded-md border border-purple-500/30 bg-purple-500/10 px-3 py-1.5 text-xs font-medium text-purple-400 hover:bg-purple-500/20 disabled:opacity-50 transition-colors"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />Refund
                        </button>
                      )}
                      {actioningId === r.id && (
                        <span className="text-xs text-muted-foreground">Updating...</span>
                      )}
                    </div>

                    {r.admin_notes && (
                      <p className="text-xs text-muted-foreground border-t border-border pt-2 mt-1">
                        Note: {r.admin_notes}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
