import { createClient } from "@/lib/supabase/server"
import { AlertTriangle } from "lucide-react"

/**
 * Customer-facing maintenance banner.
 *
 * Server component — runs on every render of the root layout. Reads
 * the singleton `app_config` row (publicly readable per scripts/024).
 * If `maintenance_mode = true`, renders a small banner above the app
 * shell with the configured message. Otherwise renders nothing.
 *
 * Failure modes are deliberately silent: if the table doesn't exist
 * yet, the supabase client errors, or the row is missing, we render
 * nothing. The customer experience must never break because of a
 * config read failure.
 *
 * The admin layout does NOT mount this — admins are intentionally
 * never blocked from /admin while maintenance is on, so they can
 * turn it off again.
 */
export async function MaintenanceBanner() {
  let enabled = false
  let message = ""

  try {
    const supabase = await createClient()
    const { data } = await supabase
      .from("app_config")
      .select("maintenance_mode, maintenance_message")
      .eq("id", "global")
      .maybeSingle()

    if (data?.maintenance_mode === true) {
      enabled = true
      message =
        typeof data.maintenance_message === "string" && data.maintenance_message.trim().length > 0
          ? data.maintenance_message
          : "We're performing scheduled maintenance. Some features may be temporarily unavailable."
    }
  } catch (err) {
    console.error("[v0] maintenance banner read failed (silenced):", err)
    return null
  }

  if (!enabled) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full border-b border-amber-300/60 bg-amber-100 text-amber-900"
    >
      <div className="mx-auto flex max-w-5xl items-start gap-2 px-4 py-2 text-sm">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
        <p className="leading-snug">
          <span className="font-semibold">Maintenance mode:</span> {message}
        </p>
      </div>
    </div>
  )
}
