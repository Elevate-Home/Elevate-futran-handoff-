/**
 * Shared row shapes for the Phase 6 Matched Customer Drawer.
 *
 * Same "type in a plain module, action in a 'use server' module"
 * split we use for CustomerLookupResult — Next.js's server-action
 * transformer can't re-export TS types from a "use server" file.
 */

export type MatchedCustomerDocument = {
  id: string
  filename: string
  doc_type: "measurequick" | "invoice" | "report" | "photo" | "other"
  size_bytes: number | null
  content_type: string | null
  uploaded_at: string
  uploaded_by_name: string | null
  hcp_job_id: string | null
}

export type MatchedCustomerJob = {
  hcp_id: string
  work_status: string | null
  job_type: string | null
  description: string | null
  scheduled_start: string | null
  scheduled_end: string | null
  completed_at: string | null
  total_amount_cents: number | null
  notes: string | null
  // Minimal line-item shape — mirrors HCP's wire fields (dollars,
  // not cents). We render description/qty/amount only; anything else
  // we need later lives on the row's `raw` column, not here.
  line_items: Array<{
    name?: string | null
    description?: string | null
    quantity?: number | null
    unit_price?: number | null
    total?: number | null
  }>
  mirror_fetched_at: string
}

export type MatchedCustomerHealthProfile = {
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
}

export type MatchedCustomerDuplicateProfile = {
  hcp_id: string
  full_name: string | null
  email: string | null
  phone: string | null
  tags: string[]
  hcp_updated_at: string | null
}

export type MatchedCustomerDetail = {
  // Preorder side (EHA source of truth for payment/matching)
  preorder_id: string
  preorder_status: string | null
  preorder_paid_at: string | null
  preorder_full_name: string | null
  preorder_email: string | null
  preorder_phone: string | null
  preorder_address: string | null
  preorder_city: string | null
  preorder_state: string | null
  preorder_zip: string | null

  // HCP side (mirror)
  hcp_customer_id: string
  hcp_first_name: string | null
  hcp_last_name: string | null
  hcp_email: string | null
  hcp_phone: string | null
  hcp_mobile_phone: string | null
  hcp_company: string | null
  hcp_notes: string | null
  hcp_tags: string[]
  hcp_addresses: Array<{
    type?: string | null
    street?: string | null
    street_line_2?: string | null
    city?: string | null
    state?: string | null
    zip?: string | null
  }>
  mirror_fetched_at: string
  mirror_stale: boolean

  // Relations
  jobs: MatchedCustomerJob[]
  repairs: MatchedCustomerJob[] // subset of jobs where line_items has parts
  documents: MatchedCustomerDocument[]
  health_profile: MatchedCustomerHealthProfile | null
  duplicate_profiles: MatchedCustomerDuplicateProfile[]
}
