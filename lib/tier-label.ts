/**
 * Canonical tier vocabulary.
 *
 * Context: migration 010 expanded `users.tier` CHECK to
 *   ('free', 'paid', 'vip', 'admin', 'employee')
 * but `vip` was never a distinct tier from `paid` — it's legacy drift from
 * migration 002/003 that several code sites defensively OR'd in to avoid
 * dropping paying customers. The drift caused one real bug
 * (`components/admin/user-detail-drawer.tsx` used `tier === "vip"` only, so
 * paying customers with `tier='paid'` fell into the non-VIP branch) plus
 * ~10 surfaces with scattered `tier === "paid" ? "VIP" : "Free"` ternaries
 * that drift every time someone adds a new page.
 *
 * This module is the single source of truth:
 *
 *   UserTier         — the canonical app-level set. `vip` is intentionally
 *                      absent; legacy `vip` rows are normalized to `paid` at
 *                      every read edge via `normalizeTier`.
 *   normalizeTier()  — take a raw DB/tier value of unknown shape and return
 *                      a canonical UserTier. Collapses `vip` → `paid`,
 *                      unknown/null → `free`.
 *   isPaidTier()     — replaces every `tier === "paid" || tier === "vip"`
 *                      defensive check. Staff tiers also return true so
 *                      admins/employees aren't locked out of paid surfaces
 *                      when reviewing.
 *   isStaffTier() / isConsumerTier() — classification helpers.
 *   formatTierLabel()      — consumer-facing long label ("Free Beta",
 *                            "VIP", "Staff"). Used in account/settings copy.
 *   formatTierLabelShort() — badge short form ("Free", "VIP", "Admin",
 *                            "Employee"). Used in sidebars/tables/chips.
 *
 * Rule: every new surface that needs to render or test a tier MUST import
 * from this file. No new ad-hoc ternaries.
 */

export type ConsumerTier = "free" | "paid"
export type StaffTier = "admin" | "employee"
export type UserTier = ConsumerTier | StaffTier

/**
 * All legal runtime values a DB row *could* carry, including the legacy
 * `vip` value. Used only for parsing input — outward-facing types are
 * always the narrower `UserTier`.
 */
export type RawTier = UserTier | "vip" | null | undefined | string

const CONSUMER: ReadonlyArray<ConsumerTier> = ["free", "paid"]
const STAFF: ReadonlyArray<StaffTier> = ["admin", "employee"]

/**
 * The four canonical options the admin UI should offer. Rendered in the
 * tier dropdown / bulk-actions grid / filter chips. `vip` is absent on
 * purpose — selecting it would create drift; legacy rows still work
 * because `normalizeTier` maps them to `paid` and `isPaidTier` treats
 * the two identically.
 */
export const TIER_OPTIONS: ReadonlyArray<UserTier> = [
  "free",
  "paid",
  "employee",
  "admin",
]

/**
 * Coerce any raw tier-ish value (from the DB, OAuth metadata, an old
 * localStorage snapshot, etc.) into a canonical UserTier.
 *
 *   "vip"       -> "paid"    (legacy collapse)
 *   "paid"      -> "paid"
 *   "admin"     -> "admin"
 *   "employee"  -> "employee"
 *   "free" / null / unknown / "" -> "free"
 */
export function normalizeTier(raw: RawTier): UserTier {
  if (raw === "paid" || raw === "vip") return "paid"
  if (raw === "admin") return "admin"
  if (raw === "employee") return "employee"
  return "free"
}

/** True for `paid`, legacy `vip`, and staff tiers (admin/employee). */
export function isPaidTier(raw: RawTier): boolean {
  const t = normalizeTier(raw)
  return t === "paid" || t === "admin" || t === "employee"
}

/** True for the two consumer-facing tiers. Staff are not consumers. */
export function isConsumerTier(raw: RawTier): boolean {
  const t = normalizeTier(raw)
  return (CONSUMER as ReadonlyArray<UserTier>).includes(t)
}

/** True for admin/employee. */
export function isStaffTier(raw: RawTier): boolean {
  const t = normalizeTier(raw)
  return (STAFF as ReadonlyArray<UserTier>).includes(t)
}

/**
 * Long consumer-facing label. Use this for account/settings/header copy
 * where we want the user to see the marketing term, not the schema value.
 *
 *   free      -> "Free Beta"
 *   paid/vip  -> "VIP"
 *   admin     -> "Staff"
 *   employee  -> "Staff"
 */
export function formatTierLabel(raw: RawTier): string {
  const t = normalizeTier(raw)
  switch (t) {
    case "free":
      return "Free Beta"
    case "paid":
      return "VIP"
    case "admin":
    case "employee":
      return "Staff"
  }
}

/**
 * Short badge label. Preserves the distinction between admin and
 * employee because admin surfaces care about that difference.
 *
 *   free      -> "Free"
 *   paid/vip  -> "VIP"
 *   admin     -> "Admin"
 *   employee  -> "Employee"
 */
export function formatTierLabelShort(raw: RawTier): string {
  const t = normalizeTier(raw)
  switch (t) {
    case "free":
      return "Free"
    case "paid":
      return "VIP"
    case "admin":
      return "Admin"
    case "employee":
      return "Employee"
  }
}

/**
 * Dropdown option label. Same short label as the badge except `paid` is
 * rendered "VIP (Paid)" so admins remember the schema value they're
 * persisting when they pick it.
 */
export function formatTierOptionLabel(raw: RawTier): string {
  const t = normalizeTier(raw)
  if (t === "paid") return "VIP (Paid)"
  return formatTierLabelShort(t)
}
