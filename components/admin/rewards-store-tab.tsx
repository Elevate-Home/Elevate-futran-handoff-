"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Plus, RefreshCw, Pencil, Trash2, X, ChevronRight, AlertTriangle, Star, Lock, Calculator } from "lucide-react"
import {
  getCreditStoreItems,
  upsertCreditStoreItem,
  deleteCreditStoreItem,
} from "@/app/actions/admin-rewards"
import type { CreditStoreItem, CreditStoreItemInput, CreditStoreCategory } from "@/lib/admin/rewards-types"

const CATEGORY_LABELS: Record<string, string> = {
  filters:           "Filters",
  iaq:               "IAQ",
  thermostats:       "Thermostats",
  service_perks:     "Service Perks",
  merchandise:       "Merchandise",
  seasonal_giveaway: "Seasonal Giveaway",
  grand_prize:       "Grand Prize",
  other:             "Other",
}

const BLANK: CreditStoreItemInput = {
  title: "",
  subtitle: null,
  description: null,
  image_url: null,
  credits_cost: 0,
  category: null,
  inventory_cap: null,
  redemption_limit_per_user: null,
  is_featured: false,
  is_active: true,
  requires_approval: true,
  fulfillment_notes: null,
  sort_order: 0,
}

// Internal-only economy reference — $0.88 = 178 Credits
// Derived: 1 credit = $0.88 / 178 ≈ $0.004944
const CREDITS_PER_DOLLAR = 178 / 0.88   // ≈ 202.27 credits per dollar
const DOLLARS_PER_CREDIT = 0.88 / 178   // ≈ $0.004944 per credit

function creditsToUSD(credits: number): string {
  return (credits * DOLLARS_PER_CREDIT).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 })
}

function usdToCredits(dollars: number): number {
  return Math.round(dollars * CREDITS_PER_DOLLAR)
}

const ECONOMY_REFS = [
  1_000,
  5_000,
  10_000,
  50_000,
  100_000,
  500_000,
  1_000_000,
]

function formatCredits(n: number) {
  return n.toLocaleString() + " Credits"
}

