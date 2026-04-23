"use client"

import { useCallback, useEffect, useState, useTransition } from "react"
import { useUserProfile } from "@/lib/user-profile-context"
import { isPaidTier } from "@/lib/tier-label"
import { cn, parseDate } from "@/lib/utils"
import { CheckCircle2, ChevronDown, Clock, Star, Loader2, CalendarX } from "lucide-react"
import { createAppointment, getAppointments } from "@/app/actions/scheduling"
import { DemoGateDialog, useDemoGate } from "@/components/demo-gate-dialog"
import { AppointmentDetailSheet } from "@/components/appointment-detail-sheet"

const serviceTypes = [
  "AC Tune-Up",
  "Heating Tune-Up",
  "Filter Replacement",
  "System Diagnostic",
  "Emergency Repair",
  "New Installation Consultation",
  "IAQ Assessment",
]

const timeSlots = [
  "8:00 AM", "9:00 AM", "10:00 AM", "11:00 AM",
  "1:00 PM", "2:00 PM", "3:00 PM", "4:00 PM",
]

interface DbAppointment {
  id: string
  service_type: string
  preferred_date: string // ISO date (YYYY-MM-DD)
  preferred_time: string // "HH:MM:SS"
  status: "pending" | "scheduled" | "confirmed" | "completed" | "cancelled"
  notes?: string | null
  created_at?: string
}

/**
 * Convert a DB time like "09:00:00" back to a human-readable 12h label.
 * Falls back to the raw string if it doesn't match the expected shape.
 */
function formatDbTime(raw: string): string {
  const match = /^(\d{2}):(\d{2})/.exec(raw)
  if (!match) return raw
  const hours24 = parseInt(match[1], 10)
  const minutes = match[2]
  const period = hours24 >= 12 ? "PM" : "AM"
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12
  return `${hours12}:${minutes} ${period}`
}

/** sessionStorage key used by cross-links (e.g. "Schedule a MeasureQuick
 *  Diagnostic" on My System) to preselect a service type. Read + cleared on
 *  mount so the prefill is a one-shot, not sticky state. */
const PREFILL_SERVICE_KEY = "elevate-prefill-service"
const PREFILL_NOTES_KEY = "elevate-prefill-notes"

// Demo-mode mock appointments so a visitor sees a populated schedule
// page instead of an empty one, without touching the database.
const DEMO_APPOINTMENTS: DbAppointment[] = [
  {
    id: "demo-apt-1",
    service_type: "AC Tune-Up",
    preferred_date: "2026-05-14",
    preferred_time: "10:00:00",
    status: "confirmed",
    notes: "Pre-summer inspection",
  },
  {
    id: "demo-apt-2",
    service_type: "Filter Replacement",
    preferred_date: "2026-06-28",
    preferred_time: "14:00:00",
    status: "scheduled",
  },
]

