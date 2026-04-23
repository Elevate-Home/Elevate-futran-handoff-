// Shared row shapes for the IAQ Store.
//
// Kept in a plain module (not a "use server" file) so both the server
// actions in app/actions/admin-products.ts and the admin UI components
// can import them without tripping Next.js's rule that every export of
// a "use server" module must be a callable async action.
//
// We hand-write these mirror types instead of auto-generating from the
// DB because (a) it's a small table count, (b) the UI maps columns to
// tab sections and benefits from grouping in comments, and (c) we want
// to enforce the `category` enum at the TS boundary.

export type ProductCategory =
  | "filter"
  | "purifier"
  | "humidifier"
  | "monitor"
  | "uv-light"
  | "other"

export const PRODUCT_CATEGORY_ORDER: ProductCategory[] = [
  "filter",
  "purifier",
  "humidifier",
  "monitor",
  "uv-light",
  "other",
]

export const PRODUCT_CATEGORY_LABEL: Record<ProductCategory, string> = {
  filter: "Filters",
  purifier: "Purifiers",
  humidifier: "Humidifiers",
  monitor: "Monitors",
  "uv-light": "UV Systems",
  other: "Other",
}

export type ProductImageRow = {
  id: string
  product_id: string
  url: string
  alt_text: string
  display_order: number
  created_at: string
}

export type ProductRow = {
  id: string

  // Identity
  slug: string
  name: string
  sku: string | null

  // Copy
  short_description: string
  long_description: string

  // Pricing (cents)
  price_cents: number
  compare_at_price_cents: number | null

  category: ProductCategory

  // Inventory
  inventory_count: number
  low_stock_threshold: number
  track_inventory: boolean

  // Hero image
  image_url: string | null

  // Display / access
  is_premium: boolean
  is_active: boolean

  // Merchandising
  display_order: number
  is_featured: boolean
  badge_text: string | null
  badge_color: string | null

  // SEO
  seo_title: string | null
  seo_description: string | null
  seo_keywords: string[]

  // Notes
  internal_notes: string
  public_notes: string

  // Provenance
  created_at: string
  updated_at: string
  created_by: string | null
  updated_by: string | null

  // Joined
  images: ProductImageRow[]
}

export type ProductAuditRow = {
  id: string
  product_id: string | null
  actor_user_id: string | null
  actor_name: string | null
  actor_email: string | null
  action: string
  changes: Record<string, unknown>
  note: string | null
  created_at: string
}

/** Aggregate stats rendered in <ProductStatsStrip>. */
export type ProductStats = {
  total: number
  active: number
  inactive: number
  lowStock: number
  outOfStock: number
  premiumCount: number
  inventoryValueCents: number
  categoryCounts: Record<ProductCategory, number>
}
