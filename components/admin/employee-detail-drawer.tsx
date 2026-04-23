"use client"

import { useEffect, useMemo, useState, useTransition } from "react"
import {
  X,
  Save,
  Trash2,
  History,
  User,
  Contact,
  ShieldCheck,
  StickyNote,
  UserCheck,
  UserX,
  Undo2,
  Link2,
} from "lucide-react"
import {
  updateEmployee,
  deleteEmployee,
  setEmployeeStatus,
  applyRoleTemplate,
  setEmployeePermission,
  listEmployeeAudit,
  listLinkableAuthUsers,
} from "@/app/actions/admin-employees"
import {
  ACCESS_LEVEL_LABELS,
  ACCESS_LEVEL_ORDER,
  ACTIVE_TEMPLATE_KEYS,
  isLegacyTemplate,
  ROLE_TEMPLATES,
  SECTION_KEYS,
  SECTION_LABELS,
  type AccessLevel,
  type EmployeeAuditRow,
  type EmployeePermissionRow,
  type EmployeeRow,
  type SectionKey,
  type TemplateKey,
} from "@/lib/admin/employee-types"

type Tab = "overview" | "contact" | "permissions" | "notes" | "history"

const TABS: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
  { id: "overview", label: "Overview", icon: <User size={12} /> },
  { id: "contact", label: "Contact", icon: <Contact size={12} /> },
  { id: "permissions", label: "Permissions", icon: <ShieldCheck size={12} /> },
  { id: "notes", label: "Notes", icon: <StickyNote size={12} /> },
  { id: "history", label: "History", icon: <History size={12} /> },
]

type Props = {
  open: boolean
  row: EmployeeRow | null
  onClose: () => void
  onMutated: () => void
}

/**
 * 5-tab detail drawer for an employee. Structural mirror of the
 * content and product drawers — dirty-checked save for core fields,
 * one-click lifecycle for status / template / permission cells so the
 * audit log reads cleanly.
 */
