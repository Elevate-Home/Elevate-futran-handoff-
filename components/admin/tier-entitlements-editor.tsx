"use client"

import { useMemo, useState, useTransition } from "react"
import { Save } from "lucide-react"
import { updateTierEntitlement } from "@/app/actions/admin-config"
import {
  ENTITLEMENT_TIERS,
  type TierEntitlementRow,
  type EntitlementTier,
} from "@/lib/admin/config-types"

type Props = {
  rows: TierEntitlementRow[]
  onMutated: () => void
}

type CellDraft = {
  enabled: boolean
  limit_value: number | null
  notes: string
}

/**
 * 2-column editor (free | paid) over entitlement rows. Groups rows by
 * feature_key so admins see both tiers side by side. Each cell is its
 * own micro-form with a Save button.
 */
export function TierEntitlementsEditor({ rows, onMutated }: Props) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Group rows by feature_key for rendering.
  const grouped = useMemo(() => {
    const map = new Map<string, Partial<Record<EntitlementTier, TierEntitlementRow>>>()
    for (const r of rows) {
      const existing = map.get(r.feature_key) ?? {}
      existing[r.tier] = r
      map.set(r.feature_key, existing)
    }
    // Also list feature_keys sorted for a stable order.
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b))
  }, [rows])

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        What does each tier get? Enable a cell to grant the feature to that tier.
        `limit_value` is a soft cap (e.g. daily message count); leave blank for
        unlimited. Free/paid are the only tiers today.
      </p>

      {errorMsg && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          {errorMsg}
        </div>
      )}

      {grouped.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-background/40 py-10 text-center text-xs text-muted-foreground">
          No entitlements seeded yet. Re-run script 027.
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-xs">
            <thead className="bg-muted/60 text-left text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Feature</th>
                {ENTITLEMENT_TIERS.map((t) => (
                  <th key={t} className="px-3 py-2 font-medium capitalize">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {grouped.map(([featureKey, tiers]) => (
                <tr key={featureKey}>
                  <td className="px-3 py-2 align-top">
                    <code className="text-xs">{featureKey}</code>
                  </td>
                  {ENTITLEMENT_TIERS.map((t) => (
                    <EntitlementCell
                      key={t}
                      featureKey={featureKey}
                      tier={t}
                      row={tiers[t] ?? null}
                      onMutated={onMutated}
                      onError={setErrorMsg}
                    />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function EntitlementCell({
  featureKey,
  tier,
  row,
  onMutated,
  onError,
}: {
  featureKey: string
  tier: EntitlementTier
  row: TierEntitlementRow | null
  onMutated: () => void
  onError: (msg: string | null) => void
}) {
  const [draft, setDraft] = useState<CellDraft>({
    enabled: row?.enabled ?? false,
    limit_value: row?.limit_value ?? null,
    notes: row?.notes ?? "",
  })
  const [isSaving, startSave] = useTransition()

  const dirty =
    !row ||
    draft.enabled !== row.enabled ||
    draft.limit_value !== row.limit_value ||
    draft.notes !== row.notes

  function save() {
    onError(null)
    startSave(async () => {
      const res = await updateTierEntitlement({
        tier,
        feature_key: featureKey,
        patch: draft,
      })
      if (!res.success) {
        onError(res.error)
        return
      }
      onMutated()
    })
  }

  return (
    <td className="px-3 py-2 align-top">
      <div className="flex flex-col gap-1.5">
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
          />
          <span className="text-[11px]">{draft.enabled ? "Enabled" : "Disabled"}</span>
        </label>
        <input
          type="number"
          placeholder="limit (blank = unlimited)"
          className="rounded border border-border bg-background px-2 py-1 text-[11px]"
          value={draft.limit_value ?? ""}
          onChange={(e) =>
            setDraft({
              ...draft,
              limit_value: e.target.value === "" ? null : Number(e.target.value),
            })
          }
        />
        <input
          placeholder="notes"
          className="rounded border border-border bg-background px-2 py-1 text-[11px] text-muted-foreground"
          value={draft.notes}
          onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
        />
        <button
          type="button"
          onClick={save}
          disabled={!dirty || isSaving}
          className="inline-flex items-center gap-1 self-start rounded border border-border bg-background px-2 py-1 text-[11px] text-foreground transition hover:bg-muted disabled:opacity-50"
        >
          <Save size={10} />
          Save
        </button>
      </div>
    </td>
  )
}
