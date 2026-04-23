// lib/hcp/types.ts
//
// Hand-rolled types for the slice of the Housecall Pro REST API we
// actually consume. These deliberately do NOT try to describe every
// field HCP returns — anything unmodeled is preserved verbatim in
// the `raw` column on each mirror row, so adding a new field later
// is a type-only change, not a schema migration.
//
// Types are grouped by what they represent:
//   1. HCP wire shapes (HcpCustomer, HcpJob, HcpTag, HcpWebhookEvent)
//      — match what HCP's response body looks like.
//   2. EHA mirror row shapes (HcpCustomerMirror, HcpJobMirror)
//      — match our Supabase tables 028 and 029.
//   3. Writeback payload shapes (WritebackPayload, WritebackKind)
//      — match the `payload` JSONB column on table 032.
//
// Everything here is server-only. No client code ever imports this file.

// ---------------------------------------------------------------------
// 1. HCP wire shapes
// ---------------------------------------------------------------------

/**
 * A single address entry as HCP returns it. Type varies ("billing" vs
 * "service" vs free-form); we preserve whatever HCP sends.
 */
export type HcpAddress = {
  id?: string
  type?: string
  street?: string | null
  street_line_2?: string | null
  city?: string | null
  state?: string | null
  zip?: string | null
  country?: string | null
}

/**
 * HCP customer as returned by GET /customers/:id. Tags come in as an
 * array of strings; we keep the raw shape and only surface the subset
 * the admin drawer needs. Any field omitted here is still available
 * via `raw` on the mirror row.
 */
export type HcpCustomer = {
  id: string
  first_name?: string | null
  last_name?: string | null
  email?: string | null
  mobile_number?: string | null
  home_number?: string | null
  work_number?: string | null
  company?: string | null
  notes?: string | null
  tags?: string[]
  addresses?: HcpAddress[]
  created_at?: string
  updated_at?: string
  // Forward-compat: anything unmodeled lives here at the call site.
  [key: string]: unknown
}

/**
 * HCP job as returned by GET /jobs/:id or GET /customers/:id/jobs.
 * The set of `work_status` values follows HCP's documented status
 * machine; we store whatever string HCP sends without narrowing.
 */
export type HcpJob = {
  id: string
  customer_id: string
  work_status?: string | null
  job_type?: string | null
  description?: string | null
  schedule?: {
    scheduled_start?: string | null
    scheduled_end?: string | null
  } | null
  completed_at?: string | null
  assigned_employees?: Array<{ id: string; name?: string }> | null
  total_amount?: number | null
  invoice_amount?: number | null
  notes?: string | null
  line_items?: Array<{
    name?: string
    quantity?: number
    unit_price?: number
    total?: number
  }>
  created_at?: string
  updated_at?: string
  [key: string]: unknown
}

/**
 * HCP tag. Tag mutations arrive via webhook; the mirror just stores
 * the string list on the customer row.
 */
export type HcpTag = {
  id?: string
  name: string
}

/**
 * Webhook envelope. HCP delivers event_type + event_data where
 * event_data's shape varies by event_type. We narrow at the handler
 * level rather than at the type level.
 *
 * Subscribed events in Phase 6 (per approved recommendation 4):
 *   customer.updated, customer.deleted,
 *   job.created, job.updated, job.status_changed,
 *   tag.added, tag.removed
 */
export type HcpWebhookEventType =
  | "customer.updated"
  | "customer.deleted"
  | "job.created"
  | "job.updated"
  | "job.status_changed"
  | "tag.added"
  | "tag.removed"

export type HcpWebhookEvent = {
  event_id?: string
  event_type: HcpWebhookEventType | string
  event_time?: string
  // `event_data` varies per event_type. The handler narrows at the
  // point of use so we don't fight TypeScript for a unified shape.
  event_data: Record<string, unknown>
}

// ---------------------------------------------------------------------
// 2. EHA mirror row shapes (match scripts 028 / 029)
// ---------------------------------------------------------------------

export type HcpCustomerMirror = {
  hcp_id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  phone: string | null
  mobile_phone: string | null
  addresses: HcpAddress[]
  company: string | null
  notes: string | null
  tags: string[]
  hcp_created_at: string | null
  hcp_updated_at: string | null
  mirror_fetched_at: string
  mirror_stale: boolean
  raw: Record<string, unknown>
}

export type HcpJobMirror = {
  hcp_id: string
  hcp_customer_id: string
  work_status: string | null
  job_type: string | null
  description: string | null
  scheduled_start: string | null
  scheduled_end: string | null
  completed_at: string | null
  assigned_employees: Array<{ id: string; name?: string }>
  total_amount_cents: number | null
  notes: string | null
  line_items: Array<{
    name?: string
    quantity?: number
    unit_price?: number
    total?: number
  }>
  hcp_created_at: string | null
  hcp_updated_at: string | null
  mirror_fetched_at: string
  raw: Record<string, unknown>
}

// ---------------------------------------------------------------------
// 3. Writeback payloads (match script 032)
// ---------------------------------------------------------------------

export type WritebackKind =
  | "job.note"
  | "job.create"
  | "customer.note"
  | "customer.tag.add"
  | "customer.tag.remove"

/**
 * Kind-specific payload shapes. The DB column is plain JSONB; this
 * union is the contract enforced at the enqueue call site. Phase 6
 * producer is the admin "Push note" action (customer.note). Phase 7
 * adds tech-side producers for the other kinds.
 */
export type WritebackPayload =
  | {
      kind: "customer.note"
      hcp_customer_id: string
      note: string
      author_employee_id?: string | null
    }
  | {
      kind: "job.note"
      hcp_customer_id: string
      hcp_job_id: string
      note: string
      author_employee_id?: string | null
    }
  | {
      kind: "job.create"
      hcp_customer_id: string
      job_type?: string | null
      description?: string | null
      scheduled_start?: string | null
      scheduled_end?: string | null
      created_by_employee_id?: string | null
    }
  | {
      kind: "customer.tag.add"
      hcp_customer_id: string
      tag: string
    }
  | {
      kind: "customer.tag.remove"
      hcp_customer_id: string
      tag: string
    }

// ---------------------------------------------------------------------
// Health profile preset keys (match seed 030b, admin-pickable).
// ---------------------------------------------------------------------

export type HealthTemplateKey =
  | "asthmatic"
  | "allergies"
  | "chemical_sensitive"
  | "copd"
  | "infant"
  | "elderly"
  | "custom"
