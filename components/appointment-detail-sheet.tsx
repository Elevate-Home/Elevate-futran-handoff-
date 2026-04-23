"use client"

import { useEffect, useState, useTransition } from "react"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { cn } from "@/lib/utils"
import {
  CalendarDays,
  Clock,
  FileText,
  Loader2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  Ban,
} from "lucide-react"
import { getAppointmentDetail, cancelAppointment } from "@/app/actions/scheduling"

// -----------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------

interface DbAppointment {
  id: string
  service_type: string
  preferred_date: string
  preferred_time: string
  status: "pending" | "scheduled" | "confirmed" | "completed" | "cancelled"
  notes?: string | null
  hcp_push_status?: string | null
  created_at?: string
}

interface HcpJob {
  id: string
  work_status?: string | null
  job_type?: string | null
  description?: string | null
  schedule?: {
    scheduled_start?: string | null
    scheduled_end?: string | null
  } | null
  work_timestamps?: {
    completed_at?: string | null
    started_at?: string | null
    on_my_way_at?: string | null
  } | null
  total_amount?: number | null
  invoice_number?: string | null
  [key: string]: unknown
}

export interface AppointmentDetailSheetProps {
  /** Appointment id to load, or null/undefined when no sheet is open. */
  appointmentId: string | null
  onClose: () => void
  /** Called after a successful cancellation so the parent can refresh. */
  onCancelled?: (appointmentId: string) => void
  /** Called when the user hits Reschedule — parent should prefill form. */
  onReschedule?: (appointment: DbAppointment) => void
}

// -----------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------

/** Format an ISO timestamp in America/Chicago (Wichita local time). */
function formatChicago(iso: string | null | undefined): string {
  if (!iso) return "—"
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

/** Format a YYYY-MM-DD string as "Mon DD, YYYY". */
function formatDate(dateStr: string): string {
  try {
    // Append T12:00:00 to force local-noon parse and avoid day-off-by-one
    // from UTC midnight interpretation in some environments.
    const d = new Date(`${dateStr}T12:00:00`)
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })
  } catch {
    return dateStr
  }
}

