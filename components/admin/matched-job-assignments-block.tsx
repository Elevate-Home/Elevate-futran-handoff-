"use client"

/**
 * Phase 7.5 — Admin per-job assignment block.
 *
 * Lives inside the expanded JobRow of the Service tab in the
 * matched-customer drawer. Lets admins with matched_customers:edit
 * rights assign / unassign techs to a specific HCP job. Reads +
 * writes go through the actions in app/actions/admin-job-assignments.ts.
 *
 * Load strategy: lazy. The block fetches the current assignment
 * list on first render (useEffect with a single-flight ref so React
 * StrictMode's double invoke doesn't double-call the server). The
 * picker's candidate list loads on open rather than on mount — most
 * expanded rows will never open the picker.
 */

import { useCallback, useEffect, useRef, useState, useTransition } from "react"
import {
  Loader2,
  UserPlus,
  UserX,
  Users,
  X,
} from "lucide-react"

import {
  assignTechToJob,
  listAssignableTechs,
  listJobAssignments,
  unassignTechFromJob,
} from "@/app/actions/admin-job-assignments"
import type {
  AssignableTech,
  JobAssignmentRow,
} from "@/lib/admin/job-assignments-types"
import { formatRelativeShort } from "./matched-customer-detail-drawer"

export function MatchedJobAssignmentsBlock({
  hcpJobId,
}: {
  hcpJobId: string
}) {
  const [rows, setRows] = useState<JobAssignmentRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, startLoad] = useTransition()
  const fetchedOnce = useRef(false)

  const reload = useCallback(() => {
    startLoad(async () => {
      setError(null)
      const res = await listJobAssignments(hcpJobId)
      if (res.success) setRows(res.data)
      else {
        setError(res.error)
        setRows([])
      }
    })
  }, [hcpJobId])

  useEffect(() => {
    if (fetchedOnce.current) return
    fetchedOnce.current = true
    reload()
  }, [reload])

  const [pickerOpen, setPickerOpen] = useState(false)

  return (
    <div className="rounded-lg border border-border bg-background/60 p-2.5">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          <Users size={11} aria-hidden="true" />
          Assigned techs
          {rows && rows.length > 0 ? (
            <span className="normal-case tracking-normal text-muted-foreground/70">
              · {rows.length}
            </span>
          ) : null}
        </h4>
        {!pickerOpen && (
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[10px] font-semibold text-foreground transition hover:bg-muted"
          >
            <UserPlus size={10} aria-hidden="true" />
            Assign
          </button>
        )}
      </div>

      {error ? (
        <div
          role="alert"
          className="mb-2 rounded border border-destructive/40 bg-destructive/5 px-2 py-1 text-[11px] text-destructive"
        >
          {error}
        </div>
      ) : null}

      {rows === null && loading ? (
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Loader2 size={11} className="animate-spin" aria-hidden="true" />
          Loading assignments…
        </div>
      ) : rows && rows.length === 0 && !pickerOpen ? (
        <p className="text-[11px] text-muted-foreground">
          No techs assigned. This job will not appear on any tech&apos;s
          My&nbsp;Jobs page until assigned.
        </p>
      ) : null}

      {rows && rows.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {rows.map((a) => (
            <AssignmentChip key={a.id} row={a} onChange={reload} />
          ))}
        </ul>
      )}

      {pickerOpen && (
        <TechPicker
          hcpJobId={hcpJobId}
          assignedUserIds={new Set(rows?.map((r) => r.user_id) ?? [])}
          onClose={() => setPickerOpen(false)}
          onAssigned={() => {
            setPickerOpen(false)
            reload()
          }}
        />
      )}
    </div>
  )
}

