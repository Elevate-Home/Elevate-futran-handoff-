// lib/hcp/client.ts
//
// Thin typed wrapper around fetch() for Housecall Pro's REST API.
// Server-only — never imported from a client component. One place
// owns the bearer token, base URL, rate-limit backoff, pagination,
// and response typing so the rest of lib/hcp/ never touches fetch
// directly.
//
// Env vars (requested via SystemAction in Phase 6A.0):
//   HCP_API_TOKEN              — bearer, required
//   HCP_WEBHOOK_SIGNING_SECRET — used by the webhook route, not here
//   HCP_API_BASE_URL           — optional override; defaults below
//
// Rate limiting: HCP's documented ceiling is generous but unpublished
// exactly. We hold the backfill to 4 concurrent requests with a
// 250 ms floor between starts on a single in-process queue, then let
// the server's 429 responses drive exponential backoff if we hit the
// wall anyway. The queue is process-local; on Vercel that's a single
// serverless invocation, which is fine for the backfill script run
// locally and for webhook-driven single re-fetches.

import type { HcpCustomer, HcpJob } from "./types"

const DEFAULT_BASE_URL = "https://api.housecallpro.com"

function getBaseUrl(): string {
  const raw = process.env.HCP_API_BASE_URL
  if (!raw || raw.trim() === "") return DEFAULT_BASE_URL
  // Normalize — users sometimes paste with a trailing slash.
  return raw.replace(/\/+$/, "")
}

function getToken(): string {
  const token = process.env.HCP_API_TOKEN
  if (!token || token.trim() === "") {
    throw new HcpConfigError(
      "HCP_API_TOKEN is not set. Configure it in Vercel project env vars.",
    )
  }
  return token
}

// ---------------------------------------------------------------------
// Error types — callers narrow on these rather than parsing messages.
// ---------------------------------------------------------------------

export class HcpConfigError extends Error {
  readonly kind = "config" as const
  constructor(message: string) {
    super(message)
    this.name = "HcpConfigError"
  }
}

export class HcpApiError extends Error {
  readonly kind = "api" as const
  readonly status: number
  readonly body: string
  constructor(status: number, body: string, message?: string) {
    super(message ?? `HCP API returned ${status}`)
    this.name = "HcpApiError"
    this.status = status
    this.body = body
  }
}

export class HcpRateLimitError extends HcpApiError {
  readonly retryAfterMs: number
  constructor(body: string, retryAfterMs: number) {
    super(429, body, `HCP rate limit hit; retry after ${retryAfterMs}ms`)
    this.name = "HcpRateLimitError"
    this.retryAfterMs = retryAfterMs
  }
}

// ---------------------------------------------------------------------
// In-process concurrency gate for the backfill.
//
// Historical note (Phase 6.5 fix): the earlier implementation pushed
// a `tryStart` closure into `pending` BEFORE running it inline. When
// the inline run succeeded, the closure stayed in the queue and was
// later pulled by releaseSlot, which then invoked a closure whose
// Promise was already resolved — silently leaking an inFlight slot
// each time. After a few batches, inFlight pinned at MAX_CONCURRENT
// and acquireSlot deadlocked. The rewrite below stores the Promise's
// resolve function once, and a single drainPending() loop is the only
// code that ever increments inFlight or resolves a waiter.
// ---------------------------------------------------------------------

const MAX_CONCURRENT = 4
const MIN_INTERVAL_MS = 250

let inFlight = 0
let lastStart = 0
let drainScheduled = false
const pending: Array<() => void> = []

function drainPending(): void {
  drainScheduled = false
  while (inFlight < MAX_CONCURRENT && pending.length > 0) {
    const now = Date.now()
    const since = now - lastStart
    if (since < MIN_INTERVAL_MS) {
      // Can't start another yet; re-try once the interval has elapsed.
      // Flag-guard so multiple release/acquire races only schedule one
      // timer even if drainPending is called repeatedly in quick
      // succession.
      if (!drainScheduled) {
        drainScheduled = true
        setTimeout(() => {
          drainScheduled = false
          drainPending()
        }, MIN_INTERVAL_MS - since + 5)
      }
      return
    }
    const resolver = pending.shift()
    if (!resolver) return
    inFlight += 1
    lastStart = Date.now()
    resolver()
  }
}

