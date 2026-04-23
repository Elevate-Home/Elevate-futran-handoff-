"use client"

import { useState } from "react"
import {
  deleteErrorLog,
  clearAllErrorLogs,
  type ErrorLogRow,
} from "@/app/actions/admin"
import { Trash2, AlertTriangle, Loader2 } from "lucide-react"

type Props = {
  logs: ErrorLogRow[]
  error: string | null
  onChanged: () => void
}

export function AdminErrorLogs({ logs, error, onChanged }: Props) {
  const [busyId, setBusyId] = useState<string | null>(null)
  const [clearing, setClearing] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  async function handleDelete(id: string) {
    setBusyId(id)
    setActionError(null)
    const res = await deleteErrorLog({ id })
    setBusyId(null)
    if (!res.success) {
      setActionError(res.error)
      return
    }
    onChanged()
  }

  async function handleClearAll() {
    setClearing(true)
    setActionError(null)
    const res = await clearAllErrorLogs()
    setClearing(false)
    setConfirmClear(false)
    if (!res.success) {
      setActionError(res.error)
      return
    }
    onChanged()
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Recent errors
          </h2>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            From <code className="font-mono">public.error_logs</code> &mdash;
            most recent 100.
          </p>
        </div>
        {logs.length > 0 &&
          (confirmClear ? (
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmClear(false)}
                className="px-3 py-2 rounded-lg border border-border text-xs font-medium text-foreground hover:bg-secondary transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleClearAll}
                disabled={clearing}
                className="px-3 py-2 rounded-lg bg-destructive text-destructive-foreground text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {clearing && <Loader2 size={12} className="animate-spin" />}
                Clear all
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-destructive/40 text-destructive text-xs font-semibold hover:bg-destructive/10 transition-colors"
            >
              <Trash2 size={12} />
              Clear all
            </button>
          ))}
      </div>

      {(error || actionError) && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs leading-relaxed text-destructive"
        >
          <div className="font-semibold mb-0.5">Error log panel</div>
          <div className="text-destructive/90 break-words">
            {error || actionError}
          </div>
        </div>
      )}

      {logs.length === 0 ? (
        <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm px-6 py-12 text-center">
          <AlertTriangle
            size={20}
            className="mx-auto mb-2 text-muted-foreground"
          />
          <p className="text-sm text-foreground font-medium">No errors logged</p>
          <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
            When server actions or API routes fail, they&apos;ll show up here.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {logs.map((log) => (
            <li
              key={log.id}
              className="rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm px-4 py-3"
            >
              <div className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-destructive/15 flex items-center justify-center shrink-0 mt-0.5">
                  <AlertTriangle size={13} className="text-destructive" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-0.5">
                    <span className="text-[11px] font-mono font-semibold text-foreground uppercase tracking-wider">
                      {log.context}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                    {log.user_email && (
                      <span className="text-[10px] text-muted-foreground truncate">
                        &bull; {log.user_email}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-foreground leading-relaxed break-words">
                    {log.message}
                  </p>
                  {log.metadata &&
                    Object.keys(log.metadata).length > 0 && (
                      <details className="mt-2">
                        <summary className="text-[11px] text-muted-foreground cursor-pointer hover:text-foreground">
                          Metadata
                        </summary>
                        <pre className="mt-1 text-[11px] font-mono bg-secondary/40 rounded-lg p-2 overflow-x-auto text-muted-foreground">
                          {JSON.stringify(log.metadata, null, 2)}
                        </pre>
                      </details>
                    )}
                </div>
                <button
                  onClick={() => handleDelete(log.id)}
                  disabled={busyId === log.id}
                  className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50"
                  aria-label="Delete log entry"
                >
                  {busyId === log.id ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Trash2 size={13} />
                  )}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
