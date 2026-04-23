"use client"

import { useState, useTransition } from "react"
import { X, Save } from "lucide-react"
import { createPreorderAsAdmin } from "@/app/actions/admin-preorders"
import type { PreorderAssignee } from "@/lib/admin/preorder-types"
import {
  PREORDER_STATUS_ORDER,
  PREORDER_STATUS_LABEL,
} from "./preorder-filters"

type Props = {
  open: boolean
  onClose: () => void
  assignees: PreorderAssignee[]
  onCreated: () => void
}

/**
 * Manual preorder creation used by the office when a customer calls in
 * and the agent is taking the $49 over the phone (check, cash, or
 * card-not-present charge taken outside Stripe). Deliberately defaults
 * to status='paid' because that's the common path -- the agent only
 * creates a record once they've actually got the money.
 *
 * If the admin leaves status on the default `paid`, the server action
 * will also stamp `paid_at` to now, so the Dashboard's revenue rollup
 * picks it up immediately.
 */
export function AdminCreatePreorderDialog({
  open,
  onClose,
  assignees,
  onCreated,
}: Props) {
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [address, setAddress] = useState("")
  const [city, setCity] = useState("")
  const [state, setState] = useState("")
  const [zip, setZip] = useState("")
  const [status, setStatus] = useState("paid")
  const [amountCents, setAmountCents] = useState("4900")
  const [assignedTo, setAssignedTo] = useState("")
  const [notes, setNotes] = useState("")
  const [isPending, startTransition] = useTransition()
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  if (!open) return null

  function resetAndClose() {
    setFirstName("")
    setLastName("")
    setEmail("")
    setPhone("")
    setAddress("")
    setCity("")
    setState("")
    setZip("")
    setStatus("paid")
    setAmountCents("4900")
    setAssignedTo("")
    setNotes("")
    setErrorMsg(null)
    onClose()
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)
    const amt = parseInt(amountCents, 10)
    if (!Number.isFinite(amt) || amt < 0) {
      setErrorMsg("Amount must be a non-negative integer in cents.")
      return
    }
    startTransition(async () => {
      const res = await createPreorderAsAdmin({
        email,
        firstName,
        lastName,
        phone,
        address,
        city,
        state,
        zip,
        status,
        amountCents: amt,
        assignedTo: assignedTo || null,
        internalNotes: notes || null,
      })
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      onCreated()
      resetAndClose()
    })
  }

  return (
    <>
      <div
        className="fixed inset-0 bg-background/70 backdrop-blur-sm z-40"
        onClick={resetAndClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-label="New preorder"
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-xl max-h-[90vh] bg-card border border-border/60 rounded-xl z-50 overflow-y-auto"
      >
        <div className="sticky top-0 bg-card/95 backdrop-blur-md border-b border-border/60 px-5 py-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-foreground">New preorder</h2>
          <button
            type="button"
            onClick={resetAndClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {errorMsg && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="First name"
              value={firstName}
              onChange={setFirstName}
              required
            />
            <Input
              label="Last name"
              value={lastName}
              onChange={setLastName}
              required
            />
          </div>
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={setEmail}
            required
          />
          <Input
            label="Phone"
            type="tel"
            value={phone}
            onChange={setPhone}
            required
          />
          <Input label="Street address" value={address} onChange={setAddress} required />
          <div className="grid grid-cols-[1fr_80px_120px] gap-2">
            <Input label="City" value={city} onChange={setCity} required />
            <Input
              label="State"
              value={state}
              onChange={(v) => setState(v.toUpperCase())}
              maxLength={2}
              required
              className="uppercase"
            />
            <Input label="ZIP" value={zip} onChange={setZip} required />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Status
              </span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
              >
                {PREORDER_STATUS_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {PREORDER_STATUS_LABEL[s] ?? s}
                  </option>
                ))}
              </select>
            </label>
            <Input
              label="Amount (cents)"
              type="number"
              value={amountCents}
              onChange={setAmountCents}
            />
          </div>

          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Assign to
            </span>
            <select
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              className="w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none"
            >
              <option value="">Unassigned</option>
              {assignees.map((a) => (
                <option key={a.id} value={a.id}>
                  {(a.full_name ?? a.email ?? "").trim()}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Internal notes
            </span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="w-full px-2.5 py-2 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none resize-y"
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
            <button
              type="button"
              onClick={resetAndClose}
              className="px-3 py-1.5 rounded-md border border-border/60 text-[11px] font-semibold text-foreground hover:bg-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-[11px] font-semibold hover:opacity-90 disabled:opacity-50"
            >
              <Save size={11} />
              {isPending ? "Creating…" : "Create preorder"}
            </button>
          </div>
        </form>
      </div>
    </>
  )
}

function Input({
  label,
  value,
  onChange,
  type = "text",
  required,
  maxLength,
  className = "",
}: {
  label: string
  value: string
  onChange: (v: string) => void
  type?: string
  required?: boolean
  maxLength?: number
  className?: string
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        maxLength={maxLength}
        className={`w-full px-2 py-1.5 rounded-md border border-border/60 bg-background text-xs text-foreground focus:border-primary outline-none ${className}`}
      />
    </label>
  )
}