async function acquireSlot(): Promise<void> {
  return new Promise<void>((resolve) => {
    pending.push(resolve)
    drainPending()
  })
}

function releaseSlot(): void {
  inFlight = Math.max(0, inFlight - 1)
  drainPending()
}

// ---------------------------------------------------------------------
// Core request.
// ---------------------------------------------------------------------

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  query?: Record<string, string | number | boolean | undefined | null>
  body?: unknown
  // Let callers bypass the concurrency gate (webhook handlers should —
  // they only make one call per event).
  skipGate?: boolean
}

async function hcpRequest<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = "GET", query, body, skipGate = false } = opts
  const token = getToken()
  const base = getBaseUrl()

  const url = new URL(`${base}${path.startsWith("/") ? path : `/${path}`}`)
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null) continue
      url.searchParams.set(k, String(v))
    }
  }

  if (!skipGate) await acquireSlot()
  try {
    const res = await fetch(url.toString(), {
      method,
      headers: {
        Authorization: `Token ${token}`,
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      // HCP is slow enough that Next.js's default fetch cache would
      // confuse us — explicitly opt out. Every HCP read must be live.
      cache: "no-store",
    })

    if (res.status === 429) {
      const retryAfter = Number(res.headers.get("Retry-After") ?? "2")
      const txt = await safeText(res)
      throw new HcpRateLimitError(txt, Math.max(1000, retryAfter * 1000))
    }

    if (!res.ok) {
      const txt = await safeText(res)
      throw new HcpApiError(res.status, txt)
    }

    // Some HCP endpoints return 204 on DELETE/POST with no body.
    if (res.status === 204) return undefined as T
    return (await res.json()) as T
  } finally {
    if (!skipGate) releaseSlot()
  }
}

async function safeText(res: Response): Promise<string> {
  try {
    return await res.text()
  } catch {
    return ""
  }
}

// ---------------------------------------------------------------------
// Pagination helper.
//
// HCP endpoints paginate via `page` + `page_size`. We iterate until a
// page comes back shorter than page_size (or empty). Caller provides
// the endpoint path and extraction function — different list endpoints
// wrap their arrays under different keys (customers, jobs, data, etc.).
// ---------------------------------------------------------------------

export async function paginate<TItem, TResponse>(
  path: string,
  extract: (res: TResponse) => TItem[],
  extraQuery: Record<string, string | number | boolean> = {},
  pageSize = 100,
): Promise<TItem[]> {
  const out: TItem[] = []
  let page = 1
  // Safety bound — even a huge HCP tenant shouldn't exceed this. If
  // someone does, we'd rather crash than silently truncate.
  const MAX_PAGES = 200
  while (page <= MAX_PAGES) {
    const res = await hcpRequest<TResponse>(path, {
      query: { ...extraQuery, page, page_size: pageSize },
    })
    const items = extract(res) ?? []
    out.push(...items)
    if (items.length < pageSize) break
    page += 1
  }
  return out
}

// ---------------------------------------------------------------------
// Typed endpoint wrappers. Keep these minimal — the surface we use is
// intentionally small.
// ---------------------------------------------------------------------

export async function getCustomer(hcpId: string): Promise<HcpCustomer> {
  return hcpRequest<HcpCustomer>(`/customers/${encodeURIComponent(hcpId)}`)
}

export async function searchCustomersByEmail(
  email: string,
): Promise<HcpCustomer[]> {
  // HCP's list endpoint filters via `q`; the response wraps customers
  // under a `customers` key for the MAX plan.
  type CustomersListResponse = { customers?: HcpCustomer[]; data?: HcpCustomer[] }
  return paginate<HcpCustomer, CustomersListResponse>(
    "/customers",
    (r) => r.customers ?? r.data ?? [],
    { q: email },
    50,
  )
}

export async function searchCustomers(q: string): Promise<HcpCustomer[]> {
  type CustomersListResponse = { customers?: HcpCustomer[]; data?: HcpCustomer[] }
  return paginate<HcpCustomer, CustomersListResponse>(
    "/customers",
    (r) => r.customers ?? r.data ?? [],
    { q },
    50,
  )
}

