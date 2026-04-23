"use client"

import { useEffect, useState, useTransition } from "react"
import { Save } from "lucide-react"
import { updateAdminSetting } from "@/app/actions/admin-settings"
import type { SupportSettingValue } from "@/lib/admin/settings-types"

/**
 * Support tab. Public contact info shown on the customer site.
 */
export function SettingsSupportTab({
  value,
  onSaved,
}: {
  value: SupportSettingValue
  onSaved: () => void
}) {
  const [draft, setDraft] = useState<SupportSettingValue>(value)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isSaving, startSave] = useTransition()

  useEffect(() => {
    setDraft(value)
  }, [value])

  const dirty =
    draft.email !== value.email ||
    draft.phone !== value.phone ||
    draft.hours !== value.hours ||
    draft.contact_cta_label !== value.contact_cta_label

  function save() {
    setErrorMsg(null)
    startSave(async () => {
      const res = await updateAdminSetting({ key: "support", value: draft })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onSaved()
    })
  }

  return (
    <div className="space-y-4 rounded-xl border border-border/60 bg-card/40 p-4">
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Email">
          <input
            type="email"
            value={draft.email}
            onChange={(e) => setDraft({ ...draft, email: e.target.value })}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </Field>
        <Field label="Phone">
          <input
            type="tel"
            value={draft.phone}
            onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </Field>
        <Field label="Hours">
          <input
            type="text"
            value={draft.hours}
            onChange={(e) => setDraft({ ...draft, hours: e.target.value })}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            placeholder="Mon-Fri 8am-6pm CT"
          />
        </Field>
        <Field label="Contact CTA label">
          <input
            type="text"
            value={draft.contact_cta_label}
            onChange={(e) => setDraft({ ...draft, contact_cta_label: e.target.value })}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            placeholder="Message support"
          />
        </Field>
      </div>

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
          {isSaving ? "Saving..." : "Save support"}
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
