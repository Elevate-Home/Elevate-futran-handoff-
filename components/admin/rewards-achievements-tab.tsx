"use client"

import { useCallback, useEffect, useState } from "react"
import { Plus, RefreshCw, Pencil, Trash2, X, ChevronRight, AlertTriangle, ToggleLeft, ToggleRight, Clock } from "lucide-react"
import {
  getAchievements,
  upsertAchievement,
  deleteAchievement,
  getRecentUserAchievements,
} from "@/app/actions/admin-rewards"
import type { Achievement, AchievementInput, UserAchievement } from "@/lib/admin/rewards-types"

const BLANK: AchievementInput = {
  title: "",
  description: null,
  badge_image_url: null,
  credits_reward: 0,
  tier_score_value: 1,
  qualification_rule: null,
  is_repeatable: false,
  is_active: true,
  sort_order: 0,
}

function formatCredits(n: number) {
  return n.toLocaleString() + " Credits"
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

export function RewardsAchievementsTab() {
  const [achievements, setAchievements] = useState<Achievement[]>([])
  const [recent, setRecent] = useState<UserAchievement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [slideoverOpen, setSlideoverOpen] = useState(false)
  const [editing, setEditing] = useState<Achievement | null>(null)
  const [form, setForm] = useState<AchievementInput>(BLANK)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Achievement | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const [achRes, recentRes] = await Promise.all([
      getAchievements(),
      getRecentUserAchievements(20),
    ])
    if (achRes.success) setAchievements(achRes.data)
    else setError(achRes.error)
    if (recentRes.success) setRecent(recentRes.data)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  function openCreate() {
    setEditing(null)
    setForm(BLANK)
    setSlideoverOpen(true)
  }

  function openEdit(a: Achievement) {
    setEditing(a)
    setForm({
      title: a.title,
      description: a.description,
      badge_image_url: a.badge_image_url,
      credits_reward: a.credits_reward,
      tier_score_value: a.tier_score_value,
      qualification_rule: a.qualification_rule,
      is_repeatable: a.is_repeatable,
      is_active: a.is_active,
      sort_order: a.sort_order,
    })
    setSlideoverOpen(true)
  }

  async function handleSave() {
    if (!form.title.trim()) return
    setSaving(true)
    const payload = editing ? { ...form, id: editing.id } : form
    const res = await upsertAchievement(payload)
    if (res.success) {
      setSlideoverOpen(false)
      await load()
    } else {
      setError(res.error)
    }
    setSaving(false)
  }

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    const res = await deleteAchievement(deleteTarget.id)
    if (res.success) {
      setDeleteTarget(null)
      await load()
    } else {
      setError(res.error)
    }
    setDeleting(false)
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Define milestone badges. Achievements drive loyalty rank progression.
        </p>
        <div className="flex items-center gap-2">
          <button onClick={load} className="flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
            <RefreshCw className="h-3.5 w-3.5" />Refresh
          </button>
          <button onClick={openCreate} className="flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-medium text-black hover:bg-amber-400 transition-colors">
            <Plus className="h-3.5 w-3.5" />Add Achievement
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-400">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />{error}
        </div>
      )}

      {/* Achievement cards */}
      {loading ? (
        <div className="flex items-center justify-center p-10 text-xs text-muted-foreground">Loading achievements...</div>
      ) : achievements.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card p-10 text-center">
          <p className="text-sm font-medium text-foreground">No achievements yet</p>
          <p className="text-xs text-muted-foreground">Create milestone badges to drive customer loyalty.</p>
          <button onClick={openCreate} className="mt-2 flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-medium text-black hover:bg-amber-400 transition-colors">
            <Plus className="h-3.5 w-3.5" />Add Achievement
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {achievements.map((a) => (
            <div key={a.id} className="group relative rounded-xl border border-border bg-card p-4 flex flex-col gap-3 hover:border-amber-500/30 transition-colors">
              {/* Active indicator */}
              <div className="absolute top-3 right-3 flex items-center gap-1">
                {a.is_active ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" title="Active" />
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" title="Inactive" />
                )}
              </div>

              {/* Badge */}
              <div className="flex items-center gap-3">
                {a.badge_image_url ? (
                  <img src={a.badge_image_url} alt={a.title} className="h-10 w-10 rounded-lg object-cover border border-border" />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 text-lg font-bold">
                    {a.title.charAt(0)}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-foreground text-sm leading-tight truncate">{a.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {formatCredits(a.credits_reward)} &middot; Score: {a.tier_score_value}
                  </p>
                </div>
              </div>

              {a.description && (
                <p className="text-xs text-muted-foreground leading-relaxed">{a.description}</p>
              )}

              <div className="flex items-center gap-2 mt-auto pt-1">
                {a.is_repeatable && (
                  <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">Repeatable</span>
                )}
              </div>

              {/* Actions */}
              <div className="absolute bottom-3 right-3 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <button onClick={() => openEdit(a)} className="rounded p-1 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => setDeleteTarget(a)} className="rounded p-1 hover:bg-red-500/10 text-muted-foreground hover:text-red-400 transition-colors">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Recently Awarded */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-medium text-foreground">Recently Awarded</h3>
        </div>
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          {recent.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">No achievements awarded yet.</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="px-4 py-3 text-left font-medium">Customer</th>
                  <th className="px-4 py-3 text-left font-medium">Achievement</th>
                  <th className="px-4 py-3 text-left font-medium hidden sm:table-cell">Awarded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {recent.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3">
                      <div className="text-sm font-medium text-foreground">{r.user_name ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">{r.user_email ?? ""}</div>
                    </td>
                    <td className="px-4 py-3 text-sm text-foreground">{r.achievement_title ?? "—"}</td>
                    <td className="px-4 py-3 hidden sm:table-cell text-xs text-muted-foreground">{formatDate(r.awarded_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Slide-over */}
      {slideoverOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setSlideoverOpen(false)} />
          <div className="relative ml-auto flex h-full w-full max-w-md flex-col bg-card border-l border-border shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h2 className="font-semibold text-foreground">{editing ? "Edit Achievement" : "New Achievement"}</h2>
              <button onClick={() => setSlideoverOpen(false)} className="rounded p-1 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Title *</label>
                <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g. 1-Year Maintenance Streak" className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none" />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Description</label>
                <textarea value={form.description ?? ""} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value || null }))} rows={2} placeholder="What does this achievement represent?" className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none resize-none" />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Badge Image URL</label>
                <input value={form.badge_image_url ?? ""} onChange={(e) => setForm((f) => ({ ...f, badge_image_url: e.target.value || null }))} placeholder="https://..." className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Credits Reward</label>
                  <input type="number" min={0} value={form.credits_reward} onChange={(e) => setForm((f) => ({ ...f, credits_reward: Number(e.target.value) }))} className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground font-mono focus:border-amber-400 focus:outline-none" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Tier Score Value</label>
                  <input type="number" min={0} value={form.tier_score_value} onChange={(e) => setForm((f) => ({ ...f, tier_score_value: Number(e.target.value) }))} className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground font-mono focus:border-amber-400 focus:outline-none" />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Qualification Rule</label>
                <input value={form.qualification_rule ?? ""} onChange={(e) => setForm((f) => ({ ...f, qualification_rule: e.target.value || null }))} placeholder="How is this achievement earned?" className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none" />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Sort Order</label>
                <input type="number" min={0} value={form.sort_order} onChange={(e) => setForm((f) => ({ ...f, sort_order: Number(e.target.value) }))} className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground font-mono focus:border-amber-400 focus:outline-none" />
              </div>

              <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-4">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-sm text-foreground">Active</span>
                  <input type="checkbox" checked={form.is_active} onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))} className="accent-amber-500 h-4 w-4" />
                </label>
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-sm text-foreground">Repeatable</span>
                  <input type="checkbox" checked={form.is_repeatable} onChange={(e) => setForm((f) => ({ ...f, is_repeatable: e.target.checked }))} className="accent-amber-500 h-4 w-4" />
                </label>
              </div>
            </div>

            <div className="border-t border-border px-6 py-4 flex items-center justify-end gap-3">
              <button onClick={() => setSlideoverOpen(false)} className="rounded-md border border-border px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors">Cancel</button>
              <button onClick={handleSave} disabled={saving || !form.title.trim()} className="flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-black hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                {saving ? "Saving..." : editing ? "Save Changes" : "Create"}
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
            <h3 className="font-semibold text-foreground mb-2">Delete Achievement</h3>
            <p className="text-sm text-muted-foreground mb-4">Delete <span className="font-medium text-foreground">{deleteTarget.title}</span>? Existing user awards will remain.</p>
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
