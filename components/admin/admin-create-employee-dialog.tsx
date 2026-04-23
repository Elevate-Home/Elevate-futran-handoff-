"use client"

import { useState, useTransition } from "react"
import { X, UserPlus } from "lucide-react"
import { createEmployee } from "@/app/actions/admin-employees"
import {
  ACTIVE_TEMPLATE_KEYS,
  ROLE_TEMPLATES,
  type ActiveTemplateKey,
  type TemplateKey,
} from "@/lib/admin/employee-types"

type Props = {
  open: boolean
  onClose: () => void
  onCreated: () => void
}

/**
 * Minimal new-employee dialog. Captures only the fields that
 * createEmployee() requires; everything else (phone, title, linked
 * auth user, notes, individual permission cells) is set from the
 * drawer after creation.
 */
export function AdminCreateEmployeeDialog({ open, onClose, onCreated }: Props) {
  const [fullName, setFullName] = useState("")
  const [email, setEmail] = useState("")
  // Restricted to the assignable active templates — legacy
  // "manager" / "dispatcher" / "viewer" are readable for existing
  // employees but no longer assignable on new ones
  // (see ACTIVE_TEMPLATE_KEYS in lib/admin/employee-types).
  // "support" is the more common starting point for most new hires;
  // admins can promote to "tech" from the drawer when needed.
  const [template, setTemplate] = useState<ActiveTemplateKey>("support")
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isSubmitting, startSubmit] = useTransition()

  if (!open) return null

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)
    startSubmit(async () => {
      const res = await createEmployee({
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        // ActiveTemplateKey narrows TemplateKey. The DB + server action
        // still accept the wider type, so this cast is safe.
        role_template: template as TemplateKey,
      })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      setFullName("")
      setEmail("")
      setTemplate("support")
      onCreated()
      onClose()
    })
  }

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden
      />
      <div
        role="dialog"
        aria-labelledby="create-employee-title"
        className="fixed left-1/2 top-1/2 z-50 w-[95vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border/60 bg-card p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              New employee
            </p>
            <h2 id="create-employee-title" className="text-base font-semibold text-foreground">
              Invite a teammate
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
            aria-label="Close dialog"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={onSubmit} className="mt-4 space-y-3">
          <label className="block space-y-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Full name
            </span>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              placeholder="Alex Morgan"
              autoFocus
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Email
            </span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              placeholder="alex@elevate.example"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Role template
            </span>
            <select
              value={template}
              onChange={(e) => setTemplate(e.target.value as ActiveTemplateKey)}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            >
              {ACTIVE_TEMPLATE_KEYS.map((k) => (
                <option key={k} value={k}>
                  {ROLE_TEMPLATES[k].label}
                </option>
              ))}
            </select>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {ROLE_TEMPLATES[template].description}
            </p>
          </label>

          {errorMsg && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
            >
              <UserPlus size={12} />
              {isSubmitting ? "Creating…" : "Create employee"}
            </button>
          </div>
        </form>
      </div>
    </>
  )
}
