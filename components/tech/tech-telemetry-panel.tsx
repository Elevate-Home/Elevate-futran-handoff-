"use client"

/**
 * Phase 7F — Telemetry panel.
 *
 * Renders a customer's current HVAC sensor readings in a compact
 * tile grid. Ships today as a dormant UI shell with a clear
 * "sensors not yet connected" empty state; lights up automatically
 * when the hook in lib/tech/use-customer-telemetry.ts starts
 * returning real snapshots.
 *
 * Mounted in two places:
 *   - <TechCustomerBriefingPanel> — as a stacking block under the
 *     job list, so the console doubles as a site-health dashboard
 *     once sensors are live.
 *   - <TechJobDetailPage>         — in the metadata column, so
 *     techs reading up on a specific job see the same readings
 *     without leaving the page.
 *
 * Props intentionally narrow — just `preorderId` and a variant flag
 * for density. The panel owns the hook call so parents don't need
 * to know anything about the telemetry contract. This is the seam:
 * swap the hook, the panel lights up everywhere it's mounted.
 */

import {
  Activity,
  Thermometer,
  Droplets,
  Gauge,
  ArrowDownToLine,
  ArrowUpFromLine,
  MoveHorizontal,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  HelpCircle,
} from "lucide-react"

import { useCustomerTelemetry } from "@/lib/tech/use-customer-telemetry"
import {
  READING_DISPLAY_ORDER,
  READING_METADATA,
  type TelemetryReading,
  type TelemetryReadingKey,
} from "@/lib/tech/telemetry-types"
import { cn } from "@/lib/utils"
// Phase 7.5 — rolling-history chart. Renders under the tile grid
// when the hook returns `ready` with ≥2 points; silent otherwise.
import { TechTelemetryChart } from "./tech-telemetry-chart"

// ---------------------------------------------------------------------
// Icon + formatting tables
// ---------------------------------------------------------------------

/**
 * Per-key icon. Kept colocated with the panel (not the types module)
 * because lucide imports would otherwise leak into server code that
 * only needs the shapes.
 */
const READING_ICON: Record<TelemetryReadingKey, typeof Thermometer> = {
  indoor_temp: Thermometer,
  indoor_humidity: Droplets,
  supply_temp: ArrowDownToLine,
  return_temp: ArrowUpFromLine,
  delta_t: MoveHorizontal,
  static_pressure: Gauge,
}

function formatValue(r: TelemetryReading): string {
  if (r.value == null) return "—"
  // Static pressure is the one reading where 2 decimals matters
  // (0.48 vs 0.50 is a real call). Everything else renders as an
  // integer — a tech doesn't care about 68.3 °F vs 68.4 °F.
  const digits = r.unit === "in. w.c." ? 2 : 0
  return r.value.toFixed(digits)
}

function formatRange(
  target_min: number | null,
  target_max: number | null,
  unit: string,
): string | null {
  if (target_min == null && target_max == null) return null
  if (target_min != null && target_max != null) {
    return `${target_min}–${target_max} ${unit}`
  }
  if (target_max != null) return `≤ ${target_max} ${unit}`
  return `≥ ${target_min} ${unit}`
}

// ---------------------------------------------------------------------
// Public component
// ---------------------------------------------------------------------

export function TechTelemetryPanel({
  preorderId,
  variant = "default",
}: {
  /**
   * Identifies the customer's site. Null when no customer is
   * selected — the panel still renders with its empty state so
   * the layout doesn't jump when selection lands.
   */
  preorderId: string | null
  /**
   * `default` — block-level, fills its container. Used on the
   *             console briefing and job detail page.
   * `compact` — tighter padding and smaller icons. Reserved for
   *             future uses (e.g. job card with inline readings).
   */
  variant?: "default" | "compact"
}) {
  const state = useCustomerTelemetry(preorderId)

  const isCompact = variant === "compact"

  return (
    <section
      aria-label="System telemetry"
      className={cn(
        "rounded-xl border border-border bg-card/60",
        isCompact ? "p-3" : "p-4",
      )}
    >
      <header className="flex items-center gap-2">
        <Activity
          size={12}
          className="text-muted-foreground"
          aria-hidden="true"
        />
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          System readings
        </h3>
        <StatusPill state={state} />
      </header>

      {/*
        Every state renders the same 6-tile grid so the panel's
        footprint is stable. The empty state shows skeletons, the
        ready state shows values — layout never changes.
      */}
      <div
        className={cn(
          "mt-3 grid grid-cols-2 gap-2",
          isCompact ? "sm:grid-cols-3" : "sm:grid-cols-3",
        )}
      >
        {READING_DISPLAY_ORDER.map((key) => {
          const meta = READING_METADATA[key]
          // Prefer the snapshot's reading if present, else render a
          // skeleton tile using the static metadata.
          const reading: TelemetryReading =
            state.status === "ready"
              ? (state.snapshot.readings.find((r) => r.key === key) ?? {
                  key,
                  label: meta.label,
                  value: null,
                  unit: meta.unit,
                  target_min: meta.target_min,
                  target_max: meta.target_max,
                  status: "unknown",
                })
              : {
                  key,
                  label: meta.label,
                  value: null,
                  unit: meta.unit,
                  target_min: meta.target_min,
                  target_max: meta.target_max,
                  status: "unknown",
                }

          return (
            <ReadingTile
              key={key}
              reading={reading}
              isReady={state.status === "ready"}
              isLoading={state.status === "loading"}
            />
          )
        })}
      </div>

      {/*
        Trend chart. Only renders when the hook reports `ready`. The
        chart itself handles the "too few points" case internally,
        so we don't need a separate guard for history length here.
        Hidden in compact mode — the compact variant is reserved for
        inline uses where space is tight.
      */}
      {state.status === "ready" && !isCompact && (
        <div className="mt-3 border-t border-border pt-3">
          <TechTelemetryChart history={state.history} />
        </div>
      )}

      <FooterStripe state={state} />
    </section>
  )
}

