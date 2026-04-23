'use server'

import { createClient as createSupabaseAdmin } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { enqueueHcpWriteback } from '@/lib/hcp/writeback'

/**
 * Service-role Supabase client used ONLY for internal reads from
 * hardened tables (e.g. public.preorders) that carry a
 * `USING (false)` RLS lock. Mirrors app/actions/preorders.ts's
 * getAdminClient() — this is the canonical pattern in this codebase
 * for "trusted server action needs to peek at a locked-down table
 * on behalf of the already-authenticated user."
 *
 * Every call site below is responsible for scoping the query to
 * `session.user.id` (which was verified at the top of the action)
 * so this client is never used to return other users' data to the
 * client.
 */
function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    throw new Error('Missing Supabase admin env vars')
  }
  return createSupabaseAdmin(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

/**
 * Elevate Home operates in Wichita, KS (America/Chicago). The
 * consumer's "preferredDate" comes in as YYYY-MM-DD and their
 * "preferredTime" as HH:MM:SS, both interpreted as local Wichita
 * wall-clock time. HCP's job schedule endpoint takes ISO 8601, so
 * we have to translate that wall-clock reading into a UTC instant.
 *
 * We can't just append a fixed "-05:00" or "-06:00" offset because
 * CST/CDT flips twice a year. The trick used here: interpret the
 * wall-clock string as UTC (fauxUtc), then ask Intl what Chicago
 * reads at that instant — the delta between those two readings is
 * the UTC offset in effect for Chicago at that wall-clock moment
 * (DST-aware without any library).
 *
 * Example:
 *   chicagoWallClockToUtcIso('2026-04-24', '08:00:00')
 *     → '2026-04-24T13:00:00.000Z'
 *   (8am CDT = 13:00 UTC)
 */
function chicagoWallClockToUtcIso(
  dateStr: string,
  timeStr: string,
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null
  // Accept "HH:MM" or "HH:MM:SS" just in case a future form submits shorter.
  const timeNormalized = /^\d{2}:\d{2}$/.test(timeStr)
    ? `${timeStr}:00`
    : timeStr
  if (!/^\d{2}:\d{2}:\d{2}$/.test(timeNormalized)) return null

  const fauxUtc = new Date(`${dateStr}T${timeNormalized}Z`)
  if (Number.isNaN(fauxUtc.getTime())) return null

  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const parts = Object.fromEntries(
    fmt
      .formatToParts(fauxUtc)
      .filter((p) => p.type !== 'literal')
      .map((p) => [p.type, p.value] as const),
  )
  const chicagoAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  )
  const offsetMs = fauxUtc.getTime() - chicagoAsUtc
  return new Date(fauxUtc.getTime() + offsetMs).toISOString()
}

/**
 * Default HCP job duration. Flat 2 hours for every service type —
 * keeps the consumer-facing "expect a tech between A and A+2h"
 * arrival-window copy consistent with what HCP actually blocks on
 * dispatch's calendar. Techs can trim the end time in HCP after
 * the fact if they finish early.
 */
const SCHEDULED_DURATION_HOURS = 2

/**
 * Create a service appointment and push it into HCP.
 *
 * Two-step write so the consumer never sees a failure when the HCP
 * push is transiently broken:
 *
 *   1. Insert the row into public.service_appointments. This is the
 *      user's source-of-truth record — they get a confirmation, it
 *      shows up in "My Visits" immediately, and they can cancel it.
 *
 *   2. Resolve the user's HCP customer id (via the paid-preorder link)
 *      and enqueue an hcp_writeback_queue row with kind='job.create'.
 *      Whether that succeeds or is deferred, we update hcp_push_status
 *      on the appointment so ops can see the state at a glance.
 *
 * Failure modes, all kept soft (the appointment row still persists):
 *
 *   - No HCP customer link yet → hcp_push_status='skipped'. Happens
 *     for free-tier users who haven't preordered, and for paid
 *     preorders that haven't hit matchPreorderToHcp yet (Stripe
 *     webhook delay). A future retry cron flips these when the link
 *     lands.
 *
 *   - enqueueHcpWriteback returns ok:false → hcp_push_status='failed',
 *     hcp_push_error=<reason>. Admin can retry manually from the
 *     /admin/controls/hcp-sync "Run now" button.
 *
 *   - Any unexpected exception → we swallow it, log [v0], and leave
 *     the row at status='pending' so the cron re-sweeps later.
 *
 * The consumer-facing return shape is unchanged — { success, appointmentId }
 * — so the form component doesn't need to know about any of this.
 */
