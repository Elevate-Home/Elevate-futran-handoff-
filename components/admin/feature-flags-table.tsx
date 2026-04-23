"use client"

import { useState, useTransition } from "react"
import { Plus, Trash2, Save } from "lucide-react"
import {
  createFeatureFlag,
  updateFeatureFlag,
  deleteFeatureFlag,
} from "@/app/actions/admin-config"
import {
  FEATURE_FLAG_AUDIENCES,
  type FeatureFlagRow,
  type FeatureFlagAudience,
} from "@/lib/admin/config-types"

type Props = {
  rows: FeatureFlagRow[]
  onMutated: () => void
}

/**
 * Inline-editable feature flags table.
 *
 * Each row is its own form element with dirty tracking — Save only
 * ships the changed fields so the audit history reads cleanly. A
 * collapsible "New flag" form sits at the top.
 */
export function FeatureFlagsTable({ rows, onMutated }: Props) {
  const [creating, setCreating] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          Toggle a flag to change customer behavior without a deploy. Rollout %
          is a hint for consumer apps; the customer app hashes user id to
          decide bucket assignment.
        </p>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
        >
          <Plus size={12} />
          {creating ? "Cancel" : "New flag"}
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          {errorMsg}
        </div>
      )}

      {creating && (
        <NewFlagForm
          onCreated={() => {
            setCreating(false)
            onMutated()
          }}
          onError={setErrorMsg}
        />
      )}

      {rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-background/40 py-10 text-center text-xs text-muted-foreground">
          No feature flags yet.
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-xs">
            <thead className="bg-muted/60 text-left text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Flag</th>
                <th className="px-3 py-2 font-medium">Enabled</th>
                <th className="px-3 py-2 font-medium">Rollout %</th>
                <th className="px-3 py-2 font-medium">Audience</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => (
                <FlagRow
                  key={row.key}
                  row={row}
                  onMutated={onMutated}
                  onError={setErrorMsg}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function FlagRow({
  row,
  onMutated,
  onError,
}: {
  row: FeatureFlagRow
  onMutated: () => void
  onError: (msg: string | null) => void
}) {
  const [draft, setDraft] = useState<{
    label: string
    description: string
    enabled: boolean
    rollout_percent: number
    audience: FeatureFlagAudience
  }>({
    label: row.label,
    description: row.description,
    enabled: row.enabled,
    rollout_percent: row.rollout_percent,
    audience: row.audience,
  })
  const [isSaving, startSave] = useTransition()
  const [isDeleting, startDelete] = useTransition()

  const dirty =
    draft.label !== row.label ||
    draft.description !== row.description ||
    draft.enabled !== row.enabled ||
    draft.rollout_percent !== row.rollout_percent ||
    draft.audience !== row.audience

  function save() {
    onError(null)
    startSave(async () => {
      const res = await updateFeatureFlag({
        key: row.key,
        patch: draft,
      })
      if (!res.success) {
        onError(res.error)
        return
      }
      onMutated()
    })
  }

  function remove() {
    if (!confirm(`Delete flag "${row.key}"? This cannot be undone.`)) return
    onError(null)
    startDelete(async () => {
      const res = await deleteFeatureFlag({ key: row.key })
      if (!res.success) {
        onError(res.error)
        return
      }
      onMutated()
    })
  }

  return (
    <tr>
      <td className="px-3 py-2 align-top">
        <div className="flex flex-col gap-1">
          <input
            className="rounded border border-border bg-background px-2 py-1 text-xs font-medium"
            value={draft.label}
            onChange={(e) => setDraft({ ...draft, label: e.target.value })}
          />
          <div className="text-[10px] text-muted-foreground">
            <code>{row.key}</code>
          </div>
          <input
            className="rounded border border-border bg-background px-2 py-1 text-[11px] text-muted-foreground"
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            placeholder="Description…"
          />
        </div>
      </td>
      <td className="px-3 py-2 align-top">
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
          />
          <span className="text-[11px] text-muted-foreground">
            {draft.enabled ? "On" : "Off"}
          </span>
        </label>
      </td>
      <td className="px-3 py-2 align-top">
        <input
          type="number"
          min={0}
          max={100}
          className="w-16 rounded border border-border bg-background px-2 py-1 text-xs"
          value={draft.rollout_percent}
          onChange={(e) =>
            setDraft({ ...draft, rollout_percent: Number(e.target.value) })
          }
        />
      </td>
      <td className="px-3 py-2 align-top">
        <select
          value={draft.audience}
          onChange={(e) =>
            setDraft({ ...draft, audience: e.target.value as FeatureFlagAudience })
          }
          className="rounded border border-border bg-background px-2 py-1 text-xs"
        >
          {FEATURE_FLAG_AUDIENCES.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </td>
      <td className="px-3 py-2 align-top text-right">
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={save}
            disabled={!dirty || isSaving}
            className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-1 text-[11px] text-foreground transition hover:bg-muted disabled:opacity-50"
          >
            <Save size={11} />
            Save
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={isDeleting}
            className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-1 text-[11px] text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
          >
            <Trash2 size={11} />
          </button>
        </div>
      </td>
    </tr>
  )
}

function NewFlagForm({
  onCreated,
  onError,
}: {
  onCreated: () => void
  onError: (msg: string | null) => void
}) {
  const [key, setKey] = useState("")
  const [label, setLabel] = useState("")
  const [description, setDescription] = useState("")
  const [audience, setAudience] = useState<FeatureFlagAudience>("all")
  const [isSaving, startSave] = useTransition()

  function save() {
    if (!key.trim()) {
      onError("Flag key is required.")
      return
    }
    onError(null)
    startSave(async () => {
      const res = await createFeatureFlag({ key, label, description, audience })
      if (!res.success) {
        onError(res.error)
        return
      }
      setKey("")
      setLabel("")
      setDescription("")
      onCreated()
    })
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3">
      <div className="text-xs font-semibold">New feature flag</div>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        <input
          placeholder="key (e.g. savings_vault)"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          className="rounded border border-border bg-background px-2 py-1.5 text-xs"
        />
        <input
          placeholder="label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          className="rounded border border-border bg-background px-2 py-1.5 text-xs"
        />
      </div>
      <input
        placeholder="description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        className="rounded border border-border bg-background px-2 py-1.5 text-xs"
      />
      <div className="flex items-center gap-2">
        <select
          value={audience}
          onChange={(e) => setAudience(e.target.value as FeatureFlagAudience)}
          className="rounded border border-border bg-background px-2 py-1 text-xs"
        >
          {FEATURE_FLAG_AUDIENCES.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={save}
          disabled={isSaving}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
        >
          <Save size={12} />
          Create flag
        </button>
      </div>
    </div>
  )
}
