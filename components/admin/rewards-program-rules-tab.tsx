"use client"

import { useCallback, useEffect, useState } from "react"
import { Plus, RefreshCw, Pencil, Trash2, ToggleLeft, ToggleRight, ChevronRight, X, AlertTriangle } from "lucide-react"
import {
  getProgramRules,
  upsertProgramRule,
  deleteProgramRule,
  toggleProgramRule,
} from "@/app/actions/admin-rewards"
import type { ProgramRule, ProgramRuleInput, ProgramRuleTrigger, ProgramRuleFrequency } from "@/lib/admin/rewards-types"

const TRIGGER_LABELS: Record<string, string> = {
  app_download:        "App Download",
  preorder_submitted:  "Preorder Submitted",
  referral_booked:     "Referral Booked",
  seasonal_maintenance:"Seasonal Maintenance",
  monthly_promo:       "Monthly Promo",
  push_opt_in:         "Push Notification Opt-In",
  review_left:         "Review Left",
  social_share:        "Social Share",
  iaq_campaign:        "IAQ Campaign",
  custom:              "Custom",
}

const FREQUENCY_LABELS: Record<string, string> = {
  one_time:   "One-time",
  weekly:     "Weekly",
  monthly:    "Monthly",
  recurring:  "Recurring",
}

const BLANK: ProgramRuleInput = {
  name: "",
  trigger_type: "app_download",
  credits_awarded: 0,
  frequency: "one_time",
  starts_at: null,
  ends_at: null,
  is_active: true,
  requires_approval: false,
  notes: null,
  audience: null,
}

function formatCredits(n: number) {
  return n.toLocaleString() + " Credits"
}