export function RewardsStoreTab() {
  const [items, setItems] = useState<CreditStoreItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editing, setEditing] = useState<CreditStoreItem | null>(null)
  const [form, setForm] = useState<CreditStoreItemInput>(BLANK)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<CreditStoreItem | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [statusFilter, setStatusFilter] = useState<string>("all")

  // Credit economy calculator state — shared by the drawer and the bottom card
  const [calcOpen, setCalcOpen] = useState(false)
  const [calcCredits, setCalcCredits] = useState<string>("178")
  const [calcDollars, setCalcDollars] = useState<string>("0.88")
  const creditInputRef = useRef<HTMLInputElement>(null)
  const dollarInputRef = useRef<HTMLInputElement>(null)

  function handleCalcCreditsChange(val: string) {
    setCalcCredits(val)
    const n = parseFloat(val)
    if (!isNaN(n) && n >= 0) setCalcDollars((n * DOLLARS_PER_CREDIT).toFixed(2))
  }

  function handleCalcDollarsChange(val: string) {
    setCalcDollars(val)
    const n = parseFloat(val)
    if (!isNaN(n) && n >= 0) setCalcCredits(String(usdToCredits(n)))
  }

  // Sync the form credit cost into the calculator when the drawer opens
  function openCalcWithCost(cost: number) {
    setCalcCredits(String(cost > 0 ? cost : ""))
    if (cost > 0) setCalcDollars((cost * DOLLARS_PER_CREDIT).toFixed(2))
    setCalcOpen(true)
  }

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const res = await getCreditStoreItems()
    if (res.success) setItems(res.data)
    else setError(res.error)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const filtered = items.filter((item) => {
    if (categoryFilter !== "all" && item.category !== categoryFilter) return false
    if (statusFilter === "active" && !item.is_active) return false
    if (statusFilter === "inactive" && item.is_active) return false
    return true
  })

  const activeCount = items.filter((i) => i.is_active).length
  const featuredCount = items.filter((i) => i.is_featured).length

  function openCreate() {
    setEditing(null)
    setForm(BLANK)
    setDrawerOpen(true)
  }

  function openEdit(item: CreditStoreItem) {
    setEditing(item)
    setForm({
      title: item.title,
      subtitle: item.subtitle,
      description: item.description,
      image_url: item.image_url,
      credits_cost: item.credits_cost,
      category: item.category,
      inventory_cap: item.inventory_cap,
      redemption_limit_per_user: item.redemption_limit_per_user,
      is_featured: item.is_featured,
      is_active: item.is_active,
      requires_approval: item.requires_approval,
      fulfillment_notes: item.fulfillment_notes,
      sort_order: item.sort_order,
    })
    setDrawerOpen(true)
  }

  async function handleSave() {
    if (!form.title.trim() || form.credits_cost <= 0) return
    setSaving(true)
    const payload = editing ? { ...form, id: editing.id } : form
    const res = await upsertCreditStoreItem(payload)
    if (res.success) {
      setDrawerOpen(false)
      await load()
    } else {
      setError(res.error)
    }
    setSaving(false)
  }

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    const res = await deleteCreditStoreItem(deleteTarget.id)
    if (res.success) {
      setDeleteTarget(null)
      await load()
    } else {
      setError(res.error)
    }
    setDeleting(false)
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Stats strip */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Total Items", value: items.length },
          { label: "Active",      value: activeCount },
          { label: "Featured",    value: featuredCount },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-border bg-card px-4 py-3">
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className="text-2xl font-semibold text-foreground mt-1">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="rounded-md border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground focus:outline-none focus:border-amber-400">
          <option value="all">All Categories</option>
          {Object.entries(CATEGORY_LABELS).map(([val, label]) => <option key={val} value={val}>{label}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-md border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground focus:outline-none focus:border-amber-400">
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={load} className="flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
            <RefreshCw className="h-3.5 w-3.5" />Refresh
          </button>
          <button onClick={openCreate} className="flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-medium text-black hover:bg-amber-400 transition-colors">
            <Plus className="h-3.5 w-3.5" />Add Item
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-400">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />{error}
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center p-10 text-xs text-muted-foreground">Loading store items...</div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center">
            <p className="text-sm font-medium text-foreground">{items.length === 0 ? "No store items yet" : "No items match filters"}</p>
            {items.length === 0 && (
              <>
                <p className="text-xs text-muted-foreground">Add redeemable items to the Credits Store.</p>
                <button onClick={openCreate} className="mt-2 flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-medium text-black hover:bg-amber-400 transition-colors">
                  <Plus className="h-3.5 w-3.5" />Add Item
                </button>
              </>
            )}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="px-4 py-3 text-left font-medium">Item</th>
                <th className="px-4 py-3 text-left font-medium hidden sm:table-cell">Category</th>
                <th className="px-4 py-3 text-left font-medium">Cost</th>
                <th className="px-4 py-3 text-left font-medium hidden md:table-cell">Flags</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-muted/30 transition-colors group">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {item.image_url ? (
                        <img src={item.image_url} alt={item.title} className="h-9 w-9 rounded-md object-cover border border-border shrink-0" />
                      ) : (
                        <div className="h-9 w-9 rounded-md bg-muted border border-border flex items-center justify-center shrink-0">
                          <span className="text-xs text-muted-foreground">{item.title.charAt(0)}</span>
                        </div>
                      )}
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-foreground text-sm">{item.title}</span>
                          {item.is_featured && <Star className="h-3 w-3 text-amber-400 fill-amber-400" />}
                        </div>
                        {item.subtitle && <p className="text-xs text-muted-foreground">{item.subtitle}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 hidden sm:table-cell">
                    <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                      {item.category ? (CATEGORY_LABELS[item.category] ?? item.category) : "—"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-mono text-amber-400 text-sm">{formatCredits(item.credits_cost)}</span>
                    {item.credits_cost >= 500000 && <AlertTriangle className="ml-1 inline h-3 w-3 text-amber-400" title="High-value item" />}
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] border ${item.is_active ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" : "border-border text-muted-foreground"}`}>
                        {item.is_active ? "Active" : "Inactive"}
                      </span>
                      {item.requires_approval && (
                        <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-400">Approval req.</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={() => openEdit(item)} className="rounded p-1 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => setDeleteTarget(item)} className="rounded p-1 hover:bg-red-500/10 text-muted-foreground hover:text-red-400 transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Credit Economy Settings — admin-only reference + live calculator */}
      <div className="rounded-xl border border-border bg-card p-5 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold text-foreground">Credit Economy Settings</h3>
          <span className="ml-auto rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">Internal planning only — never shown to customers</span>
        </div>

        {/* Base rate badge */}
        <div className="flex items-center gap-2 rounded-md border border-amber-500/20 bg-amber-500/5 px-3 py-2">
          <p className="text-xs text-amber-300/80">
            Base rate: <span className="font-mono font-semibold">$0.88 = 178 Credits</span>
            <span className="ml-2 text-amber-300/50">(≈ {creditsToUSD(1)} per credit)</span>
          </p>
        </div>

        {/* Live two-way calculator */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
            <Calculator className="h-3.5 w-3.5" />
            <span className="font-medium text-foreground">Credit Calculator</span>
            <span className="text-muted-foreground">— type in either field</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex-1 flex flex-col gap-1">
              <label className="text-[10px] text-muted-foreground uppercase tracking-wider">Credits</label>
              <div className="flex items-center rounded-md border border-border bg-background px-3 py-2 gap-2 focus-within:border-amber-400 transition-colors">
                <input
                  ref={creditInputRef}
                  type="number"
                  min={0}
                  value={calcCredits}
                  onChange={(e) => handleCalcCreditsChange(e.target.value)}
                  className="flex-1 bg-transparent text-sm font-mono text-foreground outline-none min-w-0"
                  placeholder="178"
                />
                <span className="text-xs text-muted-foreground shrink-0">credits</span>
              </div>
            </div>
            <span className="text-muted-foreground mt-4">=</span>
            <div className="flex-1 flex flex-col gap-1">
              <label className="text-[10px] text-muted-foreground uppercase tracking-wider">USD Value</label>
              <div className="flex items-center rounded-md border border-border bg-background px-3 py-2 gap-2 focus-within:border-amber-400 transition-colors">
                <span className="text-xs text-muted-foreground shrink-0">$</span>
                <input
                  ref={dollarInputRef}
                  type="number"
                  min={0}
                  step={0.01}
                  value={calcDollars}
                  onChange={(e) => handleCalcDollarsChange(e.target.value)}
                  className="flex-1 bg-transparent text-sm font-mono text-foreground outline-none min-w-0"
                  placeholder="0.88"
                />
                <span className="text-xs text-muted-foreground shrink-0">USD</span>
              </div>
            </div>
          </div>
        </div>

        {/* Reference table */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {ECONOMY_REFS.map((credits) => (
            <button
              key={credits}
              onClick={() => handleCalcCreditsChange(String(credits))}
              className={`rounded-md border px-3 py-2 text-center hover:border-amber-400/50 transition-colors ${credits >= 500000 ? "border-amber-500/30 bg-amber-500/5" : "border-border bg-muted/20"}`}
            >
              <p className="text-[10px] text-muted-foreground font-mono">{credits.toLocaleString()}</p>
              <p className={`text-xs font-semibold mt-0.5 ${credits >= 500000 ? "text-amber-400" : "text-foreground"}`}>{creditsToUSD(credits)}</p>
            </button>
          ))}
        </div>

        {items.some((i) => i.credits_cost >= 500000) && (
          <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <p className="text-xs text-amber-300">You have high-value items (500,000+ Credits) in the store. Review before activating large campaigns.</p>
          </div>
        )}
      </div>

      {/* Edit/Create drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <div className="relative ml-auto flex h-full w-full max-w-md flex-col bg-card border-l border-border shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h2 className="font-semibold text-foreground">{editing ? "Edit Store Item" : "New Store Item"}</h2>
              <button onClick={() => setDrawerOpen(false)} className="rounded p-1 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Title *</label>
                <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g. Free Filter Pack" className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none" />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Subtitle</label>
                <input value={form.subtitle ?? ""} onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value || null }))} placeholder="Short tagline" className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none" />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Description</label>
                <textarea value={form.description ?? ""} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value || null }))} rows={3} className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none resize-none" />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Image URL</label>
                <input value={form.image_url ?? ""} onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value || null }))} placeholder="https://..." className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none" />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-muted-foreground">Credits Cost *</label>
                  <button
                    type="button"
                    onClick={() => calcOpen ? setCalcOpen(false) : openCalcWithCost(form.credits_cost)}
                    className="flex items-center gap-1 rounded px-2 py-0.5 text-[10px] text-amber-400 hover:bg-amber-500/10 transition-colors border border-amber-500/30"
                  >
                    <Calculator className="h-3 w-3" />
                    {calcOpen ? "Hide calculator" : "Calculate"}
                  </button>
                </div>
                <input
                  type="number"
                  min={1}
                  value={form.credits_cost}
                  onChange={(e) => {
                    const val = Number(e.target.value)
                    setForm((f) => ({ ...f, credits_cost: val }))
                    // Keep calculator in sync when cost is typed directly
                    if (calcOpen) {
                      setCalcCredits(String(val))
                      if (val > 0) setCalcDollars((val * DOLLARS_PER_CREDIT).toFixed(2))
                    }
                  }}
                  className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground font-mono focus:border-amber-400 focus:outline-none"
                />
                {form.credits_cost > 0 && (
                  <p className="text-[11px] text-muted-foreground font-mono">
                    {`≈ ${creditsToUSD(form.credits_cost)} USD (internal reference)`}
                  </p>
                )}
                {form.credits_cost >= 500000 && (
                  <p className="flex items-center gap-1 text-xs text-amber-400"><AlertTriangle className="h-3 w-3" />High-value item — review before activating.</p>
                )}

                {/* Inline calculator panel */}
                {calcOpen && (
                  <div className="mt-1 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 flex flex-col gap-3">
                    <p className="text-[10px] text-amber-300/70 font-medium uppercase tracking-wider">Credit Calculator — $0.88 = 178 Credits</p>
                    <div className="flex items-center gap-2">
                      {/* Credits input */}
                      <div className="flex-1 flex flex-col gap-1">
                        <label className="text-[10px] text-muted-foreground">Credits</label>
                        <div className="flex items-center rounded-md border border-border bg-background px-2 py-1.5 gap-1.5 focus-within:border-amber-400 transition-colors">
                          <input
                            ref={creditInputRef}
                            type="number"
                            min={0}
                            value={calcCredits}
                            onChange={(e) => {
                              handleCalcCreditsChange(e.target.value)
                            }}
                            className="flex-1 bg-transparent text-sm font-mono text-foreground outline-none min-w-0"
                            placeholder="178"
                          />
                          <span className="text-[10px] text-muted-foreground shrink-0">cr</span>
                        </div>
                      </div>
                      <span className="text-muted-foreground text-sm mt-4">=</span>
                      {/* Dollars input */}
                      <div className="flex-1 flex flex-col gap-1">
                        <label className="text-[10px] text-muted-foreground">USD</label>
                        <div className="flex items-center rounded-md border border-border bg-background px-2 py-1.5 gap-1.5 focus-within:border-amber-400 transition-colors">
                          <span className="text-[10px] text-muted-foreground shrink-0">$</span>
                          <input
                            ref={dollarInputRef}
                            type="number"
                            min={0}
                            step={0.01}
                            value={calcDollars}
                            onChange={(e) => handleCalcDollarsChange(e.target.value)}
                            className="flex-1 bg-transparent text-sm font-mono text-foreground outline-none min-w-0"
                            placeholder="0.88"
                          />
                        </div>
                      </div>
                    </div>
                    {/* Quick reference chips — clicking applies to the cost field */}
                    <div className="flex flex-wrap gap-1.5">
                      {ECONOMY_REFS.map((credits) => (
                        <button
                          key={credits}
                          type="button"
                          onClick={() => {
                            handleCalcCreditsChange(String(credits))
                            setForm((f) => ({ ...f, credits_cost: credits }))
                          }}
                          className="rounded-md border border-border bg-background px-2 py-1 text-[10px] font-mono text-muted-foreground hover:border-amber-400/50 hover:text-foreground transition-colors"
                        >
                          {credits.toLocaleString()} cr = {creditsToUSD(credits)}
                        </button>
                      ))}
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Tap a chip to apply it to the cost field, or type in either box above.
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Category</label>
                <select value={form.category ?? ""} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as CreditStoreCategory || null }))} className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-amber-400 focus:outline-none">
                  <option value="">— None —</option>
                  {Object.entries(CATEGORY_LABELS).map(([val, label]) => <option key={val} value={val}>{label}</option>)}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Inventory Cap</label>
                  <input type="number" min={0} value={form.inventory_cap ?? ""} onChange={(e) => setForm((f) => ({ ...f, inventory_cap: e.target.value ? Number(e.target.value) : null }))} placeholder="Unlimited" className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground font-mono placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Limit Per User</label>
                  <input type="number" min={0} value={form.redemption_limit_per_user ?? ""} onChange={(e) => setForm((f) => ({ ...f, redemption_limit_per_user: e.target.value ? Number(e.target.value) : null }))} placeholder="Unlimited" className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground font-mono placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none" />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Sort Order</label>
                <input type="number" min={0} value={form.sort_order} onChange={(e) => setForm((f) => ({ ...f, sort_order: Number(e.target.value) }))} className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground font-mono focus:border-amber-400 focus:outline-none" />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Fulfillment Notes</label>
                <textarea value={form.fulfillment_notes ?? ""} onChange={(e) => setForm((f) => ({ ...f, fulfillment_notes: e.target.value || null }))} rows={2} placeholder="Internal notes for Bethanie..." className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none resize-none" />
              </div>

              <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-4">
                {[
                  { label: "Active",             key: "is_active" as const },
                  { label: "Featured",           key: "is_featured" as const },
                  { label: "Requires Approval",  key: "requires_approval" as const },
                ].map(({ label, key }) => (
                  <label key={key} className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-sm text-foreground">{label}</span>
                    <input type="checkbox" checked={!!form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.checked }))} className="accent-amber-500 h-4 w-4" />
                  </label>
                ))}
              </div>
            </div>

            <div className="border-t border-border px-6 py-4 flex items-center justify-end gap-3">
              <button onClick={() => setDrawerOpen(false)} className="rounded-md border border-border px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors">Cancel</button>
              <button onClick={handleSave} disabled={saving || !form.title.trim() || form.credits_cost <= 0} className="flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-black hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                {saving ? "Saving..." : editing ? "Save Changes" : "Create Item"}
                {!saving && <ChevronRight className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDeleteTarget(null)} />
          <div className="relative rounded-xl border border-border bg-card p-6 shadow-2xl w-full max-w-sm mx-4">
            <h3 className="font-semibold text-foreground mb-2">Delete Store Item</h3>
            <p className="text-sm text-muted-foreground mb-4">Delete <span className="font-medium text-foreground">{deleteTarget.title}</span>? Existing pending redemptions will be unaffected.</p>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setDeleteTarget(null)} className="rounded-md border border-border px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors">Cancel</button>
              <button onClick={handleDelete} disabled={deleting} className="rounded-md bg-red-500 px-4 py-2 text-sm font-medium text-white hover:bg-red-400 disabled:opacity-50 transition-colors">
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
