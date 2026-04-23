"use client"

import { useEffect, useState, useTransition } from "react"
import { Save, ShieldAlert } from "lucide-react"
import { updateAppConfig } from "@/app/actions/admin-config"
import type { AppConfigRow } from "@/lib/admin/config-types"

type Props = {
  cfg: AppConfigRow | null
  onMutated: () => void
}

/**
 * Maintenance mode toggle + message textarea.
 *
 * When enabled, the customer root layout renders <MaintenanceBanner />
 * above the app shell. Admins keep full access regardless — the admin
 * layout doesn't read this flag.
 */
export function MaintenanceModePanel({ cfg, onMutated }: Props) {
  const [enabled, setEnabled] = useState(cfg?.maintenance_mode ?? false)
  const [message, setMessage] = useState(cfg?.maintenance_message ?? "")
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isSaving, startSave] = useTransition()

  useEffect(() => {
    setEnabled(cfg?.maintenance_mode ?? false)
    setMessage(cfg?.maintenance_message ?? "")
  }, [cfg])

  const dirty =
    enabled !== (cfg?.maintenance_mode ?? false) ||
    message !== (cfg?.maintenance_message ?? "")

  function save() {
    setErrorMsg(null)
    startSave(async () => {
      const res = await updateAppConfig({
        patch: {
          maintenance_mode: enabled,
          maintenance_message: message,
        },
      })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMutated()
    })
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-background/60 p-4">
      <div className="flex items-start gap-3">
        <div className="rounded-md bg-orange-100 p-2 text-orange-700 dark:bg-orange-500/10 dark:text-orange-400">
          <ShieldAlert size={18} />
        </div>
        <div className="flex-1">
          <h2 className="text-sm font-semibold">Maintenance mode</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Show a maintenance banner on the customer app. Admins keep full
            access at <code>/admin</code> regardless of this setting. The
            toggle takes effect on the next page load.
          </p>
        </div>
      </div>

      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="h-4 w-4"
        />
        <span className="font-medium">Enable maintenance mode</span>
      </label>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">
          Banner message
        </label>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={3}
          placeholder="We'll be back shortly — performing scheduled maintenance."
          className="rounded border border-border bg-background px-2 py-1.5 text-xs"
        />
      </div>

      {errorMsg && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          {errorMsg}
        </div>
      )}

      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={save}
          disabled={!dirty || isSaving}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
        >
          <Save size={12} />
          {isSaving ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  )
}