export function RewardsProgramRulesTab() {
  const [rules, setRules] = useState<ProgramRule[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [slideoverOpen, setSlideoverOpen] = useState(false)
  const [editing, setEditing] = useState<ProgramRule | null>(null)
  const [form, setForm] = useState<ProgramRuleInput>(BLANK)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<ProgramRule | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const res = await getProgramRules()
    if (res.success) setRules(res.data)
    else setError(res.error)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  function openCreate() {
    setEditing(null)
    setForm(BLANK)
    setSlideoverOpen(true)
  }

  function openEdit(rule: ProgramRule) {
    setEditing(rule)
    setForm({
      name: rule.name,
      trigger_type: rule.trigger_type as ProgramRuleTrigger,
      credits_awarded: rule.credits_awarded,
      frequency: rule.frequency as ProgramRuleFrequency,
      starts_at: rule.starts_at,
      ends_at: rule.ends_at,
      is_active: rule.is_active,
      requires_approval: rule.requires_approval,
      notes: rule.notes,
      audience: rule.audience,
    })
    setSlideoverOpen(true)
  }

  async function handleSave() {
    if (!form.name.trim()) return
    setSaving(true)
    const payload = editing ? { ...form, id: editing.id } : form
    const res = await upsertProgramRule(payload)
    if (res.success) {
      setSlideoverOpen(false)
      await load()
    } else {
      setError(res.error)
    }
    setSaving(false)
  }

  async function handleToggle(rule: ProgramRule) {
    await toggleProgramRule(rule.id, !rule.is_active)
    setRules((prev) => prev.map((r) => r.id === rule.id ? { ...r, is_active: !r.is_active } : r))
  }

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    const res = await deleteProgramRule(deleteTarget.id)
    if (res.success) {
      setDeleteTarget(null)
      await load()
    } else {
      setError(res.error)
    }
    setDeleting(false)
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            Define how customers earn credits — app downloads, referrals, maintenance visits, and more.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            className="flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            onClick={openCreate}
            className="flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-medium text-black hover:bg-amber-400 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Rule
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-400">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center p-10 text-xs text-muted-foreground">Loading rules...</div>
        ) : rules.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center">
            <p className="text-sm font-medium text-foreground">No program rules yet</p>
            <p className="text-xs text-muted-foreground">Add your first rule to start awarding credits automatically.</p>
            <button onClick={openCreate} className="mt-2 flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-medium text-black hover:bg-amber-400 transition-colors">
              <Plus className="h-3.5 w-3.5" />Add Rule
            </button>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="px-4 py-3 text-left font-medium">Rule</th>
                <th className="px-4 py-3 text-left font-medium hidden sm:table-cell">Trigger</th>
                <th className="px-4 py-3 text-left font-medium">Credits</th>
                <th className="px-4 py-3 text-left font-medium hidden md:table-cell">Frequency</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rules.map((rule) => (
                <tr key={rule.id} className="hover:bg-muted/30 transition-colors group">
                  <td className="px-4 py-3">
                    <div className="font-medium text-foreground text-sm">{rule.name}</div>
                    {rule.requires_approval && (
                      <span className="text-[10px] text-amber-400/70">Requires approval</span>
                    )}
                  </td>
                  <td className="px-4 py-3 hidden sm:table-cell">
                    <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                      {TRIGGER_LABELS[rule.trigger_type] ?? rule.trigger_type}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-mono text-amber-400 text-sm">{formatCredits(rule.credits_awarded)}</span>
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell text-xs text-muted-foreground">
                    {FREQUENCY_LABELS[rule.frequency] ?? rule.frequency}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => handleToggle(rule)}
                      title={rule.is_active ? "Click to deactivate" : "Click to activate"}
                      className="flex items-center gap-1.5 transition-opacity hover:opacity-80"
                    >
                      {rule.is_active ? (
                        <>
                          <ToggleRight className="h-4 w-4 text-emerald-400" />
                          <span className="text-xs text-emerald-400">Active</span>
                        </>
                      ) : (
                        <>
                          <ToggleLeft className="h-4 w-4 text-muted-foreground" />
                          <span className="text-xs text-muted-foreground">Inactive</span>
                        </>
                      )}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={() => openEdit(rule)} className="rounded p-1 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => setDeleteTarget(rule)} className="rounded p-1 hover:bg-red-500/10 text-muted-foreground hover:text-red-400 transition-colors">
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

      {/* Slide-over */}
      {slideoverOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setSlideoverOpen(false)} />
          <div className="relative ml-auto flex h-full w-full max-w-md flex-col bg-card border-l border-border shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h2 className="font-semibold text-foreground">{editing ? "Edit Rule" : "New Program Rule"}</h2>
              <button onClick={() => setSlideoverOpen(false)} className="rounded p-1 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-4">
              {/* Name */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Rule Name *</label>
                <input
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. App Download Bonus"
                  className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none"
                />
              </div>

              {/* Trigger type */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Trigger Type</label>
                <select
                  value={form.trigger_type}
                  onChange={(e) => setForm((f) => ({ ...f, trigger_type: e.target.value as ProgramRuleTrigger }))}
                  className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-amber-400 focus:outline-none"
                >
                  {Object.entries(TRIGGER_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>{label}</option>
                  ))}
                </select>
              </div>

              {/* Credits */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Credits Awarded</label>
                <input
                  type="number"
                  min={0}
                  value={form.credits_awarded}
                  onChange={(e) => setForm((f) => ({ ...f, credits_awarded: Number(e.target.value) }))}
                  className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground font-mono focus:border-amber-400 focus:outline-none"
                />
                {form.credits_awarded >= 500000 && (
                  <p className="flex items-center gap-1 text-xs text-amber-400">
                    <AlertTriangle className="h-3 w-3" />
                    High-value award — review before activating.
                  </p>
                )}
              </div>

              {/* Frequency */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Frequency</label>
                <select
                  value={form.frequency}
                  onChange={(e) => setForm((f) => ({ ...f, frequency: e.target.value as ProgramRuleFrequency }))}
                  className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-amber-400 focus:outline-none"
                >
                  {Object.entries(FREQUENCY_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>{label}</option>
                  ))}
                </select>
              </div>

              {/* Dates */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Start Date</label>
                  <input
                    type="date"
                    value={form.starts_at ? form.starts_at.slice(0, 10) : ""}
                    onChange={(e) => setForm((f) => ({ ...f, starts_at: e.target.value || null }))}
                    className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">End Date</label>
                  <input
                    type="date"
                    value={form.ends_at ? form.ends_at.slice(0, 10) : ""}
                    onChange={(e) => setForm((f) => ({ ...f, ends_at: e.target.value || null }))}
                    className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Toggles */}
              <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-4">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-sm text-foreground">Active</span>
                  <input type="checkbox" checked={form.is_active} onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))} className="accent-amber-500 h-4 w-4" />
                </label>
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-sm text-foreground">Requires Manual Approval</span>
                  <input type="checkbox" checked={form.requires_approval} onChange={(e) => setForm((f) => ({ ...f, requires_approval: e.target.checked }))} className="accent-amber-500 h-4 w-4" />
                </label>
              </div>

              {/* Notes */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Internal Notes</label>
                <textarea
                  value={form.notes ?? ""}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value || null }))}
                  rows={3}
                  placeholder="Optional internal notes..."
                  className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none resize-none"
                />
              </div>
            </div>

            <div className="border-t border-border px-6 py-4 flex items-center justify-end gap-3">
              <button onClick={() => setSlideoverOpen(false)} className="rounded-md border border-border px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving || !form.name.trim()}
                className="flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-black hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {saving ? "Saving..." : editing ? "Save Changes" : "Create Rule"}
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
            <h3 className="font-semibold text-foreground mb-2">Delete Rule</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Delete <span className="font-medium text-foreground">{deleteTarget.name}</span>? This cannot be undone.
            </p>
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