/** "09:00:00" → "9:00 AM" */
function formatDbTime(raw: string): string {
  const match = /^(\d{2}):(\d{2})/.exec(raw)
  if (!match) return raw
  const h = parseInt(match[1], 10)
  const m = match[2]
  const period = h >= 12 ? "PM" : "AM"
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${m} ${period}`
}

/** "$49.00" style from a raw number. */
function formatCurrency(n: number | null | undefined): string {
  if (n == null) return "—"
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(n)
}

/** HCP work_status → human readable. */
function workStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case "needs scheduling": return "Scheduled"
    case "scheduled": return "Scheduled"
    case "in_progress": return "In Progress"
    case "complete": return "Completed"
    case "cancelled": return "Cancelled"
    default: return status ?? "Pending"
  }
}

function isCompleted(hcpJob: HcpJob | null, appt: DbAppointment): boolean {
  if (hcpJob) return hcpJob.work_status === "complete"
  return appt.status === "completed"
}

function isCancelled(hcpJob: HcpJob | null, appt: DbAppointment): boolean {
  if (hcpJob) return hcpJob.work_status === "cancelled"
  return appt.status === "cancelled"
}

// -----------------------------------------------------------------------
// Sub-components
// -----------------------------------------------------------------------

function DetailRow({
  label,
  value,
  className,
}: {
  label: string
  value: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex flex-col gap-0.5", className)}>
      <span className="text-[10px] uppercase tracking-wider font-medium text-muted-foreground">
        {label}
      </span>
      <span className="text-sm text-foreground font-medium">{value}</span>
    </div>
  )
}

function StatusBadge({ status }: { status: string | null | undefined }) {
  const label = workStatusLabel(status)
  const colorClass =
    status === "complete"
      ? "bg-elevate-green/20 text-elevate-green"
      : status === "cancelled"
      ? "bg-destructive/20 text-destructive"
      : status === "in_progress"
      ? "bg-primary/20 text-primary"
      : "bg-blue-500/20 text-blue-400"
  return (
    <span
      className={cn(
        "inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider",
        colorClass,
      )}
    >
      {label}
    </span>
  )
}

// -----------------------------------------------------------------------
// Main component
// -----------------------------------------------------------------------

export function AppointmentDetailSheet({
  appointmentId,
  onClose,
  onCancelled,
  onReschedule,
}: AppointmentDetailSheetProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [appointment, setAppointment] = useState<DbAppointment | null>(null)
  const [hcpJob, setHcpJob] = useState<HcpJob | null>(null)
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)
  const [isCancelPending, startCancelTransition] = useTransition()

  // Fetch when a new appointmentId is provided.
  useEffect(() => {
    if (!appointmentId) {
      setAppointment(null)
      setHcpJob(null)
      setError(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    setAppointment(null)
    setHcpJob(null)

    console.log("[sheet open] appointmentId=", appointmentId)

    console.log("[before getAppointmentDetail] appointmentId=", appointmentId)
    getAppointmentDetail(appointmentId).then((result) => {
      if (cancelled) return
      setLoading(false)
      if (!result.success) {
        setError(result.error ?? "Could not load appointment details")
        return
      }
      setAppointment(result.appointment as DbAppointment)
      setHcpJob((result.hcpJob as HcpJob) ?? null)
    })

    return () => {
      cancelled = true
    }
  }, [appointmentId])

  function handleCancel() {
    if (!appointment) return
    startCancelTransition(async () => {
      const result = await cancelAppointment(appointment.id)
      if (result.success) {
        setShowCancelConfirm(false)
        onCancelled?.(appointment.id)
        onClose()
      } else {
        setError(result.error ?? "Could not cancel appointment")
        setShowCancelConfirm(false)
      }
    })
  }

  function handleReschedule() {
    if (!appointment) return
    onReschedule?.(appointment)
    onClose()
  }

  const open = !!appointmentId
  const completed = appointment ? isCompleted(hcpJob, appointment) : false
  const cancelled = appointment ? isCancelled(hcpJob, appointment) : false
  const actionable = !completed && !cancelled

  // Resolve the schedule window to display:
  // prefer HCP's confirmed window; fall back to requested slot.
  const displayDate =
    hcpJob?.schedule?.scheduled_start
      ? formatChicago(hcpJob.schedule.scheduled_start)
      : appointment
      ? `${formatDate(appointment.preferred_date)}, ${formatDbTime(appointment.preferred_time)}`
      : "—"

  const displayEnd =
    hcpJob?.schedule?.scheduled_end
      ? formatChicago(hcpJob.schedule.scheduled_end)
      : null

  return (
    <>
      <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
        <SheetContent
          side="bottom"
          className="rounded-t-2xl max-h-[92dvh] overflow-y-auto px-0"
        >
          {/* Drag handle */}
          <div className="flex justify-center pt-3 pb-1">
            <div className="w-10 h-1 rounded-full bg-muted-foreground/30" />
          </div>

          <SheetHeader className="px-6 pt-2 pb-4 border-b border-border">
            <SheetTitle className="text-base">
              {loading
                ? "Loading…"
                : appointment?.service_type ?? "Appointment Details"}
            </SheetTitle>
            {appointment && (
              <StatusBadge
                status={hcpJob?.work_status ?? appointment.status}
              />
            )}
          </SheetHeader>

          <div className="px-6 py-5 space-y-5">
            {/* Loading state */}
            {loading && (
              <div className="flex items-center justify-center py-10 gap-2 text-muted-foreground">
                <Loader2 size={16} className="animate-spin" />
                <span className="text-sm">Fetching details…</span>
              </div>
            )}

            {/* Error state */}
            {error && !loading && (
              <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4">
                <AlertCircle size={16} className="text-destructive mt-0.5 shrink-0" />
                <p className="text-sm text-destructive">{error}</p>
              </div>
            )}

            {/* Content */}
            {!loading && appointment && (
              <>
                {/* ---- Mode A / B: Date / window ---- */}
                <div className="rounded-xl bg-secondary p-4 flex items-start gap-3">
                  <CalendarDays size={16} className="text-primary mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground mb-0.5">
                      {completed ? "Completed" : "Scheduled"}
                    </p>
                    <p className="text-sm font-medium text-foreground">
                      {displayDate}
                    </p>
                    {displayEnd && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        until {displayEnd}
                      </p>
                    )}
                  </div>
                </div>

                {/* ---- Mode B only: Completed visit details ---- */}
                {completed && (
                  <div className="space-y-4">
                    {/* Completion timestamp */}
                    <div className="rounded-xl bg-secondary p-4 flex items-start gap-3">
                      <CheckCircle2 size={16} className="text-elevate-green mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs text-muted-foreground mb-0.5">Completion date</p>
                        <p className="text-sm font-medium text-foreground">
                          {formatChicago(
                            hcpJob?.work_timestamps?.completed_at ??
                            (hcpJob as Record<string, unknown>)?.completed_at as string | null,
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Summary of work */}
                    {hcpJob?.description && (
                      <div className="rounded-xl bg-secondary p-4 flex items-start gap-3">
                        <FileText size={16} className="text-primary mt-0.5 shrink-0" />
                        <div>
                          <p className="text-xs text-muted-foreground mb-1">Summary of work</p>
                          <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">
                            {hcpJob.description}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Invoice info */}
                    <div className="rounded-xl border border-border p-4 space-y-3">
                      <DetailRow
                        label="Invoice amount"
                        value={
                          <span className="text-lg font-bold text-primary">
                            {formatCurrency(hcpJob?.total_amount)}
                          </span>
                        }
                      />
                      {hcpJob?.invoice_number && (
                        <DetailRow
                          label="Invoice number"
                          value={`#${hcpJob.invoice_number}`}
                        />
                      )}
                    </div>
                  </div>
                )}

                {/* ---- Mode A only: Customer notes + actions ---- */}
                {actionable && (
                  <>
                    {appointment.notes && (
                      <div className="rounded-xl bg-secondary p-4 flex items-start gap-3">
                        <Clock size={16} className="text-muted-foreground mt-0.5 shrink-0" />
                        <div>
                          <p className="text-xs text-muted-foreground mb-0.5">Your notes</p>
                          <p className="text-sm text-foreground leading-relaxed">
                            {appointment.notes}
                          </p>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* ---- Mode C: Cancelled ---- */}
                {cancelled && (
                  <div className="rounded-xl bg-secondary p-4 flex items-center gap-3">
                    <Ban size={16} className="text-muted-foreground shrink-0" />
                    <p className="text-sm text-muted-foreground">
                      This appointment was cancelled.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Action footer — only for upcoming/active appointments.
              pb-20 ensures Cancel clears the sticky Ask ElevateAI bar
              (~56px) that sits above the browser chrome on mobile. */}
          {!loading && appointment && actionable && (
            <div className="px-6 pb-20 pt-2 flex flex-col gap-3 border-t border-border">
              <a
                href="tel:316-747-5536"
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-border bg-secondary text-sm font-semibold text-foreground hover:bg-secondary/80 transition-colors"
              >
                <RefreshCw size={15} />
                Reschedule
              </a>
              <button
                onClick={() => setShowCancelConfirm(true)}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-destructive/40 bg-destructive/10 text-sm font-semibold text-destructive hover:bg-destructive/20 transition-colors"
              >
                <XCircle size={15} />
                Cancel appointment
              </button>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Cancel confirmation dialog */}
      <AlertDialog open={showCancelConfirm} onOpenChange={setShowCancelConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this appointment?</AlertDialogTitle>
            <AlertDialogDescription>
              Your{" "}
              <span className="font-medium text-foreground">
                {appointment?.service_type}
              </span>{" "}
              on{" "}
              {appointment
                ? formatDate(appointment.preferred_date)
                : "selected date"}{" "}
              will be removed. You can always schedule a new visit.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isCancelPending}>
              Keep appointment
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleCancel}
              disabled={isCancelPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isCancelPending ? (
                <Loader2 size={14} className="animate-spin mr-1" />
              ) : null}
              Yes, cancel
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
