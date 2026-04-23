import { requireAdmin, AdminGateError } from "@/lib/admin-guard"

/**
 * Shared result shape for every admin server action.
 *
 * Actions never throw across the server/client boundary; they unwrap
 * into this discriminated union so the client UI can render a polite
 * toast instead of an error boundary. The `data` payload is typed per
 * action at the call site.
 */
export type AdminActionResult<T = unknown> =
  | { success: true; data: T }
  | { success: false; error: string }

/**
 * Unwrap `requireAdmin()` into an `AdminActionResult`.
 *
 * Lives in `lib/admin/` (not in a "use server" file) so multiple
 * server-action files in the admin domain can share the same gate
 * helper without running into Next.js's rule that every export of a
 * "use server" file must itself be a callable async server action.
 * Generic helpers like this one would trigger a build-time error if
 * re-exported from a "use server" file.
 *
 * The callback receives the full admin context (service-role Supabase
 * admin client, the caller's user id, and the caller's row) so server
 * actions can read and write without re-fetching any of those.
 */
export async function withAdmin<T>(
  fn: (ctx: Awaited<ReturnType<typeof requireAdmin>>) => Promise<T>,
): Promise<AdminActionResult<T>> {
  try {
    const ctx = await requireAdmin()
    const data = await fn(ctx)
    return { success: true, data }
  } catch (err) {
    if (err instanceof AdminGateError) {
      return { success: false, error: err.message }
    }
    const message = err instanceof Error ? err.message : "Unknown error"
    console.error("[v0] admin action error:", err)
    return { success: false, error: message }
  }
}