export function SchedulePage() {
  const { tier, isAuthenticated, isDemo } = useUserProfile()
  const gate = useDemoGate()
  const [selectedService, setSelectedService] = useState("")
  const [selectedDate, setSelectedDate] = useState("")
  const [selectedTime, setSelectedTime] = useState("")
  const [notes, setNotes] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [submitError, setSubmitError] = useState<string | null>(null)

  const [appointments, setAppointments] = useState<DbAppointment[]>([])
  const [appointmentsLoading, setAppointmentsLoading] = useState(true)
  const [appointmentsError, setAppointmentsError] = useState<string | null>(null)

  // Detail sheet state — which appointment card was tapped.
  const [selectedApptId, setSelectedApptId] = useState<string | null>(null)
  // Past visits collapsible
  const [pastExpanded, setPastExpanded] = useState(false)

  const isPriority = isPaidTier(tier)

  // Read one-shot prefill hints from session storage so cross-links from
  // other pages (e.g. the MeasureQuick diagnostic CTA on My System) can
  // land the user on this page with the right service pre-selected.
  useEffect(() => {
    try {
      const service = sessionStorage.getItem(PREFILL_SERVICE_KEY)
      if (service && serviceTypes.includes(service)) {
        setSelectedService(service)
        sessionStorage.removeItem(PREFILL_SERVICE_KEY)
      }
      const prefillNotes = sessionStorage.getItem(PREFILL_NOTES_KEY)
      if (prefillNotes) {
        setNotes(prefillNotes)
        sessionStorage.removeItem(PREFILL_NOTES_KEY)
      }
    } catch {
      // sessionStorage unavailable — no-op
    }
  }, [])

  const loadAppointments = useCallback(async () => {
    setAppointmentsLoading(true)
    setAppointmentsError(null)
    try {
      const result = await getAppointments()
      if (result.success) {
        setAppointments((result.appointments ?? []) as DbAppointment[])
      } else {
        setAppointmentsError(result.error ?? "Could not load appointments")
      }
    } catch (e) {
      setAppointmentsError(e instanceof Error ? e.message : "Could not load appointments")
    } finally {
      setAppointmentsLoading(false)
    }
  }, [])

  useEffect(() => {
    // Demo mode gets a populated schedule without talking to the DB.
    if (isDemo) {
      setAppointments(DEMO_APPOINTMENTS)
      setAppointmentsLoading(false)
      return
    }
    if (!isAuthenticated) {
      setAppointmentsLoading(false)
      return
    }
    loadAppointments()
  }, [isAuthenticated, isDemo, loadAppointments])

  function handleSubmit() {
    // Demo visitors: open the conversion dialog instead of silently
    // dropping their submit.
    if (gate.intercept()) return
    if (!isAuthenticated) return
    setSubmitError(null)

    startTransition(async () => {
      // Convert "8:00 AM" → "08:00:00" for the DB.
      const [time, period] = selectedTime.split(" ")
      const [hours, minutes] = time.split(":")
      const hour24 =
        period === "PM" && hours !== "12" ? parseInt(hours) + 12 :
        period === "AM" && hours === "12" ? 0 : parseInt(hours)
      const dbTime = `${String(hour24).padStart(2, "0")}:${minutes}:00`

      const result = await createAppointment({
        serviceType: selectedService,
        preferredDate: selectedDate,
        preferredTime: dbTime,
        notes,
      })

      if (result.success) {
        setSubmitted(true)
        // Refresh the list so the new row shows up immediately.
        loadAppointments()
        setTimeout(() => {
          setSubmitted(false)
          setSelectedService("")
          setSelectedDate("")
          setSelectedTime("")
          setNotes("")
        }, 3000)
      } else {
        setSubmitError(result.error ?? "Could not submit request")
      }
    })
  }

  /** Prefill the schedule form then close the sheet. */
  function handleReschedule(appt: DbAppointment) {
    try {
      sessionStorage.setItem(PREFILL_SERVICE_KEY, appt.service_type)
      if (appt.notes) sessionStorage.setItem(PREFILL_NOTES_KEY, appt.notes)
    } catch {
      // no-op if sessionStorage unavailable
    }
    // Re-trigger the sessionStorage read effect by remounting isn't
    // needed — the effect already ran. Manually set state instead.
    setSelectedService(appt.service_type)
    if (appt.notes) setNotes(appt.notes)
    // Scroll form into view on mobile
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  // Returns true when the appointment's scheduled wall-clock time in
  // America/Chicago is strictly before now. Using a full datetime comparison
  // fixes the previous bug where same-day appointments (date === today) would
  // never cross into Past Visits because "2026-04-21" < "2026-04-21" is false.
  function apptIsInPast(appt: DbAppointment): boolean {
    const [h = "00", m = "00"] = (appt.preferred_time ?? "00:00:00").split(":")
    // Build an ISO string treating the stored date+time as Chicago local,
    // then resolve it to a real UTC timestamp via the Intl offset trick.
    const naiveUtcStr = `${appt.preferred_date}T${h.padStart(2, "0")}:${m.padStart(2, "0")}:00Z`
    const naive = new Date(naiveUtcStr)
    // Ask Intl what Chicago's clock shows for this provisional UTC instant.
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false,
    })
    const parts = Object.fromEntries(fmt.formatToParts(naive).map((x) => [x.type, x.value]))
    const chicagoWall = new Date(
      `${parts.year}-${parts.month}-${parts.day}T${parts.hour === "24" ? "00" : parts.hour}:${parts.minute}:00Z`,
    )
    // The offset between what Chicago shows vs UTC tells us how far off our
    // naive stamp is. Apply the inverse to get the real UTC instant.
    const offsetMs = naive.getTime() - chicagoWall.getTime()
    const apptUtcMs = naive.getTime() + offsetMs
    return apptUtcMs < Date.now()
  }

  // Active = not cancelled AND scheduled datetime has not passed yet.
  const activeAppointments = [...appointments]
    .filter((a) => a.status !== "cancelled" && !apptIsInPast(a))
    .sort((a, b) => a.preferred_date.localeCompare(b.preferred_date))

  // Past = not cancelled AND scheduled datetime has already passed.
  // Status badge stays truthful — no forcing "completed" if HCP hasn't
  // fired a webhook yet.
  const pastAppointments = [...appointments]
    .filter((a) => a.status !== "cancelled" && apptIsInPast(a))
    .sort((a, b) => b.preferred_date.localeCompare(a.preferred_date))

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {isPriority && (
        <div className="flex items-center gap-3 p-4 rounded-2xl border border-elevate-green/20 bg-elevate-green/5">
          <Star size={18} className="text-elevate-green shrink-0" />
          <div>
            <p className="text-sm font-semibold text-elevate-green">VIP Priority Scheduling</p>
            <p className="text-xs text-muted-foreground">As a VIP subscriber, your service requests are prioritized.</p>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Schedule Form */}
        <div className="rounded-2xl border border-border bg-card p-6">
          <h2 className="text-lg font-semibold text-foreground mb-5">Schedule a Visit</h2>

          {submitted ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <div className="w-14 h-14 rounded-full bg-elevate-green/20 flex items-center justify-center">
                <CheckCircle2 size={28} className="text-elevate-green" />
              </div>
              <p className="text-sm font-medium text-foreground">Service Request Submitted</p>
              <p className="text-xs text-muted-foreground">We&apos;ll confirm your appointment via email shortly.</p>
            </div>
          ) : (
            <div className="space-y-5">
              {submitError && (
                <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  {submitError}
                </div>
              )}

              {/* Service Type */}
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block">
                  Service Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {serviceTypes.map((svc) => (
                    <button
                      key={svc}
                      onClick={() => setSelectedService(svc)}
                      className={cn(
                        "px-3 py-2.5 rounded-xl text-xs font-medium border transition-colors text-left",
                        selectedService === svc
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-secondary text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {svc}
                    </button>
                  ))}
                </div>
              </div>

              {/* Date */}
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block">
                  Preferred Date
                </label>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
                />
              </div>

              {/* Time */}
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block">
                  Preferred Time
                </label>
                <select
                  value={selectedTime}
                  onChange={(e) => setSelectedTime(e.target.value)}
                  className="w-full pl-3 pr-3 py-2.5 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
                >
                  <option value="">Select a time...</option>
                  {timeSlots.map((time) => (
                    <option key={time} value={time}>
                      {time}
                    </option>
                  ))}
                </select>
              </div>

              {/* Notes */}
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block">
                  Notes (Optional)
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Describe any issues or special requests..."
                  rows={3}
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none resize-none transition-colors"
                />
              </div>

              <button
                onClick={handleSubmit}
                disabled={!selectedService || !selectedDate || !selectedTime || isPending}
                className="w-full py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-30 transition-opacity hover:opacity-90 flex items-center justify-center gap-2"
              >
                {isPending && <Loader2 size={16} className="animate-spin" />}
                {isPending ? "Submitting..." : isPriority ? "Submit Priority Request" : "Request Appointment"}
              </button>
            </div>
          )}
        </div>

        {/* Appointments panel */}
        <div className="rounded-2xl border border-border bg-card p-6 space-y-5">
          {/* Active appointments */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-foreground">Your Appointments</h2>
              {!appointmentsLoading && activeAppointments.length > 0 && (
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  {activeAppointments.length} active
                </span>
              )}
            </div>

            {appointmentsError && (
              <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive mb-3">
                {appointmentsError}
              </div>
            )}

            {appointmentsLoading ? (
              <div className="flex items-center justify-center py-12 gap-2 text-muted-foreground">
                <Loader2 size={16} className="animate-spin" />
                <span className="text-xs">Loading appointments…</span>
              </div>
            ) : activeAppointments.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 gap-3 text-center">
                <div className="w-12 h-12 rounded-full bg-secondary/60 flex items-center justify-center">
                  <CalendarX size={20} className="text-muted-foreground" />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">No upcoming appointments</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Submit a service request on the left and it&apos;ll appear here.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {activeAppointments.map((appt) => {
                  const d = parseDate(appt.preferred_date)
                  return (
                    <button
                      key={appt.id}
                      onClick={() => setSelectedApptId(appt.id)}
                      className="w-full flex items-center gap-4 p-4 rounded-xl bg-secondary hover:bg-secondary/70 active:scale-[0.98] transition-all text-left"
                    >
                      <div className="flex flex-col items-center justify-center w-14 h-14 rounded-xl bg-primary/10 shrink-0">
                        <span className="text-lg font-bold text-primary leading-none">{d.day}</span>
                        <span className="text-[10px] text-primary uppercase">{d.monthShort}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground">{appt.service_type}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <Clock size={12} className="text-muted-foreground" />
                          <span className="text-xs text-muted-foreground">{formatDbTime(appt.preferred_time)}</span>
                        </div>
                      </div>
                      <span
                        className={cn(
                          "text-[10px] font-bold px-2 py-0.5 rounded-full uppercase shrink-0",
                          appt.status === "confirmed"
                            ? "bg-elevate-green/20 text-elevate-green"
                            : appt.status === "scheduled"
                            ? "bg-blue-500/20 text-blue-400"
                            : "bg-yellow-500/20 text-yellow-600"
                        )}
                      >
                        {appt.status}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Past visits — collapsible, only shown if there are completed appointments */}
          {!appointmentsLoading && pastAppointments.length > 0 && (
            <div className="border-t border-border pt-4">
              <button
                onClick={() => setPastExpanded((p) => !p)}
                className="w-full flex items-center justify-between text-sm font-semibold text-foreground mb-3 hover:text-primary transition-colors"
              >
                <span>Past Visits</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-medium text-muted-foreground">
                    {pastAppointments.length}
                  </span>
                  <ChevronDown
                    size={14}
                    className={cn(
                      "text-muted-foreground transition-transform",
                      pastExpanded && "rotate-180",
                    )}
                  />
                </div>
              </button>

              {pastExpanded && (
                <div className="space-y-3">
                  {pastAppointments.map((appt) => {
                    const d = parseDate(appt.preferred_date)
                    return (
                      <button
                        key={appt.id}
                        onClick={() => setSelectedApptId(appt.id)}
                        className="w-full flex items-center gap-4 p-4 rounded-xl bg-secondary/50 hover:bg-secondary/80 active:scale-[0.98] transition-all text-left"
                      >
                        <div className="flex flex-col items-center justify-center w-14 h-14 rounded-xl bg-muted shrink-0">
                          <span className="text-base font-bold text-muted-foreground leading-none">{d.day}</span>
                          <span className="text-[10px] text-muted-foreground uppercase">{d.monthShort}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground">{appt.service_type}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <Clock size={11} className="text-muted-foreground" />
                            <span className="text-xs text-muted-foreground">{formatDbTime(appt.preferred_time)}</span>
                          </div>
                        </div>
                        <span className={cn(
                          "text-[10px] font-bold px-2 py-0.5 rounded-full uppercase shrink-0",
                          appt.status === "completed"
                            ? "bg-elevate-green/20 text-elevate-green"
                            : "bg-muted text-muted-foreground"
                        )}>
                          {appt.status}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <DemoGateDialog
        open={gate.open}
        onOpenChange={gate.setOpen}
        title="Booking needs a real account"
        description="Scheduling a real service visit is reserved for Elevate customers. Sign up free to keep exploring, or preorder VIP now to unlock priority booking, live system insights, and Elevate Credits."
      />

      <AppointmentDetailSheet
        appointmentId={selectedApptId}
        onClose={() => setSelectedApptId(null)}
        onCancelled={() => {
          setSelectedApptId(null)
          loadAppointments()
        }}
        onReschedule={handleReschedule}
      />
    </div>
  )
}
