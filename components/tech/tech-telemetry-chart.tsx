"use client"

/**
 * Phase 7.5 — Live telemetry chart.
 *
 * Renders a compact multi-line chart of the rolling telemetry
 * history buffer. Pairs with the tile grid in
 * <TechTelemetryPanel /> — the grid shows "now", the chart shows
 * "where it's been going". Both read the same state returned by
 * useCustomerTelemetry; the hook is the single source of truth.
 *
 * Design choices:
 *   - Two axes (left: temperatures in °F, right: RH + static
 *     pressure) because mixing three unit scales on one axis
 *     produces a flat, unreadable chart.
 *   - Temperatures are the primary read — rendered thicker and on
 *     the left axis, which is where the eye lands first.
 *   - A per-line toggle lets a tech isolate a single channel when
 *     something looks off (e.g. hide everything except delta T to
 *     confirm a refrigerant issue).
 *   - The time axis uses HH:MM labels only; seconds are hidden so
 *     tick density stays readable at 40 points.
 *
 * Accessibility:
 *   - aria-label announces the chart purpose.
 *   - The toggle row below the chart uses proper checkbox
 *     semantics so a screen-reader tech can still hear "delta T
 *     visible" / "hidden" while keeping visual parity.
 */

import { useMemo, useState } from "react"
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

import type {
  TelemetryReadingKey,
  TelemetrySnapshot,
} from "@/lib/tech/telemetry-types"
import { READING_METADATA } from "@/lib/tech/telemetry-types"
import { cn } from "@/lib/utils"

// ---------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------

// Computed colors (NOT CSS variables) so Recharts can use them —
// Recharts doesn't resolve `var(--foo)` at paint time. Picked from
// the existing Elevate palette so the chart inherits brand feel
// without introducing a 6th color.
const SERIES_COLOR: Record<TelemetryReadingKey, string> = {
  // Primary temperatures — indoor = brand primary, supply/return
  // shifted to differentiate the trio. Delta T is the accent so it
  // pops when a tech is actively chasing it.
  indoor_temp: "#0ea5e9", // primary sky
  supply_temp: "#1e40af", // deep indigo
  return_temp: "#64748b", // slate
  delta_t: "#f59e0b", // accent amber
  // Secondary axis: humidity + pressure. Neutral-ish tones so they
  // read as "context" rather than a third primary line.
  indoor_humidity: "#10b981", // elevate green
  static_pressure: "#6b7280", // cool gray
}

// Left-axis channels (°F). Right-axis channels are every key NOT
// in this set.
const LEFT_AXIS_KEYS: Set<TelemetryReadingKey> = new Set([
  "indoor_temp",
  "supply_temp",
  "return_temp",
  "delta_t",
])

// Order drives legend + line rendering order. Matches the grid's
// READING_DISPLAY_ORDER so a tech's muscle memory lines up.
const SERIES_ORDER: TelemetryReadingKey[] = [
  "indoor_temp",
  "supply_temp",
  "return_temp",
  "delta_t",
  "indoor_humidity",
  "static_pressure",
]

// ---------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------

