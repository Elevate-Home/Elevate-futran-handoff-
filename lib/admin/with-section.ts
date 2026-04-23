import { requireSectionAccess, AdminGateError } from "@/lib/admin-guard"
import type { AdminActionResult } from "@/lib/admin/with-admin"
import type { AccessLevel, SectionKey } from "@/lib/admin/employee-types"

// Re-export so existing call sites continue to type-check without
// changing their import path.
export type { AccessLevel, SectionKey }

/**
 * Numeric ordering used when comparing a caller's level against a
 * required threshold. The canonical values are defined in
 * employee-types.ts; this constant owns the comparison shape.
 *
 * Historical note: this constant was unused in Phase 5 (withSection
 * delegated straight to requireAdmin). Phase 6.5 moved the actual
 * comparison into lib/admin-guard.ts#requireSectionAccess, but
 * LEVEL_ORDER is kept exported here because a handful of sites
 * import it directly for UI affordances (e.g. disabling action
 * buttons the current user can't meet).
 */
export const LEVEL_ORDER: Record<AccessLevel, number> = {
  none: 0,
  view: 1,
  edit: 2,
  manage: 3,
  admin: 4,
}

/**
 * Section-aware server-action wrapper.
 *
 * Phase 5 accepted (section, required) but ignored both — every admin
 * passed everything, and linked non-admin employees could not reach
 * any admin action even if their permission rows said otherwise.
 *
 * Phase 6.5 flipped this on via requireSectionAccess(), which lets
 * two classes of caller through:
 *
 *   1. public.users.tier = 'admin'  → bypasses every check.
 *   2. An ACTIVE employee row linked to the caller whose
 *      employee_permissions.access_level for `section` meets or
 *      exceeds `required` via LEVEL_ORDER.
 *
 * Every other caller gets an AdminGateError(403) translated to
 * { success: false, error } by this wrapper. Page-level guards
 * (e.g. /admin/layout.tsx) still redirect rather than display a
 * structured error — withSection is for server actions.
 *
 * @param section       Section key (nav/sidebar slot this action belongs to).
 * @param required      Minimum access level the caller must have for `section`.
 * @param fn            Handler invoked with the admin context.
 */
export async function withSection<T>(
  section: SectionKey,
  required: AccessLevel,
  fn: (ctx: Awaited<ReturnType<typeof requireSectionAccess>>) => Promise<T>,
): Promise<AdminActionResult<T>> {
  try {
    const ctx = await requireSectionAccess(section, required)
    const data = await fn(ctx)
    return { success: true, data }
  } catch (err) {
    if (err instanceof AdminGateError) {
      return { success: false, error: err.message }
    }
    const message = err instanceof Error ? err.message : "Unknown error"
    console.error("[v0] admin section action error:", err)
    return { success: false, error: message }
  }
}