export function EmployeeDetailDrawer({ open, row, onClose, onMutated }: Props) {
  const [draft, setDraft] = useState<EmployeeRow | null>(row)
  const [tab, setTab] = useState<Tab>("overview")
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [history, setHistory] = useState<EmployeeAuditRow[]>([])
  const [authCandidates, setAuthCandidates] = useState<
    Array<{ id: string; email: string | null; full_name: string | null }>
  >([])
  const [isSaving, startSave] = useTransition()
  const [isDeleting, startDelete] = useTransition()
  const [isLifecycle, startLifecycle] = useTransition()

  // Hydrate draft whenever the selected row changes.
  useEffect(() => {
    setDraft(row)
    setTab("overview")
    setErrorMsg(null)
    setHistory([])
  }, [row])

  // Fetch audit + auth candidates when drawer opens.
  useEffect(() => {
    if (!open || !row) return
    let cancelled = false
    ;(async () => {
      const res = await listEmployeeAudit(row.id)
      if (!cancelled && res.success) setHistory(res.data)
      const users = await listLinkableAuthUsers(row.id)
      if (!cancelled && users.success) setAuthCandidates(users.data)
    })()
    return () => {
      cancelled = true
    }
  }, [open, row])

  if (!open || !draft || !row) return null

  const dirty =
    draft.full_name !== row.full_name ||
    draft.email !== row.email ||
    (draft.phone ?? "") !== (row.phone ?? "") ||
    (draft.title ?? "") !== (row.title ?? "") ||
    (draft.linked_user_id ?? "") !== (row.linked_user_id ?? "") ||
    draft.internal_notes !== row.internal_notes

  function onSaveCore() {
    if (!draft || !row) return
    setErrorMsg(null)
    const patch: Parameters<typeof updateEmployee>[0] = { id: row.id }
    if (draft.full_name !== row.full_name) patch.full_name = draft.full_name
    if (draft.email !== row.email) patch.email = draft.email
    if ((draft.phone ?? "") !== (row.phone ?? "")) patch.phone = draft.phone
    if ((draft.title ?? "") !== (row.title ?? "")) patch.title = draft.title
    if ((draft.linked_user_id ?? "") !== (row.linked_user_id ?? "")) {
      patch.linked_user_id = draft.linked_user_id
    }
    if (draft.internal_notes !== row.internal_notes) {
      patch.internal_notes = draft.internal_notes
    }
    startSave(async () => {
      const res = await updateEmployee(patch)
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMutated()
      onClose()
    })
  }

  function onDelete() {
    if (!row) return
    startDelete(async () => {
      const res = await deleteEmployee({ id: row.id })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMutated()
      onClose()
    })
  }

  function onStatusChange(nextStatus: EmployeeRow["status"]) {
    if (!row) return
    startLifecycle(async () => {
      const res = await setEmployeeStatus({ id: row.id, status: nextStatus })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMutated()
    })
  }

  function onTemplateChange(next: TemplateKey) {
    if (!row) return
    startLifecycle(async () => {
      const res = await applyRoleTemplate({ id: row.id, template: next })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMutated()
    })
  }

  function onCellChange(section: SectionKey, level: AccessLevel) {
    if (!row) return
    startLifecycle(async () => {
      const res = await setEmployeePermission({
        employee_id: row.id,
        section_key: section,
        access_level: level,
      })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onMutated()
    })
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden
      />
      {/* Drawer */}
      <aside
        role="dialog"
        aria-labelledby="employee-drawer-title"
        className="fixed right-0 top-0 z-50 flex h-full w-full max-w-xl flex-col bg-card shadow-2xl border-l border-border/60"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-border/60 p-4">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Employee
            </p>
            <h2
              id="employee-drawer-title"
              className="truncate text-lg font-semibold text-foreground"
            >
              {row.full_name}
            </h2>
            <p className="truncate text-xs text-muted-foreground">{row.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X size={16} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-border/60 bg-secondary/30 px-2 overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === t.id
                  ? "text-primary border-b-2 border-primary -mb-[1px]"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {errorMsg && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMsg}
            </div>
          )}

          {tab === "overview" && (
            <div className="space-y-3">
              <Field label="Full name">
                <input
                  type="text"
                  value={draft.full_name}
                  onChange={(e) =>
                    setDraft({ ...draft, full_name: e.target.value })
                  }
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </Field>
              <Field label="Title">
                <input
                  type="text"
                  value={draft.title ?? ""}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  placeholder="e.g. Senior Technician"
                />
              </Field>
              <Field label="Role template">
                <select
                  value={draft.role_template}
                  onChange={(e) => onTemplateChange(e.target.value as TemplateKey)}
                  disabled={isLifecycle}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                >
                  {/* Active templates the admin can assign. */}
                  {ACTIVE_TEMPLATE_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {ROLE_TEMPLATES[k].label}
                    </option>
                  ))}
                  {/* If the current row is on a legacy template, include
                      that option once so the select renders the current
                      value correctly. Choosing anything else drops the
                      legacy value. */}
                  {isLegacyTemplate(draft.role_template) && (
                    <option value={draft.role_template}>
                      {ROLE_TEMPLATES[draft.role_template].label} (legacy)
                    </option>
                  )}
                </select>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  {ROLE_TEMPLATES[draft.role_template].description}
                </p>
                {isLegacyTemplate(draft.role_template) && (
                  <p className="mt-1 text-[11px] leading-relaxed text-amber-600 dark:text-amber-400">
                    This employee is on a legacy template. Saving a new
                    template here will reseed permissions and drop the
                    legacy assignment.
                  </p>
                )}
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  Changing the template reseeds all permissions to the new
                  defaults. Individual cells can then be overridden in the
                  Permissions tab.
                </p>
              </Field>

              <div className="rounded-lg border border-border/60 bg-secondary/20 p-3">
                <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Lifecycle
                </div>
                <div className="flex flex-wrap gap-2">
                  {row.status !== "active" && (
                    <ActionButton
                      onClick={() => onStatusChange("active")}
                      disabled={isLifecycle}
                      icon={<UserCheck size={12} />}
                      label="Reactivate"
                      tone="primary"
                    />
                  )}
                  {row.status !== "suspended" && (
                    <ActionButton
                      onClick={() => onStatusChange("suspended")}
                      disabled={isLifecycle}
                      icon={<UserX size={12} />}
                      label="Suspend"
                      tone="amber"
                    />
                  )}
                  {row.status !== "terminated" && (
                    <ActionButton
                      onClick={() => onStatusChange("terminated")}
                      disabled={isLifecycle}
                      icon={<Undo2 size={12} />}
                      label="Terminate"
                      tone="muted"
                    />
                  )}
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Current status: <span className="font-medium">{row.status}</span>
                </p>
              </div>
            </div>
          )}

          {tab === "contact" && (
            <div className="space-y-3">
              <Field label="Email">
                <input
                  type="email"
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </Field>
              <Field label="Phone">
                <input
                  type="tel"
                  value={draft.phone ?? ""}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  placeholder="(316) 555-0123"
                />
              </Field>
              <Field label="Linked auth user">
                <select
                  value={draft.linked_user_id ?? ""}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      linked_user_id: e.target.value || null,
                    })
                  }
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                >
                  <option value="">— Not linked —</option>
                  {/* Keep the current link available even if it's not in
                      the candidate list (candidates excludes rows already
                      linked to OTHER employees). */}
                  {draft.linked_user_id &&
                    !authCandidates.some((c) => c.id === draft.linked_user_id) && (
                      <option value={draft.linked_user_id}>
                        {row.linked_user_full_name ??
                          row.linked_user_email ??
                          draft.linked_user_id}{" "}
                        (current)
                      </option>
                    )}
                  {authCandidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name ?? c.email ?? c.id}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  <Link2 size={10} className="inline mr-1" />
                  Linking an auth user lets Phase 5 enforce this employee&apos;s
                  permissions when that user signs in to /admin.
                </p>
              </Field>
            </div>
          )}

          {tab === "permissions" && (
            <PermissionsMatrix
              permissions={row.permissions ?? []}
              onChange={onCellChange}
              disabled={isLifecycle}
            />
          )}

          {tab === "notes" && (
            <Field label="Internal notes">
              <textarea
                value={draft.internal_notes}
                onChange={(e) =>
                  setDraft({ ...draft, internal_notes: e.target.value })
                }
                rows={10}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                placeholder="Notes visible only to admins…"
              />
            </Field>
          )}

          {tab === "history" && (
            <ul className="space-y-2">
              {history.length === 0 && (
                <li className="rounded-lg border border-border/60 bg-secondary/20 px-3 py-2 text-xs text-muted-foreground">
                  No history yet.
                </li>
              )}
              {history.map((h) => (
                <li
                  key={h.id}
                  className="rounded-lg border border-border/60 bg-card/60 px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">
                      {h.action}
                    </span>
                    <time className="text-muted-foreground">
                      {new Date(h.created_at).toLocaleString()}
                    </time>
                  </div>
                  <div className="mt-0.5 text-muted-foreground">
                    {h.actor_name ?? h.actor_email ?? "—"}
                  </div>
                  {h.note && (
                    <div className="mt-1 text-muted-foreground italic">“{h.note}”</div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-border/60 bg-secondary/20 p-3">
          <button
            type="button"
            onClick={onDelete}
            disabled={isDeleting}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
          >
            <Trash2 size={12} />
            {isDeleting ? "Deleting…" : "Delete"}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Close
            </button>
            <button
              type="button"
              onClick={onSaveCore}
              disabled={!dirty || isSaving}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
            >
              <Save size={12} />
              {isSaving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function Field({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      {children}
    </label>
  )
}

function ActionButton({
  onClick,
  disabled,
  icon,
  label,
  tone,
}: {
  onClick: () => void
  disabled: boolean
  icon: React.ReactNode
  label: string
  tone: "primary" | "amber" | "muted"
}) {
  const cls =
    tone === "primary"
      ? "bg-primary text-primary-foreground hover:bg-primary/90"
      : tone === "amber"
        ? "bg-[var(--elevate-gold,hsl(38_92%_50%))]/15 text-[var(--elevate-gold,hsl(38_92%_50%))] hover:bg-[var(--elevate-gold,hsl(38_92%_50%))]/25"
        : "bg-secondary text-foreground hover:bg-secondary/80"
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium disabled:opacity-50 ${cls}`}
    >
      {icon}
      {label}
    </button>
  )
}

function PermissionsMatrix({
  permissions,
  onChange,
  disabled,
}: {
  permissions: EmployeePermissionRow[]
  onChange: (section: SectionKey, level: AccessLevel) => void
  disabled: boolean
}) {
  const byKey = useMemo(() => {
    const m = new Map<SectionKey, AccessLevel>()
    for (const p of permissions) m.set(p.section_key, p.access_level)
    return m
  }, [permissions])

  return (
    <div className="overflow-hidden rounded-lg border border-border/60">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-secondary/40 text-muted-foreground">
            <th className="px-3 py-2 text-left font-medium">Section</th>
            <th className="px-3 py-2 text-left font-medium">Access</th>
          </tr>
        </thead>
        <tbody>
          {SECTION_KEYS.map((key) => {
            const level: AccessLevel = byKey.get(key) ?? "none"
            return (
              <tr key={key} className="border-t border-border/60">
                <td className="px-3 py-2 text-foreground">{SECTION_LABELS[key]}</td>
                <td className="px-3 py-2">
                  <select
                    value={level}
                    disabled={disabled}
                    onChange={(e) => onChange(key, e.target.value as AccessLevel)}
                    className="rounded-md border border-border bg-background px-2 py-1 text-xs"
                  >
                    {ACCESS_LEVEL_ORDER.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {ACCESS_LEVEL_LABELS[lvl]}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="border-t border-border/60 bg-secondary/20 px-3 py-2 text-[11px] text-muted-foreground">
        Phase 4 records these permissions. Phase 5 will enforce them at the
        sidebar + server-action layer.
      </p>
    </div>
  )
}