export function TechTelemetryChart({
  history,
}: {
  /**
   * Rolling snapshot buffer, oldest → newest, as returned by
   * useCustomerTelemetry's `ready` state. The chart gracefully
   * handles length=1 (single point renders as a dot on each line
   * with an explanatory overlay).
   */
  history: TelemetrySnapshot[]
}) {
  // Track per-series visibility. Default every line on; tech can
  // toggle off individually. Using a Set keeps the membership check
  // O(1) inside the render loop.
  const [hiddenKeys, setHiddenKeys] = useState<Set<TelemetryReadingKey>>(
    () => new Set(),
  )

  // Flatten history into a Recharts-friendly row shape: one row per
  // timestamp, one column per channel. Memoized because Recharts
  // re-derives its internals on every data-reference change.
  const data = useMemo(() => {
    return history.map((snap) => {
      const t = snap.as_of ? new Date(snap.as_of).getTime() : Date.now()
      const row: Record<string, number | null | string> = {
        t,
        label: new Date(t).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      }
      for (const r of snap.readings) {
        row[r.key] = r.value
      }
      return row
    })
  }, [history])

  if (history.length < 2) {
    // Single snapshot — nothing to draw a line between yet.
    return (
      <div className="rounded-lg border border-dashed border-border bg-background/40 px-3 py-4 text-center">
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Collecting readings… chart appears once a second data point
          arrives.
        </p>
      </div>
    )
  }

  const toggleKey = (key: TelemetryReadingKey) => {
    setHiddenKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  return (
    <div
      className="flex flex-col gap-2"
      role="group"
      aria-label="System telemetry trend chart"
    >
      <div className="h-[180px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 6, right: 8, bottom: 0, left: -16 }}
          >
            <CartesianGrid
              strokeDasharray="2 3"
              stroke="currentColor"
              className="text-border"
              vertical={false}
            />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 10, fill: "currentColor" }}
              className="text-muted-foreground"
              stroke="currentColor"
              minTickGap={24}
              interval="preserveStartEnd"
            />
            <YAxis
              yAxisId="left"
              tick={{ fontSize: 10, fill: "currentColor" }}
              className="text-muted-foreground"
              stroke="currentColor"
              width={32}
              domain={["auto", "auto"]}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={{ fontSize: 10, fill: "currentColor" }}
              className="text-muted-foreground"
              stroke="currentColor"
              width={32}
              domain={["auto", "auto"]}
            />
            <Tooltip content={<TelemetryTooltip />} />

            {/*
              Target-window reference lines for indoor temp only.
              We keep this narrow — piling on reference bands for
              every channel turns the chart into noise. Indoor temp
              is the "does the house feel right?" anchor.
            */}
            {READING_METADATA.indoor_temp.target_min != null && (
              <ReferenceLine
                y={READING_METADATA.indoor_temp.target_min}
                yAxisId="left"
                stroke={SERIES_COLOR.indoor_temp}
                strokeOpacity={0.25}
                strokeDasharray="4 4"
              />
            )}
            {READING_METADATA.indoor_temp.target_max != null && (
              <ReferenceLine
                y={READING_METADATA.indoor_temp.target_max}
                yAxisId="left"
                stroke={SERIES_COLOR.indoor_temp}
                strokeOpacity={0.25}
                strokeDasharray="4 4"
              />
            )}

            {SERIES_ORDER.map((key) => {
              if (hiddenKeys.has(key)) return null
              const isLeft = LEFT_AXIS_KEYS.has(key)
              return (
                <Line
                  key={key}
                  yAxisId={isLeft ? "left" : "right"}
                  type="monotone"
                  dataKey={key}
                  name={READING_METADATA[key].label}
                  stroke={SERIES_COLOR[key]}
                  strokeWidth={isLeft && key === "indoor_temp" ? 2 : 1.5}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
              )
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/*
        Legend / visibility toggles. Rendered as buttons so it works
        on touch without the flaky hover-to-highlight UX of Recharts'
        built-in legend.
      */}
      <fieldset className="flex flex-wrap items-center gap-1.5">
        <legend className="sr-only">Toggle telemetry channels</legend>
        {SERIES_ORDER.map((key) => {
          const hidden = hiddenKeys.has(key)
          const meta = READING_METADATA[key]
          const axis = LEFT_AXIS_KEYS.has(key) ? "°F" : meta.unit
          return (
            <button
              key={key}
              type="button"
              role="checkbox"
              aria-checked={!hidden}
              onClick={() => toggleKey(key)}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition",
                hidden
                  ? "border-border bg-muted text-muted-foreground line-through opacity-60"
                  : "border-border bg-background/60 text-foreground",
              )}
            >
              <span
                aria-hidden="true"
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: SERIES_COLOR[key] }}
              />
              <span>{meta.label}</span>
              <span className="text-muted-foreground">({axis})</span>
            </button>
          )
        })}
      </fieldset>
    </div>
  )
}

// ---------------------------------------------------------------------
// Tooltip
// ---------------------------------------------------------------------

type RechartsTooltipPayload = {
  name?: string
  value?: number
  color?: string
  dataKey?: string
}

function TelemetryTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean
  payload?: RechartsTooltipPayload[]
  label?: string
}) {
  if (!active || !payload || payload.length === 0) return null
  return (
    <div className="rounded-md border border-border bg-card/95 px-2.5 py-1.5 shadow-sm backdrop-blur">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {payload.map((p, i) => {
          const key = p.dataKey as TelemetryReadingKey | undefined
          const meta = key ? READING_METADATA[key] : null
          return (
            <li
              key={`${p.dataKey}-${i}`}
              className="flex items-center gap-1.5 text-[11px]"
            >
              <span
                aria-hidden="true"
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: p.color }}
              />
              <span className="text-muted-foreground">{p.name}</span>
              <span className="ml-auto tabular-nums font-semibold text-foreground">
                {p.value == null
                  ? "—"
                  : meta?.unit === "in. w.c."
                    ? p.value.toFixed(2)
                    : Math.round(p.value)}{" "}
                {meta?.unit}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
