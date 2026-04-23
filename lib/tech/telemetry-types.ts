/**
 * Phase 7F — Telemetry data contract.
 *
 * These types are the *stable seam* for the future Watchdog / SmartAC
 * (or equivalent) sensor integration. Nothing ships a real reading
 * today — the hook in lib/tech/use-customer-telemetry.ts returns a
 * single canonical "unavailable" state — but every component that
 * displays telemetry is already wired against this shape so the
 * integration lands as a hook swap, not a UI refactor.
 *
 * Ground rules for future edits:
 *   - Adding a new reading key: append to `TelemetryReadingKey` and
 *     add its label/unit/thresholds to `READING_METADATA` below.
 *     Every consumer that renders readings iterates the snapshot's
 *     `readings` array, so new keys surface automatically.
 *   - Renaming an existing key is a breaking change — do not do it.
 *     If a sensor renames a field, map it at the hook boundary.
 *   - Thresholds (`target_min` / `target_max`) are the values the
 *     quick-reference card already teaches techs (see
 *     components/tech/tech-quick-reference-card.tsx). Keep them
 *     aligned or the card and the panel will disagree.
 *
 * NOTHING in this module queries a database. The queue-writeback
 * concurrency gate, audit feed, and RLS posture are all irrelevant
 * here — this is pure client-side presentation until an integration
 * lands.
 */

// ---------------------------------------------------------------------
// Reading keys
// ---------------------------------------------------------------------

/**
 * The canonical set of readings the panel knows how to render. Chosen
 * to line up with the clinical thresholds on the quick-reference card
 * so a tech sees a direct, visual answer to "is this normal?"
 *
 * Deliberately narrow — six readings is the most a field tech can
 * absorb at a glance on a phone. If we expand, we split into
 * categories rather than pile more tiles on one grid.
 */
export type TelemetryReadingKey =
  | "indoor_temp"
  | "indoor_humidity"
  | "supply_temp"
  | "return_temp"
  | "delta_t"
  | "static_pressure"

export type TelemetryUnit = "°F" | "%" | "in. w.c."

/**
 * A single reading in a telemetry snapshot. `value` is nullable even
 * when the snapshot itself is `ready`: a sensor can be online and
 * reporting some channels while others are temporarily unavailable
 * (e.g. static pressure probe disconnected while the rest of the
 * cabinet is live).
 *
 * `status` is derived from value + thresholds at the hook layer, not
 * in the panel, so all consumers agree on what "warning" means.
 */
export type TelemetryReading = {
  key: TelemetryReadingKey
  label: string
  value: number | null
  unit: TelemetryUnit
  // Clinical target window. Either bound may be null when only one
  // side matters (e.g. static pressure has an upper flag but no
  // lower bound worth tracking in a residential context).
  target_min: number | null
  target_max: number | null
  // Pre-computed at the hook so everything that renders readings
  // (panel, future charts, future alert rollups) agrees on what's
  // healthy vs flagged. `unknown` is used when value is null.
  status: "normal" | "warning" | "critical" | "unknown"
}

/**
 * A point-in-time snapshot of every channel. Future charting code
 * will render an array of these over a rolling window, but 7F only
 * exposes the single most-recent snapshot.
 */
export type TelemetrySnapshot = {
  // Which integration produced this snapshot. Null is valid — if we
  // ever surface mirror-side synthesized readings, they'll arrive
  // with source=null. Today this is always null because nothing
  // emits snapshots.
  source: "watchdog" | "smartac" | "manual_entry" | null
  // ISO timestamp of the sensor reading. Null when the snapshot is
  // derived (e.g. averaged over a window) rather than pointwise.
  as_of: string | null
  readings: TelemetryReading[]
}

// ---------------------------------------------------------------------
// Hook state machine
// ---------------------------------------------------------------------

/**
 * The full state space exposed by useCustomerTelemetry. The panel
 * switches on this discriminated union so every status has a
 * dedicated empty/error/ready rendering.
 *
 *   - `unavailable` — no integration on this customer's system, or
 *     the feature flag is off globally. This is the steady-state
 *     today. `reason` lets the UI distinguish "site has no sensors"
 *     from "integration pending" so the empty-state copy can adapt.
 *   - `loading`     — the hook is fetching. Skeleton tiles.
 *   - `ready`       — we have a snapshot to render.
 *   - `error`       — network / parse / permission failure. Banner
 *     with a retry affordance.
 */
export type TelemetryState =
  | {
      status: "unavailable"
      reason: "integration_pending" | "no_sensors_on_site" | "feature_disabled"
    }
  | { status: "loading" }
  | {
      status: "ready"
      snapshot: TelemetrySnapshot
      /**
       * Phase 7.5 — rolling history buffer for chart rendering.
       *
       * The most-recent entry equals `snapshot` (so charts and the
       * tile grid never disagree on "now"). Older entries extend
       * backward in time, ordered oldest → newest. Capped by the
       * hook at a fixed length (see HISTORY_WINDOW) so the buffer
       * can't grow unbounded across a long field shift.
       *
       * Consumers MUST tolerate a history of length 1 — that's the
       * state the instant a sensor comes online. Charts should
       * render their "not enough data" empty state until there are
       * at least 2 points.
       */
      history: TelemetrySnapshot[]
    }
  | { status: "error"; message: string }

// ---------------------------------------------------------------------
// Reading metadata
// ---------------------------------------------------------------------

/**
 * Static per-key metadata used by the panel to render skeleton tiles
 * even when there's no snapshot. When an integration goes live, the
 * hook returns snapshots that carry this same metadata inline — the
 * panel prefers the snapshot copy over this default table (so a
 * sensor can override the display label for its vendor-specific
 * reading, e.g. "Return DB" vs "Return Temp").
 *
 * Thresholds are chosen to match the quick-reference card:
 *   - Delta T 18–22 °F (A/C pulldown)
 *   - Supply temp 55–60 °F
 *   - Static pressure ≤ 0.5 in. w.c. (flag at 0.8)
 *
 * The humidity bounds (30–60 %) reflect the EPA indoor-air comfort
 * range; outside this window is "warning" not "critical" because
 * humans tolerate broader swings than HVAC equipment does.
 */
export const READING_METADATA: Record<
  TelemetryReadingKey,
  {
    label: string
    unit: TelemetryUnit
    target_min: number | null
    target_max: number | null
  }
> = {
  indoor_temp: {
    label: "Indoor Temp",
    unit: "°F",
    target_min: 68,
    target_max: 76,
  },
  indoor_humidity: {
    label: "Indoor RH",
    unit: "%",
    target_min: 30,
    target_max: 60,
  },
  supply_temp: {
    label: "Supply Temp",
    unit: "°F",
    target_min: 55,
    target_max: 60,
  },
  return_temp: {
    label: "Return Temp",
    unit: "°F",
    target_min: 72,
    target_max: 80,
  },
  delta_t: {
    label: "Delta T",
    unit: "°F",
    target_min: 18,
    target_max: 22,
  },
  static_pressure: {
    label: "Static Pressure",
    unit: "in. w.c.",
    target_min: null,
    target_max: 0.5,
  },
}

/**
 * Deterministic display order. The panel renders tiles in this
 * order regardless of what the snapshot returns, so a partial
 * snapshot (say, only three readings came through) still lays out
 * predictably with skeletons in the missing slots.
 */
export const READING_DISPLAY_ORDER: TelemetryReadingKey[] = [
  "indoor_temp",
  "indoor_humidity",
  "supply_temp",
  "return_temp",
  "delta_t",
  "static_pressure",
]