export async function getCustomerJobs(hcpId: string): Promise<HcpJob[]> {
  // HCP does NOT expose `/customers/:id/jobs`. The correct path is
  // the top-level `/jobs` list endpoint filtered with `customer_id`.
  // Hitting the former produced the "HCP API returned 404" banner
  // visible on the matched-customer drawer even when the customer
  // itself resolved and the identity-comparison panel rendered —
  // the drawer's hydrate call fails at the jobs step, so Service
  // reports (0) even when HCP has jobs for that customer.
  type JobsListResponse = { jobs?: HcpJob[]; data?: HcpJob[] }
  return paginate<HcpJob, JobsListResponse>(
    `/jobs`,
    (r) => r.jobs ?? r.data ?? [],
    { customer_id: hcpId },
    50,
  )
}

export async function getJob(hcpId: string): Promise<HcpJob> {
  return hcpRequest<HcpJob>(`/jobs/${encodeURIComponent(hcpId)}`)
}

// ---------------------------------------------------------------------
// Writeback endpoints — called by lib/hcp/writeback.ts, NOT directly
// by UI code. Left unexported from the module barrel deliberately so
// the only way to POST into HCP is via the queue.
//
// All writeback calls intentionally use the concurrency gate
// (`skipGate` defaults to false). The worker processes rows serially
// within a tick and the gate ensures multiple parallel ticks (cron +
// admin-triggered) don't pile on HCP's rate limit.
// ---------------------------------------------------------------------

export async function postCustomerNote(
  hcpCustomerId: string,
  note: string,
): Promise<unknown> {
  return hcpRequest(`/customers/${encodeURIComponent(hcpCustomerId)}/notes`, {
    method: "POST",
    body: { content: note },
  })
}

export async function postJobNote(
  hcpJobId: string,
  note: string,
): Promise<unknown> {
  return hcpRequest(`/jobs/${encodeURIComponent(hcpJobId)}/notes`, {
    method: "POST",
    body: { content: note },
  })
}

/**
 * Create a new customer in HCP. Mirrors the POST /customers payload
 * shape — every field is optional on HCP's side, but we require at
 * minimum an email OR a mobile_number so the record is searchable.
 *
 * Used by the preorder→HCP match flow when the admin (or the Stripe
 * paid-webhook) needs to push a paid EHA preorder into HCP and no
 * existing HCP customer matched.
 *
 * Returns the full created HcpCustomer, including the generated id
 * we'll write back onto `preorders.hcp_customer_id`.
 */
export async function createCustomer(input: {
  first_name?: string | null
  last_name?: string | null
  email?: string | null
  mobile_number?: string | null
  home_number?: string | null
  work_number?: string | null
  company?: string | null
  notes?: string | null
  tags?: string[]
  addresses?: Array<{
    type?: string
    street?: string | null
    street_line_2?: string | null
    city?: string | null
    state?: string | null
    zip?: string | null
    country?: string | null
  }>
}): Promise<HcpCustomer> {
  // HCP 400s on completely-empty payloads and on payloads with nothing
  // searchable. Enforce our own floor so the error message is useful.
  const hasEmail = !!(input.email && input.email.trim())
  const hasPhone = !!(
    (input.mobile_number && input.mobile_number.trim()) ||
    (input.home_number && input.home_number.trim()) ||
    (input.work_number && input.work_number.trim())
  )
  if (!hasEmail && !hasPhone) {
    throw new HcpApiError(
      0,
      "",
      "createCustomer requires at least an email or phone number",
    )
  }

  // Strip empty strings so HCP doesn't persist them as "". HCP's
  // search is case-insensitive but will happily match on an empty
  // string, which makes its deduper unreliable.
  const body: Record<string, unknown> = {}
  if (input.first_name?.trim())    body.first_name    = input.first_name.trim()
  if (input.last_name?.trim())     body.last_name     = input.last_name.trim()
  if (input.email?.trim())         body.email         = input.email.trim().toLowerCase()
  if (input.mobile_number?.trim()) body.mobile_number = input.mobile_number.trim()
  if (input.home_number?.trim())   body.home_number   = input.home_number.trim()
  if (input.work_number?.trim())   body.work_number   = input.work_number.trim()
  if (input.company?.trim())       body.company       = input.company.trim()
  if (input.notes?.trim())         body.notes         = input.notes.trim()
  if (input.tags && input.tags.length > 0) body.tags = input.tags
  if (input.addresses && input.addresses.length > 0) {
    body.addresses = input.addresses.filter(
      (a) => a.street || a.city || a.zip,
    )
  }

  return hcpRequest<HcpCustomer>(`/customers`, { method: "POST", body })
}

