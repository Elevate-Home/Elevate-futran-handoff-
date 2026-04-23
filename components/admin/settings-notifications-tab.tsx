"use client"

import { useEffect, useState, useTransition } from "react"
import { Save } from "lucide-react"
import { updateAdminSetting } from "@/app/actions/admin-settings"
import type { NotificationsSettingValue } from "@/lib/admin/settings-types"

/**
 * Notifications tab. Internal-ops settings (RLS service-role only).
 * Controls whether preorder confirmation emails go out, where admin
 * copies are sent, and an optional override for the global low-stock
 * threshold (per-product overrides win).
 */
export function SettingsNotificationsTab({
  value,
  onSaved,
}: {
  value: NotificationsSettingValue
  onSaved: () => void
}) {
  const [draft, setDraft] = useState<NotificationsSettingValue>(value)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isSaving, startSave] = useTransition()

  useEffect(() => {
    setDraft(value)
  }, [value])

  const dirty =
    draft.preorder_confirmation_enabled !== value.preorder_confirmation_enabled ||
    draft.preorder_admin_notify_email !== value.preorder_admin_notify_email ||
    draft.low_stock_threshold_override !== value.low_stock_threshold_override

  function save() {
    setErrorMsg(null)
    startSave(async () => {
      const res = await updateAdminSetting({ key: "notifications", value: draft })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onSaved()
    })
  }

  return (
    <div className="space-y-4 rounded-xl border border-border/60 bg-card/40 p-4">
      <label className="flex items-start gap-2 rounded-md border border-border/60 bg-background/50 px-3 py-2">
        <input
          type="checkbox"
          checked={draft.preorder_confirmation_enabled}
          onChange={(e) =>
            setDraft({ ...draft, preorder_confirmation_enabled: e.target.checked })
          }
          className="mt-0.5"
        />
        <span className="text-sm text-foreground">
          Send preorder confirmation emails to customers
          <span className="block text-[11px] text-muted-foreground">
            When off, no transactional confirmation email is sent after a successful
            preorder. Admin notifications are unaffected.
          </span>
        </span>
      </label>

      <Field label="Admin notify email">
        <input
          type="email"
          value={draft.preorder_admin_notify_email}
          onChange={(e) =>
            setDraft({ ...draft, preorder_admin_notify_email: e.target.value })
          }
          placeholder="ops@elevatehomeapp.com"
          className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <p className="mt-1 text-[11px] text-muted-foreground">
          Where new-preorder notifications are CC&apos;d. Leave blank to disable.
        </p>
      </Field>

      <Field label="Low-stock threshold override">
        <input
          type="number"
          min={0}
          value={draft.low_stock_threshold_override ?? ""}
          onChange={(e) => {
            const raw = e.target.value
            setDraft({
              ...draft,
              low_stock_threshold_override:
                raw === "" ? null : Math.max(0, Number(raw)),
            })
          }}
          placeholder="(use per-product threshold)"
          className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <p className="mt-1 text-[11px] text-muted-foreground">
          Global floor across all products. Per-product thresholds (set in the
          Store section) still win when higher.
        </p>
      </Field>

      {errorMsg && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          {errorMsg}
        </div>
      )}

      <div className="flex items-center justify-end gap-2">
        <span className="text-[11px] text-muted-foreground">
          {dirty ? "Unsaved changes" : "All changes saved"}
        </span>
        <button
          type="button"
          onClick={save}
          disabled={!dirty || isSaving}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          <Save size={12} />
          {isSaving ? "Saving..." : "Save notifications"}
        </button>
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      {children}
    </label>
  )
}
