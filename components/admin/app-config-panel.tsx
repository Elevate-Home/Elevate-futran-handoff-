"use client"

import { useEffect, useState, useTransition } from "react"
import { Save } from "lucide-react"
import { updateAppConfig } from "@/app/actions/admin-config"
import type { AppConfigRow } from "@/lib/admin/config-types"

type Props = {
  cfg: AppConfigRow | null
  onMutated: () => void
}

/**
 * Free-form JSON editor over app_config.config. Intentionally simple
 * — the seed includes 3 keys (max_upload_mb, support_email_override,
 * feature_flag_hash_salt) but anything the app reads via getAppConfig
 * can live here.
 *
 * Invalid JSON shows inline; it never corrupts the saved value.
 */
export function AppConfigPanel({ cfg, onMutated }: Props) {
  const initial = cfg ? JSON.stringify(cfg.config ?? {}, null, 2) : "{}"
  const [text, setText] = useState(initial)
  const [parseError, setParseError] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isSaving, startSave] = useTransition()

  useEffect(() => {
    setText(cfg ? JSON.stringify(cfg.config ?? {}, null, 2) : "{}")
    setParseError(null)
  }, [cfg])

  function save() {
    setErrorMsg(null)
    setParseError(null)
    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(text)
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        setParseError("Top-level value must be a JSON object.")
        return
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Invalid JSON.")
      return
    }

    startSave(async () => {
      const res = await updateAppConfig({ patch: { config: parsed } })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMutated()
    })
  }

  const dirty = text !== initial

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-background/60 p-4">
      <div>
        <h2 className="text-sm font-semibold">App config</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Operational key/value configuration for the customer app. Edited as
          raw JSON. Keys consumed today include <code>max_upload_mb</code>,{" "}
          <code>support_email_override</code>, and{" "}
          <code>feature_flag_hash_salt</code>. Singleton row —
          <code> id = &quot;global&quot; </code>.
        </p>
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={14}
        spellCheck={false}
        className="rounded border border-border bg-background px-2 py-1.5 font-mono text-xs"
      />

      {parseError && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          {parseError}
        </div>
      )}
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
          {isSaving ? "Saving…" : "Save JSON"}
        </button>
      </div>
    </div>
  )
}
