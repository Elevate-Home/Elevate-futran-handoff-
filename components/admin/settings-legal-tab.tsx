"use client"

import { useEffect, useState, useTransition } from "react"
import { Save } from "lucide-react"
import { updateAdminSetting } from "@/app/actions/admin-settings"
import type { LegalSettingValue } from "@/lib/admin/settings-types"

/**
 * Legal tab. URLs to privacy/terms pages, and a master switch for
 * the cookie consent banner.
 */
export function SettingsLegalTab({
  value,
  onSaved,
}: {
  value: LegalSettingValue
  onSaved: () => void
}) {
  const [draft, setDraft] = useState<LegalSettingValue>(value)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isSaving, startSave] = useTransition()

  useEffect(() => {
    setDraft(value)
  }, [value])

  const dirty =
    draft.privacy_url !== value.privacy_url ||
    draft.terms_url !== value.terms_url ||
    draft.cookie_banner_enabled !== value.cookie_banner_enabled

  function save() {
    setErrorMsg(null)
    startSave(async () => {
      const res = await updateAdminSetting({ key: "legal", value: draft })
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
        <Field label="Privacy URL">
          <input
            type="text"
            value={draft.privacy_url}
            onChange={(e) => setDraft({ ...draft, privacy_url: e.target.value })}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            placeholder="/legal/privacy"
          />
        </Field>
        <Field label="Terms URL">
          <input
            type="text"
            value={draft.terms_url}
            onChange={(e) => setDraft({ ...draft, terms_url: e.target.value })}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            placeholder="/legal/terms"
          />
        </Field>
      </div>

      <label className="flex items-start gap-2 rounded-md border border-border/60 bg-background/50 px-3 py-2">
        <input
          type="checkbox"
          checked={draft.cookie_banner_enabled}
          onChange={(e) =>
            setDraft({ ...draft, cookie_banner_enabled: e.target.checked })
          }
          className="mt-0.5"
        />
        <span className="text-sm text-foreground">
          Enable cookie consent banner
          <span className="block text-[11px] text-muted-foreground">
            Shows a dismissible banner on the customer site asking visitors to
            accept tracking cookies.
          </span>
        </span>
      </label>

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
          {isSaving ? "Saving..." : "Save legal"}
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