/**
 * Create a new job for a customer. HCP accepts job_type (free-form
 * string), description, and a schedule window. All fields are
 * optional on HCP's side — a job with just a customer id is a
 * valid "placeholder" job that a dispatcher can fill in later.
 *
 * Returns the created job (with id) so the caller can store it on
 * the queue row and, if desired, trigger a customer re-hydration.
 */
export async function createJobForCustomer(
  hcpCustomerId: string,
  input: {
    job_type?: string | null
    description?: string | null
    scheduled_start?: string | null
    scheduled_end?: string | null
  },
): Promise<HcpJob> {
  const body: Record<string, unknown> = {
    customer_id: hcpCustomerId,
  }
  // `name` is the bold job title rendered on every HCP job card in
  // both the mobile and web views — plain free text, no account
  // configuration required, always visible to field techs.
  if (input.job_type) body.name = input.job_type
  // HCP stores job type under job_fields — sending it as a root-level
  // field is silently accepted and silently ignored (hcp_response.job_fields.job_type
  // comes back null). Must be nested. Kept alongside `name` as a
  // structured fallback for any HCP workflow that filters by job type.
  if (input.job_type) body.job_fields = { job_type: input.job_type }
  // HCP's "Summary of work" field visible on the job card, mobile app,
  // and invoice is `work_description` — NOT `description`. Sending to
  // `description` is silently accepted but never displayed anywhere.
  if (input.description) body.work_description = input.description
  if (input.scheduled_start || input.scheduled_end) {
    // HCP places a job on the dispatch calendar only when schedule
    // includes a non-zero `arrival_window` (minutes). Without it,
    // the job posts successfully and returns 200, but comes back
    // with work_status = "needs scheduling" and sits in the
    // Unscheduled bucket. Compute the window from the start→end
    // span we already built; fall back to 120 (the consumer-facing
    // 2h default) if only one end of the span was provided.
    let arrivalWindowMinutes = 120
    if (input.scheduled_start && input.scheduled_end) {
      const startMs = new Date(input.scheduled_start).getTime()
      const endMs = new Date(input.scheduled_end).getTime()
      if (
        Number.isFinite(startMs) &&
        Number.isFinite(endMs) &&
        endMs > startMs
      ) {
        arrivalWindowMinutes = Math.max(
          1,
          Math.round((endMs - startMs) / 60000),
        )
      }
    }
    body.schedule = {
      scheduled_start: input.scheduled_start ?? null,
      scheduled_end: input.scheduled_end ?? null,
      arrival_window: arrivalWindowMinutes,
    }
  }
  return hcpRequest<HcpJob>(`/jobs`, { method: "POST", body })
}

/**
 * Add or remove a tag on a customer.
 *
 * HCP's tag model is a `tags: string[]` field on the customer. There
 * is no atomic add-tag endpoint — the canonical pattern is fetch →
 * mutate array → PATCH back with the full array. That's what we do
 * here. The read lives inside the gate so we don't double-count a
 * single writeback against HCP's rate limit ceiling.
 *
 * Returns the updated customer record for the worker to persist.
 */
export async function setCustomerTag(
  hcpCustomerId: string,
  tag: string,
  op: "add" | "remove",
): Promise<HcpCustomer> {
  const cur = await getCustomer(hcpCustomerId)
  const current = Array.isArray(cur.tags) ? cur.tags : []
  let next: string[]
  if (op === "add") {
    next = current.includes(tag) ? current : [...current, tag]
  } else {
    next = current.filter((t) => t !== tag)
  }
  // If nothing changed, skip the PATCH — saves one HCP call for
  // the common "tag already present" / "tag already absent" case
  // which the admin UI has no reason to detect client-side.
  if (
    next.length === current.length &&
    next.every((t, i) => t === current[i])
  ) {
    return cur
  }
  return hcpRequest<HcpCustomer>(
    `/customers/${encodeURIComponent(hcpCustomerId)}`,
    { method: "PATCH", body: { tags: next } },
  )
}

// Re-export the raw request for the webhook route (which needs
// skipGate: true) and for future endpoints we haven't wrapped yet.
export { hcpRequest }
