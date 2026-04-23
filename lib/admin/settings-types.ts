/**
 * Shared types for the Admin Settings section (/admin/settings).
 *
 * One singleton-per-key row in public.admin_settings stores each
 * bundle. The 4 known keys are modeled below with strong shapes so
 * the per-tab forms get real editor support.
 */

export const ADMIN_SETTING_KEYS = ["branding", "support", "legal", "notifications"] as const
export type AdminSettingKey = (typeof ADMIN_SETTING_KEYS)[number]

// -----------------------------------------------------------------------------
// Branding
// -----------------------------------------------------------------------------

export type BrandingSettingValue = {
  site_title: string
  logo_url: string
  primary_color: string // hex like "#2f7a57"
  footer_blurb: string
}

// -----------------------------------------------------------------------------
// Support
// -----------------------------------------------------------------------------

export type SupportSettingValue = {
  email: string
  phone: string
  hours: string
  contact_cta_label: string
}

// -----------------------------------------------------------------------------
// Legal
// -----------------------------------------------------------------------------

export type LegalSettingValue = {
  privacy_url: string
  terms_url: string
  cookie_banner_enabled: boolean
}

// -----------------------------------------------------------------------------
// Notifications (ops-only, never exposed to anon)
// -----------------------------------------------------------------------------

export type NotificationsSettingValue = {
  preorder_confirmation_enabled: boolean
  preorder_admin_notify_email: string
  low_stock_threshold_override: number | null
}

// -----------------------------------------------------------------------------
// Discriminated union over all known setting shapes
// -----------------------------------------------------------------------------

export type AdminSettingValue =
  | BrandingSettingValue
  | SupportSettingValue
  | LegalSettingValue
  | NotificationsSettingValue

export type AdminSettingRow = {
  id: string
  key: AdminSettingKey | string
  value: Record<string, unknown>
  updated_at: string
  updated_by: string | null
}

export type AdminSettingUpdateInput = {
  key: AdminSettingKey
  value: AdminSettingValue
}

// -----------------------------------------------------------------------------
// Sensible defaults (used as fallback when a row is missing and in the
// editors before first save).
// -----------------------------------------------------------------------------

export const DEFAULT_BRANDING: BrandingSettingValue = {
  site_title: "Elevate Home",
  logo_url: "/logo.png",
  primary_color: "#2f7a57",
  footer_blurb: "Smart HVAC, priority service, and comfort that just works.",
}

export const DEFAULT_SUPPORT: SupportSettingValue = {
  email: "support@elevatehomeapp.com",
  phone: "(316) 555-0100",
  hours: "Mon-Fri 8am-6pm CT",
  contact_cta_label: "Message support",
}

export const DEFAULT_LEGAL: LegalSettingValue = {
  privacy_url: "/legal/privacy",
  terms_url: "/legal/terms",
  cookie_banner_enabled: false,
}

export const DEFAULT_NOTIFICATIONS: NotificationsSettingValue = {
  preorder_confirmation_enabled: true,
  preorder_admin_notify_email: "",
  low_stock_threshold_override: null,
}
