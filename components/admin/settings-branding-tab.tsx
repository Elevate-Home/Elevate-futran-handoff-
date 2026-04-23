"use client"

import { useEffect, useState, useTransition } from "react"
import { Save } from "lucide-react"
import { updateAdminSetting } from "@/app/actions/admin-settings"
import type { BrandingSettingValue } from "@/lib/admin/settings-types"

/**
 * Branding tab. Four fields: site title, logo url, primary color hex,
 * and footer blurb. Save button is enabled only when local state
 * differs from the loaded value (dirty tracking).
 */
export function SettingsBrandingTab({
  value,
  onSaved,
}: {
  value: BrandingSettingValue
  onSaved: () => void
}) {
  const [draft, setDraft] = useState<BrandingSettingValue>(value)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isSaving, startSave] = useTransition()

  // Re-sync when parent reloads (e.g. after refresh).
  useEffect(() => {
    setDraft(value)
  }, [value])

  const dirty =
    draft.site_title !== value.site_title ||
    draft.logo_url !== value.logo_url ||
    draft.primary_color !== value.primary_color ||
    draft.footer_blurb !== value.footer_blurb

  function save() {
    setErrorMsg(null)
    startSave(async () => {
      const res = await updateAdminSetting({ key: "branding", value: draft })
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
        <Field label="Site title">
          <input
            type="text"
            value={draft.site_title}
            onChange={(e) => setDraft({ ...draft, site_title: e.target.value })}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </Field>
        <Field label="Logo URL">
          <input
            type="text"
            value={draft.logo_url}
            onChange={(e) => setDraft({ ...draft, logo_url: e.target.value })}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            placeholder="/logo.png or https://..."
          />
        </Field>
        <Field label="Primary color (hex)">
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={normalizeHex(draft.primary_color)}
              onChange={(e) => setDraft({ ...draft, primary_color: e.target.value })}
              className="h-9 w-12 cursor-pointer rounded-md border border-input bg-background"
              aria-label="Primary color picker"
            />
            <input
              type="text"
              value={draft.primary_color}
              onChange={(e) => setDraft({ ...draft, primary_color: e.target.value })}
              className="flex-1 rounded-md border border-input bg-background px-3 py-1.5 font-mono text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="#2f7a57"
            />
          </div>
        </Field>
        <Field label="Footer blurb">
          <textarea
            value={draft.footer_blurb}
            onChange={(e) => setDraft({ ...draft, footer_blurb: e.target.value })}
            rows={3}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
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
          {isSaving ? "Saving..." : "Save branding"}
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

// Color input requires a 7-char hex; if the user typed something
// shorter we just feed the picker a sane fallback.
function normalizeHex(input: string): string {
  if (/^#[0-9a-fA-F]{6}$/.test(input)) return input
  return "#2f7a57"
}
