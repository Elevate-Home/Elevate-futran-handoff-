/**
 * Shared row shapes for the Phase 7C tech console.
 *
 * Separate module (not a "use server" file) so both the server
 * actions in app/actions/tech-customers.ts and the client components
 * under components/tech/ can import these types without running into
 * Next.js's rule that every export of a "use server" file must be a
 * callable async server action.
 *
 * The tech console is a read-mostly surface that reuses Phase 6
 * mirror data (hcp_customers, hcp_jobs) plus Phase 7D health
 * profiles. These shapes are DELIBERATELY slimmer than the admin
 * MatchedCustomerDetail — the console is tuned for field-tech
 * ergonomics and doesn't need the admin surfaces (duplicate
 * detection, repair heuristics, document feed, etc.).
 */

/**
 * One row in the left-column customer list. Keyed by preorder_id
 * because that is the EHA-side identity; hcp_customer_id is carried
 * along for enqueueing writebacks.
 */
export type TechCustomerRow = {
  preorder_id: string
  hcp_customer_id: string
  full_name: string | null
  address: string | null
  zip: string | null
  phone: string | null
  email: string | null
  // Did the admin upsert a health profile for this customer? Shown
  // as a small heart chip on the list row; the actual profile text
  // only appears once a customer is selected.
  has_health_profile: boolean
  // Count of jobs whose work_status is NOT one of {completed, canceled}.
  // Drives the "active job" chip in the list row.
  active_job_count: number
  // Most recent scheduled_start across the customer's jobs. Used as
  // the sort key so customers with upcoming work float to the top.
  // null when the customer has no scheduled work.
  next_scheduled_start: string | null
}

/**
 * One job surfaced in the briefing / right-column. Subset of the
 * admin MatchedCustomerJob — the console only needs enough to render
 * the job chip and let the tech pick which job to attach a note to.
 */
export type TechJobSummary = {
  hcp_id: string
  work_status: string | null
  job_type: string | null
  description: string | null
  scheduled_start: string | null
  scheduled_end: string | null
  completed_at: string | null
  total_amount_cents: number | null
  notes: string | null
}

/**
 * Briefing payload returned by getTechCustomerBriefing(preorderId).
 * Combines identity (preorder + hcp mirror), the health profile
 * snapshot (EHA-private, read-only), and the recent-jobs list.
 */
export type TechCustomerBriefing = {
  preorder_id: string
  hcp_customer_id: string

  // Identity — preorder side is the authoritative payment id;
  // mirror side is what HCP has today for service / contact use.
  full_name: string | null
  email: string | null
  phone: string | null
  mobile_phone: string | null
  address: string | null
  zip: string | null
  hcp_tags: string[]
  // Pass-through so the UI can render a "refreshed Xm ago" stamp
  // and the admin's freshness banner if it drifts.
  mirror_fetched_at: string
  mirror_stale: boolean

  /**
   * Health profile snapshot. EHA-private: exists only in our DB,
   * never round-trips into HCP. Nullable when the admin has not
   * created one for this customer. The tech console renders this
   * read-only; edits go through the admin drawer dialog (7D).
   */
  health_profile: {
    template_key: string | null
    conditions: Array<{ label?: string | null; severity?: string | null }>
    sensitivities: string[]
    preferred_humidity_min: number | null
    preferred_humidity_max: number | null
    preferred_temp_min: number | null
    preferred_temp_max: number | null
    air_quality_threshold: number | null
    notes: string | null
    updated_at: string | null
  } | null

  jobs: TechJobSummary[]

  // How many completed visits this customer has had, cumulative.
  // Rendered as "N prior visits" on the briefing. Lightweight count
  // query server-side so the briefing doesn't need to ship the full
  // completed-job list to the client.
  completed_job_count: number
}

// ---------------------------------------------------------------------
// Phase 7E — Tech job detail page types
// ---------------------------------------------------------------------

/**
 * Document row surfaced on the tech job detail page. Deliberately
 * a subset of the admin MatchedCustomerDocument — techs don't need
 * uploader-name attribution (field uploads are nearly always the
 * currently-signed-in tech and admins review via the audit feed).
 *
 * Downloads / inline previews go through the authenticated
 * /api/tech/customer-documents/[id] streaming route (parallel to
 * the admin route, but gated by withSection("tech","view")). The
 * raw blob URL is never shipped to the browser.
 */
export type TechJobDocument = {
  id: string
  filename: string
  doc_type: "measurequick" | "invoice" | "report" | "photo" | "other"
  size_bytes: number | null
  content_type: string | null
  uploaded_at: string
  hcp_job_id: string | null
  // Whether the current tech uploaded this document. Drives the
  // "self-delete" affordance — techs can soft-delete their own
  // uploads within the same session, admins can delete any.
  uploaded_by_self: boolean
}

/**
 * Full payload for the job detail page. Composes identity, the
 * active job, a prior-visits summary, and this-job documents in a
 * single round trip so the route stays snappy over cell signal.
 */
export type TechJobDetail = {
  // Identity — needed for pushTechJobNote (preorderId) and for the
  // documents feed (which keys on preorder_id, not hcp_customer_id,
  // so docs survive an HCP mirror rebuild).
  preorder_id: string
  hcp_customer_id: string

  // Customer brief — slim identity block at the top of the page.
  // Health profile summary is the same EHA-private read-only block
  // rendered on the console briefing; nothing here round-trips to HCP.
  customer: {
    full_name: string | null
    address: string | null
    zip: string | null
    phone: string | null
    mobile_phone: string | null
    email: string | null
    hcp_tags: string[]
    has_health_profile: boolean
    health_template_label: string | null
  }

  // The job this page is about. Same summary shape as the console
  // so <TechJobNotesPanel> can be reused verbatim.
  job: TechJobSummary

  // Prior-visits summary — cumulative completed count and the
  // most recent 5 completed jobs (most-recent first) for context.
  // Deliberately small: a real visit history UI is overkill for the
  // field and is covered by the admin drawer.
  prior_visits: {
    completed_count: number
    recent: Array<{
      hcp_id: string
      job_type: string | null
      description: string | null
      completed_at: string | null
      scheduled_start: string | null
    }>
  }

  // Documents attached either directly to this job OR to the
  // customer with no job id (we show both so field techs don't
  // miss admin-uploaded MeasureQuick PDFs). Ordered most-recent
  // first.
  documents: TechJobDocument[]
}

// ---------------------------------------------------------------------
// Phase 7.5 — /tech/my-jobs list row
// ---------------------------------------------------------------------

/**
 * One row in the "My assigned jobs" list. Projects just enough to
 * render the grouped list and deep-link into the job detail page.
 * The tech already has the full detail payload on click, so this
 * shape is deliberately lean.
 *
 * Grouping into Today / Upcoming / Recent happens client-side in
 * components/tech/tech-my-jobs-page.tsx so the server doesn't need
 * to know about local timezones — the tech's device knows best.
 */
export type TechMyJobRow = {
  hcp_id: string
  work_status: string | null
  job_type: string | null
  description: string | null
  scheduled_start: string | null
  scheduled_end: string | null
  completed_at: string | null

  // When the assignment was made — shown as "assigned 2h ago".
  assigned_at: string

  // Preorder-side identity so the list can show who the visit is
  // for without a second round trip.
  preorder_id: string
  customer_full_name: string | null
  customer_address: string | null
  customer_zip: string | null

  // Whether this customer has a health profile on file. Rendered
  // as a small heart glyph to remind the tech to open the briefing.
  has_health_profile: boolean
}
