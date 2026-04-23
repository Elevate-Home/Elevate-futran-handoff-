"use client"

import { useCallback, useEffect, useState } from "react"
import { RefreshCw, Pencil, X, ChevronRight, AlertTriangle, ShieldAlert } from "lucide-react"
import { getLoyaltyTiers, upsertLoyaltyTier } from "@/app/actions/admin-rewards"
import type { LoyaltyTierRow, LoyaltyTierInput } from "@/lib/admin/rewards-types"

// Fallback display config when DB tiers not yet loaded
const TIER_DISPLAY: Record<string, { label: string; defaultColor: string; textClass: string }> = {
  Bronze:   { label: "Bronze",   defaultColor: "#CD7F32", textClass: "text-amber-600"  },
  Silver:   { label: "Silver",   defaultColor: "#C0C0C0", textClass: "text-gray-300"   },
  Gold:     { label: "Gold",     defaultColor: "#FFD700", textClass: "text-amber-400"  },
  Platinum: { label: "Platinum", defaultColor: "#E5E4E2", textClass: "text-slate-300"  },
}

export function RewardsTiersTab() {
  const [tiers, setTiers] = useState<LoyaltyTierRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<LoyaltyTierRow | null>(null)
  const [form, setForm] = useState<LoyaltyTierInput | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const res = await getLoyaltyTiers()
    if (res.success) setTiers(res.data)
    else setError(res.error)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  function openEdit(tier: LoyaltyTierRow) {
    setEditing(tier)
    setForm({
      name: tier.name,
      color_hex: tier.color_hex,
      min_tier_score: tier.min_tier_score,
      reward_multiplier: tier.reward_multiplier,
      perks_text: tier.perks_text,
      auto_upgrade: tier.auto_upgrade,
      sort_order: tier.sort_order,
    })
  }

  async function handleSave() {
    if (!editing || !form) return
    setSaving(true)
    const res = await upsertLoyaltyTier({ ...form, id: editing.id })
    if (res.success) {
      setEditing(null)
      setForm(null)
      await load()
    } else {
      setError(res.error)
    }
    setSaving(false)
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Architecture warning — always visible */}
      <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3">
        <ShieldAlert className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
        <div>
          <p className="text-sm font-medium text-amber-300">Loyalty Rank is separate from the Free/VIP access tier.</p>
          <p className="text-xs text-amber-300/70 mt-0.5">
            Editing these tiers controls gamification rank only. It does not affect which features a customer can access or their payment/VIP status.
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Configure Bronze → Platinum rank requirements, multipliers, and perks.
        </p>
        <button onClick={load} className="flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
          <RefreshCw className="h-3.5 w-3.5" />Refresh
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-400">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />{error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center p-10 text-xs text-muted-foreground">Loading tiers...</div>
      ) : tiers.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-10 text-center">
          <p className="text-sm text-muted-foreground">No tiers found in database. Run script 033 to seed the default tiers.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {tiers.map((tier) => {
            const display = TIER_DISPLAY[tier.name]
            const colorHex = tier.color_hex ?? display?.defaultColor ?? "#888"
            return (
              <div key={tier.id} className="group relative rounded-xl border border-border bg-card p-5 flex flex-col gap-4 hover:border-border/80 transition-colors">
                {/* Tier header */}
                <div className="flex items-center gap-3">
                  <div
                    className="h-10 w-10 rounded-lg border border-white/10 shrink-0"
                    style={{ backgroundColor: colorHex + "33", borderColor: colorHex + "55" }}
                  >
                    <div className="h-full w-full rounded-lg flex items-center justify-center">
                      <span className="text-sm font-bold" style={{ color: colorHex }}>{tier.name.charAt(0)}</span>
                    </div>
                  </div>
                  <div>
                    <p className="font-semibold text-foreground" style={{ color: colorHex }}>{tier.name}</p>
                    <p className="text-xs text-muted-foreground">Sort order: {tier.sort_order}</p>
                  </div>
                  <button
                    onClick={() => openEdit(tier)}
                    className="ml-auto opacity-0 group-hover:opacity-100 transition-opacity rounded p-1 hover:bg-muted text-muted-foreground hover:text-foreground"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-md bg-muted/20 border border-border px-3 py-2">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Min Score</p>
                    <p className="text-sm font-mono font-semibold text-foreground mt-0.5">{tier.min_tier_score}</p>
                  </div>
                  <div className="rounded-md bg-muted/20 border border-border px-3 py-2">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Multiplier</p>
                    <p className="text-sm font-mono font-semibold text-amber-400 mt-0.5">{tier.reward_multiplier}x</p>
                  </div>
                </div>

                {tier.perks_text && (
                  <p className="text-xs text-muted-foreground leading-relaxed">{tier.perks_text}</p>
                )}

                <div className="flex items-center gap-2">
                  {tier.auto_upgrade ? (
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-400">Auto-upgrade on</span>
                  ) : (
                    <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">Manual upgrade</span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Edit modal */}
      {editing && form && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => { setEditing(null); setForm(null) }} />
          <div className="relative ml-auto flex h-full w-full max-w-md flex-col bg-card border-l border-border shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h2 className="font-semibold text-foreground">Edit {editing.name} Tier</h2>
              <button onClick={() => { setEditing(null); setForm(null) }} className="rounded p-1 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-4">
              <div className="flex items-center gap-2 rounded-md border border-amber-500/20 bg-amber-500/5 px-3 py-2">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <p className="text-xs text-amber-300/80">Tier name cannot be changed — it is the system identifier.</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Min Tier Score</label>
                  <input type="number" min={0} value={form.min_tier_score} onChange={(e) => setForm((f) => f ? { ...f, min_tier_score: Number(e.target.value) } : f)} className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground font-mono focus:border-amber-400 focus:outline-none" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Reward Multiplier</label>
                  <input type="number" min={0.1} step={0.05} value={form.reward_multiplier} onChange={(e) => setForm((f) => f ? { ...f, reward_multiplier: Number(e.target.value) } : f)} className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground font-mono focus:border-amber-400 focus:outline-none" />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Color Hex</label>
                <div className="flex items-center gap-2">
                  <input type="color" value={form.color_hex ?? "#888888"} onChange={(e) => setForm((f) => f ? { ...f, color_hex: e.target.value } : f)} className="h-9 w-12 rounded border border-border bg-background cursor-pointer" />
                  <input value={form.color_hex ?? ""} onChange={(e) => setForm((f) => f ? { ...f, color_hex: e.target.value || null } : f)} placeholder="#CD7F32" className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground font-mono placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none" />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Perks Text</label>
                <textarea value={form.perks_text ?? ""} onChange={(e) => setForm((f) => f ? { ...f, perks_text: e.target.value || null } : f)} rows={3} placeholder="What do customers get at this tier?" className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none resize-none" />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Sort Order</label>
                <input type="number" min={0} value={form.sort_order} onChange={(e) => setForm((f) => f ? { ...f, sort_order: Number(e.target.value) } : f)} className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground font-mono focus:border-amber-400 focus:outline-none" />
              </div>

              <div className="rounded-lg border border-border bg-muted/20 p-4">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-sm text-foreground">Auto-upgrade when score is met</span>
                  <input type="checkbox" checked={form.auto_upgrade} onChange={(e) => setForm((f) => f ? { ...f, auto_upgrade: e.target.checked } : f)} className="accent-amber-500 h-4 w-4" />
                </label>
              </div>
            </div>

            <div className="border-t border-border px-6 py-4 flex items-center justify-end gap-3">
              <button onClick={() => { setEditing(null); setForm(null) }} className="rounded-md border border-border px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors">Cancel</button>
              <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-black hover:bg-amber-400 disabled:opacity-50 transition-colors">
                {saving ? "Saving..." : "Save Changes"}
                {!saving && <ChevronRight className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
