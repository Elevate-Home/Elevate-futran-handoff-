// lib/admin/content-types.ts
//
// Plain-module types for the Content Manager. Kept OUT of
// `app/actions/admin-content.ts` so that client components (admin
// drawer, customer-facing renderers) can import them without pulling
// the "use server" module into their bundle.
//
// The `payload` field on a content_blocks row is typed per `type`
// via the discriminated union below. The admin drawer uses this to
// render the correct tab form, and the ContentBlockRenderer uses it
// to pick the correct visual template.

// ---------------------------------------------------------------------------
// Enumerations
// ---------------------------------------------------------------------------
export const CONTENT_BLOCK_TYPES = [
  "promo_card",
  "banner",
  "faq",
  "ai_snippet",
  "testimonial",
] as const
export type ContentBlockType = (typeof CONTENT_BLOCK_TYPES)[number]

export const CONTENT_BLOCK_STATUSES = [
  "draft",
  "scheduled",
  "live",
  "archived",
] as const
export type ContentBlockStatus = (typeof CONTENT_BLOCK_STATUSES)[number]

export const CONTENT_BLOCK_TIERS = ["all", "free", "paid"] as const
export type ContentBlockTier = (typeof CONTENT_BLOCK_TIERS)[number]

// ---------------------------------------------------------------------------
// Per-type payload shapes
// ---------------------------------------------------------------------------
// Every payload is `Record<string, unknown>` at the DB layer (jsonb),
// so admin UI accepts partially-filled payloads during authoring.
// Strict per-type typings here are used by the renderer and by the
// drawer's field controls for autocomplete + validation.

export type PromoCardPayload = {
  eyebrow?: string
  headline?: string
  body?: string
  cta_label?: string
  cta_href?: string
  icon?: string
  accent_color?: "green" | "blue" | "amber" | "red" | "neutral"
  image_url?: string
}

export type BannerPayload = {
  eyebrow?: string
  headline?: string
  subhead?: string
  cta_label?: string
  cta_href?: string
  /** Compact click-to-navigate tiles for multi-action banners. */
  cta_actions?: Array<{
    icon?: string
    label?: string
    sub?: string
    page?: string
  }>
  accent_color?: "green" | "blue" | "amber" | "red" | "neutral"
}

export type FaqPayload = {
  question?: string
  answer?: string
  category?: string
}

export type AiSnippetPayload = {
  /** Raw snippet text. Composed with other ai_snippet rows server-side. */
  body?: string
  /** Optional role hint: 'system' | 'assistant' | 'user'. */
  role?: "system" | "assistant" | "user"
  /** Optional weight for ordering multiple snippets. */
  weight?: number
}

export type TestimonialPayload = {
  quote?: string
  author?: string
  author_role?: string
  avatar_url?: string
  rating?: 1 | 2 | 3 | 4 | 5
}

export type ContentBlockPayload =
  | PromoCardPayload
  | BannerPayload
  | FaqPayload
  | AiSnippetPayload
  | TestimonialPayload

// ---------------------------------------------------------------------------
// Row shapes
// ---------------------------------------------------------------------------
export type ContentBlockRow = {
  id: string
  type: ContentBlockType
  slug: string
  title: string
  payload: Record<string, unknown>
  status: ContentBlockStatus
  publish_at: string | null
  unpublish_at: string | null
  target_tier: ContentBlockTier
  display_order: number
  internal_notes: string
  deleted_at: string | null
  created_at: string
  updated_at: string
  created_by: string | null
  updated_by: string | null
  /** Joined from users table via server action. */
  created_by_name?: string | null
  updated_by_name?: string | null
}

export type ContentBlockAuditRow = {
  id: string
  block_id: string | null
  actor_user_id: string | null
  actor_name: string | null
  actor_email: string | null
  action: string
  changes: Record<string, unknown>
  note: string | null
  created_at: string
}

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------
export type ContentBlockStats = {
  total: number
  live: number
  scheduled: number
  draft: number
  archived: number
  /** Total live rows with a publish_at in the next 30 days (for stats strip). */
  upcoming: number
  /** Total live rows with an unpublish_at in the next 30 days. */
  expiring: number
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Convert a row's status + publish window into a computed "effective"
 * status for the current instant. Used by the admin table (badge
 * color) and by the customer-facing fetch path to double-check what
 * Postgres RLS already enforces.
 */
export function effectiveContentStatus(
  row: Pick<
    ContentBlockRow,
    "status" | "publish_at" | "unpublish_at" | "deleted_at"
  >,
  now: Date = new Date(),
): ContentBlockStatus {
  if (row.deleted_at) return "archived"
  if (row.status === "archived") return "archived"
  if (row.status === "draft") return "draft"

  const t = now.getTime()
  const pub = row.publish_at ? new Date(row.publish_at).getTime() : null
  const unp = row.unpublish_at ? new Date(row.unpublish_at).getTime() : null

  // Row marked 'live' but outside its window -> scheduled / archived.
  if (row.status === "live") {
    if (pub !== null && pub > t) return "scheduled"
    if (unp !== null && unp <= t) return "archived"
    return "live"
  }

  // Row marked 'scheduled' but window is currently open -> live.
  if (row.status === "scheduled") {
    if (
      (pub === null || pub <= t) &&
      (unp === null || unp > t)
    ) {
      return "live"
    }
    return "scheduled"
  }

  return row.status
}

/**
 * Pretty-print a block type for UI labels.
 */
export function formatContentBlockType(type: ContentBlockType): string {
  switch (type) {
    case "promo_card":
      return "Promo card"
    case "banner":
      return "Banner"
    case "faq":
      return "FAQ"
    case "ai_snippet":
      return "AI snippet"
    case "testimonial":
      return "Testimonial"
  }
}