export async function createAppointment(data: {
  serviceType: string
  preferredDate: string
  preferredTime: string
  notes?: string
}) {
  const supabase = await createClient()
  const {
    data: { session },
  } = await supabase.auth.getSession()

  if (!session) {
    redirect('/login')
  }

  // ---- 1. Persist the appointment ---------------------------------------
  // Kept at status='pending' for hcp_push_status (the column default) so
  // every insert shows the "not yet sent" state until we either enqueue
  // or skip below.
  const { data: appointment, error } = await supabase
    .from('service_appointments')
    .insert({
      user_id: session.user.id,
      service_type: data.serviceType,
      preferred_date: data.preferredDate,
      preferred_time: data.preferredTime,
      notes: data.notes,
      status: 'scheduled',
    })
    .select('id')
    .single()

  if (error || !appointment) {
    return {
      success: false,
      error: error?.message ?? 'Failed to save appointment',
    }
  }
  const appointmentId = (appointment as { id: string }).id

  // ---- 2. Push to HCP ---------------------------------------------------
  // Everything below runs best-effort. A failure here NEVER fails the
  // appointment — the user already has a confirmed row, and ops/the
  // retry cron can recover. We always update hcp_push_status so the
  // admin viewer can triage.
  try {
    // Resolve user -> hcp_customer_id via their most recent paid preorder.
    //
    // IMPORTANT: public.preorders is RLS-locked with
    //   preorders_no_public_access USING (false)
    // — i.e., NO authenticated role can SELECT from it. That's an
    // intentional hardening choice (the table carries PII + Stripe
    // customer/session data), so the right pattern here is to use
    // the service-role client for this one internal lookup. The
    // query is still scoped to session.user.id (verified above) so
    // we never leak another user's row.
    //
    // Without this, every Schedule → HCP push silently hits the
    // "skipped (no link)" branch even for fully-matched paid users,
    // because the authenticated-client read returns zero rows under
    // the deny-all policy. See ENDPHASE.md Task 1 debug thread for
    // the full trace.
    const admin = getAdminClient()
    const { data: link } = await admin
      .from('preorders')
      .select('hcp_customer_id')
      .eq('user_id', session.user.id)
      .not('hcp_customer_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    const hcpCustomerId =
      (link as { hcp_customer_id: string | null } | null)?.hcp_customer_id ??
      null

    if (!hcpCustomerId) {
      // User has no paid-preorder link (free tier, or paid-not-yet-matched).
      // Mark skipped — retry cron will pick it up when the link lands.
      await supabase
        .from('service_appointments')
        .update({
          hcp_push_status: 'skipped',
          hcp_push_error:
            'No HCP customer link on user yet (no paid preorder, or webhook pending).',
        })
        .eq('id', appointmentId)

      return { success: true, appointmentId }
    }

    // Translate the consumer-picked wall-clock slot (Wichita local
    // time) into a UTC ISO instant for HCP. `scheduled_end` is a
    // flat 2-hour window so the job lands on HCP's calendar as a
    // real arrival window; dispatch can always trim the end time on
    // HCP's side after the fact.
    const scheduledStartIso = chicagoWallClockToUtcIso(
      data.preferredDate,
      data.preferredTime,
    )
    let scheduledEndIso: string | null = null
    if (scheduledStartIso) {
      const startMs = new Date(scheduledStartIso).getTime()
      const durationMs = SCHEDULED_DURATION_HOURS * 60 * 60 * 1000
      scheduledEndIso = new Date(startMs + durationMs).toISOString()
    }

    // Build the description HCP ops sees in the job body. Includes
    // the consumer's own notes if they left any, plus the internal
    // appointment id so support can cross-reference if a customer
    // calls in about the visit.
    const descriptionLines: string[] = [
      `Service Type: ${data.serviceType}`,
      `Customer Notes: ${data.notes && data.notes.trim() ? data.notes.trim() : 'None'}`,
      `Internal appt id: ${appointmentId}`,
    ]

    // Enqueue a kind='job.create' writeback. The worker
    // (lib/hcp/writeback.ts → processWritebackBatch) picks it up on
    // the next tick (cron or admin "Run now") and calls HCP. On
    // success, the worker stores HCP's returned job id on the queue
    // row; a future completion hook will mirror that id back onto
    // service_appointments.hcp_job_id (the column already exists
    // from migration 033).
    //
    // We now send a real scheduled_start / scheduled_end so the job
    // actually lands on HCP's calendar at the slot the consumer
    // picked — previously we sent nulls on the theory that dispatch
    // would fill the time in, which left every job in HCP's
    // Unscheduled bucket indefinitely.
    const enqueueResult = await enqueueHcpWriteback({
      kind: 'job.create',
      hcp_customer_id: hcpCustomerId,
      job_type: data.serviceType,
      description: descriptionLines.join('\n'),
      scheduled_start: scheduledStartIso,
      scheduled_end: scheduledEndIso,
      enqueuedByUserId: session.user.id,
    })

    if (!enqueueResult.ok) {
      await supabase
        .from('service_appointments')
        .update({
          hcp_push_status: 'failed',
          hcp_push_error: enqueueResult.error,
        })
        .eq('id', appointmentId)
      console.log(
        `[v0] createAppointment: enqueue refused for appt ${appointmentId}: ${enqueueResult.error}`,
      )
      return { success: true, appointmentId }
    }

    await supabase
      .from('service_appointments')
      .update({
        hcp_writeback_id: enqueueResult.id,
        hcp_push_status: 'enqueued',
        hcp_pushed_at: new Date().toISOString(),
      })
      .eq('id', appointmentId)
  } catch (err) {
    // Swallow + log. Appointment row stays at hcp_push_status='pending'
    // so the retry cron re-sweeps it.
    const msg = err instanceof Error ? err.message : String(err)
    console.log(
      `[v0] createAppointment: HCP push exception for appt ${appointmentId}: ${msg}`,
    )
  }

  return { success: true, appointmentId }
}

export async function getAppointments() {
  const supabase = await createClient()
  const {
    data: { session },
  } = await supabase.auth.getSession()

  if (!session) {
    redirect('/login')
  }

  const { data: appointments, error } = await supabase
    .from('service_appointments')
    .select('*')
    .eq('user_id', session.user.id)
    .order('preferred_date', { ascending: true })

  if (error) {
    return { success: false, error: error.message }
  }

  return { success: true, appointments }
}

/**
 * Fetch a single appointment and its live HCP job state for the
 * customer-facing detail sheet.
 *
 * Auth: scopes the DB read to session.user.id so no user can fetch
 * another user's appointment. The HCP getJob() call uses the
 * server-side API token (never exposed to the client).
 *
 * hcpJobId resolution order:
 *   1. service_appointments.hcp_job_id (backfilled by worker on completion)
 *   2. hcp_writeback_queue.hcp_response->>'id' (job id from creation response,
 *      available even if hcp_job_id column hasn't been backfilled yet)
 *
 * Returns { appointment, hcpJob } where hcpJob may be null if the
 * writeback hasn't completed or if the HCP fetch fails.
 */
export async function getAppointmentDetail(appointmentId: string) {
  console.error("[inside getAppointmentDetail] appointmentId=", appointmentId)
  const supabase = await createClient()
  const {
    data: { session },
  } = await supabase.auth.getSession()

  if (!session) {
    redirect('/login')
  }

  // Fetch appointment row, scoped to this user.
  const { data: appt, error: apptError } = await supabase
    .from('service_appointments')
    .select('*, hcp_writeback_queue:hcp_writeback_id(hcp_response)')
    .eq('id', appointmentId)
    .eq('user_id', session.user.id)
    .maybeSingle()

  if (apptError || !appt) {
    return {
      success: false as const,
      error: apptError?.message ?? 'Appointment not found',
    }
  }

  // Resolve the HCP job id. Three-step priority chain:
  //
  // 1. service_appointments.hcp_job_id — backfilled by worker on completion.
  // 2. hcp_writeback_queue.hcp_response->>'id' — available via FK join when
  //    hcp_writeback_id is set on the appointment row (all new bookings).
  // 3. Strict fallback query for historical rows that predate the
  //    hcp_writeback_id column being wired up. Matches on the deterministic
  //    "Internal appt id: {appointmentId}" string that createAppointment()
  //    has always embedded in the queue payload.description — not heuristic.
  const directJobId = (appt as Record<string, unknown>).hcp_job_id as string | null
  const queueRow = (appt as Record<string, unknown>).hcp_writeback_queue as
    | { hcp_response?: Record<string, unknown> | null }
    | null
  const queueJobId = (queueRow?.hcp_response?.id as string | undefined) ?? null

  let hcpJobId: string | null = directJobId ?? queueJobId ?? null

  if (!hcpJobId) {
    // Fallback: find the completed job.create queue row whose payload
    // contains the exact internal appointment id. This is deterministic —
    // one appointment id maps to exactly one queue row.
    const { data: fallbackRow } = await supabase
      .from('hcp_writeback_queue')
      .select('hcp_response')
      .eq('kind', 'job.create')
      .eq('status', 'completed')
      .eq('enqueued_by', session.user.id)
      .like('payload->>description', `%Internal appt id: ${appointmentId}%`)
      .maybeSingle()

    const fallbackId = (fallbackRow?.hcp_response as Record<string, unknown> | null)?.id as
      | string
      | undefined
    hcpJobId = fallbackId ?? null
  }

  // Attempt a live HCP fetch — best-effort, failures leave hcpJob null.
  let hcpJob = null
  if (hcpJobId) {
    try {
      const { getJob } = await import('@/lib/hcp/client')
      hcpJob = await getJob(hcpJobId)
      console.error("[getJob result]", JSON.stringify({ id: hcpJob?.id, work_status: hcpJob?.work_status, work_timestamps: hcpJob?.work_timestamps, invoice_number: hcpJob?.invoice_number, total_amount: hcpJob?.total_amount, description: hcpJob?.description }))
    } catch (e) {
      console.error("[getJob failed]", e)
    }
  }

  // Strip the join-only queue row from the appointment data before
  // returning so the client gets a clean object.
  const { hcp_writeback_queue: _q, ...appointmentData } = appt as Record<string, unknown>
  void _q

  return {
    success: true as const,
    appointment: appointmentData,
    hcpJob,
  }
}

export async function cancelAppointment(appointmentId: string) {
  const supabase = await createClient()
  const {
    data: { session },
  } = await supabase.auth.getSession()

  if (!session) {
    redirect('/login')
  }

  const { error } = await supabase
    .from('service_appointments')
    .update({ status: 'cancelled' })
    .eq('id', appointmentId)
    .eq('user_id', session.user.id)

  if (error) {
    return { success: false, error: error.message }
  }

  return { success: true }
}