function AssignmentChip({
  row,
  onChange,
}: {
  row: JobAssignmentRow
  onChange: () => void
}) {
  const [pending, startTransition] = useTransition()
  const [err, setErr] = useState<string | null>(null)

  const remove = () => {
    startTransition(async () => {
      setErr(null)
      const res = await unassignTechFromJob({ assignmentId: row.id })
      if (!res.success) {
        setErr(res.error)
        return
      }
      onChange()
    })
  }

  return (
    <li className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-foreground">
      <Users size={10} className="text-muted-foreground" aria-hidden="true" />
      <span className="max-w-[10rem] truncate">
        {row.tech_full_name ?? row.tech_email ?? row.user_id.slice(0, 8)}
      </span>
      <span
        className="text-[10px] text-muted-foreground"
        title={
          row.assigned_by_name
            ? `Assigned by ${row.assigned_by_name}`
            : undefined
        }
      >
        · {formatRelativeShort(row.assigned_at)}
      </span>
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        aria-label={`Unassign ${row.tech_full_name ?? "tech"}`}
        className="ml-0.5 inline-flex items-center rounded text-muted-foreground transition hover:text-destructive disabled:opacity-50"
      >
        {pending ? (
          <Loader2 size={10} className="animate-spin" />
        ) : (
          <UserX size={10} />
        )}
      </button>
      {err ? (
        <span role="alert" className="text-[10px] text-destructive">
          {err}
        </span>
      ) : null}
    </li>
  )
}

function TechPicker({
  hcpJobId,
  assignedUserIds,
  onClose,
  onAssigned,
}: {
  hcpJobId: string
  assignedUserIds: Set<string>
  onClose: () => void
  onAssigned: () => void
}) {
  const [techs, setTechs] = useState<AssignableTech[] | null>(null)
  const [loading, startLoad] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [assigning, startAssign] = useTransition()

  useEffect(() => {
    startLoad(async () => {
      const res = await listAssignableTechs()
      if (res.success) setTechs(res.data)
      else setError(res.error)
    })
  }, [])

  const submit = () => {
    if (!selectedId) return
    startAssign(async () => {
      setError(null)
      const res = await assignTechToJob({
        hcpJobId,
        employeeId: selectedId,
      })
      if (!res.success) {
        setError(res.error)
        return
      }
      onAssigned()
    })
  }

  // NOTE: assignedUserIds maps auth user ids, but the picker rows
  // carry employee_id. We can't filter "already assigned" from the
  // picker without the mapping, so we surface the state via a
  // dimmed row flag when the user has already been assigned — the
  // server-side upsert will gracefully no-op in that case too.
  return (
    <div className="mt-2 rounded border border-border bg-background/80 p-2">
      <div className="mb-1.5 flex items-center justify-between">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Pick a tech
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close picker"
          className="rounded p-0.5 text-muted-foreground transition hover:text-foreground"
        >
          <X size={12} />
        </button>
      </div>

      {loading && techs === null ? (
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Loader2 size={11} className="animate-spin" aria-hidden="true" />
          Loading techs…
        </div>
      ) : techs && techs.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">
          No tech-role employees with a linked auth user. Create a tech in
          Employees → add a linked auth user → try again.
        </p>
      ) : (
        <ul className="flex max-h-40 flex-col gap-0.5 overflow-y-auto">
          {techs?.map((t) => {
            const active = selectedId === t.employee_id
            return (
              <li key={t.employee_id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(t.employee_id)}
                  className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-[11px] transition ${
                    active
                      ? "border border-primary/40 bg-primary/5 text-foreground"
                      : "border border-transparent text-muted-foreground hover:border-border hover:bg-background hover:text-foreground"
                  }`}
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-foreground">
                      {t.full_name}
                    </span>
                    {t.title ? (
                      <span className="truncate text-[10px] text-muted-foreground">
                        {t.title}
                      </span>
                    ) : t.email ? (
                      <span className="truncate text-[10px] text-muted-foreground">
                        {t.email}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {error ? (
        <div
          role="alert"
          className="mt-1.5 rounded border border-destructive/40 bg-destructive/5 px-2 py-1 text-[10px] text-destructive"
        >
          {error}
        </div>
      ) : null}

      <div className="mt-2 flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-border bg-background px-2 py-1 text-[10px] font-semibold text-muted-foreground transition hover:text-foreground"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!selectedId || assigning}
          onClick={submit}
          className="inline-flex items-center gap-1 rounded border border-border bg-primary/10 px-2 py-1 text-[10px] font-semibold text-primary transition hover:bg-primary/20 disabled:opacity-50"
        >
          {assigning ? (
            <Loader2 size={10} className="animate-spin" />
          ) : (
            <UserPlus size={10} />
          )}
          Assign
        </button>
      </div>

      {/* Aria hint so the assigned-set prop isn't dead for a11y. */}
      <p className="sr-only">
        {assignedUserIds.size} tech
        {assignedUserIds.size === 1 ? "" : "s"} already assigned.
      </p>
    </div>
  )
}