// ---------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------

function StatusPill({ state }: { state: ReturnType<typeof useCustomerTelemetry> }) {
  // Shows at the end of the header to give a quick at-a-glance
  // "is this live or not" cue. Colors track the state machine.
  switch (state.status) {
    case "ready":
      return (
        <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-success/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-success">
          <CheckCircle2 size={9} aria-hidden="true" />
          Live
        </span>
      )
    case "loading":
      return (
        <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
          <Loader2 size={9} className="animate-spin" aria-hidden="true" />
          Polling
        </span>
      )
    case "error":
      return (
        <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-destructive/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-destructive">
          <AlertTriangle size={9} aria-hidden="true" />
          Error
        </span>
      )
    case "unavailable":
    default:
      return (
        <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
          <HelpCircle size={9} aria-hidden="true" />
          Offline
        </span>
      )
  }
}

function ReadingTile({
  reading,
  isReady,
  isLoading,
}: {
  reading: TelemetryReading
  isReady: boolean
  isLoading: boolean
}) {
  const Icon = READING_ICON[reading.key]
  const range = formatRange(
    reading.target_min,
    reading.target_max,
    reading.unit,
  )

  // Status → ring color. Neutral border when we don't have data —
  // we don't want a grid of red tiles just because sensors are
  // offline; that's alarm fatigue.
  const ringClass = (() => {
    if (!isReady || reading.value == null) return "border-border"
    switch (reading.status) {
      case "normal":
        return "border-success/40"
      case "warning":
        return "border-accent/60"
      case "critical":
        return "border-destructive/60"
      default:
        return "border-border"
    }
  })()

  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-lg border bg-background/40 px-2.5 py-2",
        ringClass,
      )}
    >
      <div className="flex items-center gap-1.5">
        <Icon
          size={11}
          className="flex-shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <span className="truncate text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          {reading.label}
        </span>
      </div>
      <div className="flex items-baseline gap-1">
        {isLoading ? (
          <span className="h-5 w-12 animate-pulse rounded bg-muted" />
        ) : (
          <>
            <span
              className={cn(
                "text-lg font-semibold tabular-nums leading-none",
                reading.value == null ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {formatValue(reading)}
            </span>
            <span className="text-[10px] text-muted-foreground">
              {reading.unit}
            </span>
          </>
        )}
      </div>
      {range && (
        <p className="text-[9px] leading-tight text-muted-foreground">
          Target {range}
        </p>
      )}
    </div>
  )
}

function FooterStripe({
  state,
}: {
  state: ReturnType<typeof useCustomerTelemetry>
}) {
  // A per-state helper strip under the grid that explains what the
  // user is looking at. Every state gets a line so the panel is
  // never ambiguous.
  if (state.status === "ready") {
    const { as_of, source } = state.snapshot
    const when = as_of
      ? new Date(as_of).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        })
      : null
    return (
      <p className="mt-3 text-[10px] text-muted-foreground">
        {source ? (
          <span className="capitalize">{source}</span>
        ) : (
          <span>Mirror</span>
        )}
        {when ? ` · Updated ${when}` : ""}
      </p>
    )
  }

  if (state.status === "error") {
    return (
      <p className="mt-3 rounded-md bg-destructive/10 px-2.5 py-1.5 text-[10px] leading-relaxed text-destructive">
        {state.message}
      </p>
    )
  }

  if (state.status === "loading") {
    return (
      <p className="mt-3 text-[10px] text-muted-foreground">
        Fetching latest readings…
      </p>
    )
  }

  // unavailable — copy varies by reason so the tech knows whether
  // to call the office ("sensor is broken") or just carry on
  // ("feature not rolled out yet").
  const copy = (() => {
    switch (state.reason) {
      case "integration_pending":
        return "Sensor integration not yet connected. Readings will appear here once the Watchdog hardware is online for this customer."
      case "no_sensors_on_site":
        return "No sensors on site. Readings populate automatically after install."
      case "feature_disabled":
        return "Live telemetry is currently disabled for this environment."
      default:
        return "Readings unavailable."
    }
  })()

  return (
    <p className="mt-3 text-[10px] leading-relaxed text-muted-foreground">
      {copy}
    </p>
  )
}
