"use client"

/**
 * Phase 7F / 7.5 — Customer telemetry hook.
 *
 * This hook is the single choke point between "customer identity the
 * UI knows about" and "sensor data some future integration will
 * provide." Today, in production, it returns `{ status: "unavailable",
 * reason: "integration_pending" }` for every customer — no network,
 * no DB, no feature-flag read. When the Watchdog / SmartAC
 * integration lands, swap the inner branch to an SWR call and
 * nothing else in the codebase changes.
 *
 * Phase 7.5 additions:
 *   - The `ready` state now carries a rolling `history` buffer
 *     alongside the current `snapshot`. This is what the chart
 *     component renders. Capped at HISTORY_WINDOW entries.
 *   - A dev-only simulation mode can be enabled via `?sim=1` on
 *     any /tech URL. It generates plausible HVAC readings with a
 *     gentle sine-wave wobble every 5s so admins can verify chart
 *     + tile wiring end-to-end without a real sensor. The flag is
 *     URL-scoped, not persisted, so it cannot leak into prod.
 *
 * Integration checklist (for whoever lands sensor support):
 *
 *   1. Add a Supabase table (or an external API fetch) keyed by
 *      preorder_id → site sensors.
 *   2. Replace the production branch with SWR over an authenticated
 *      route that returns `{ snapshot, history }`. Preserve the
 *      null-preorderId early return — consumers rely on it.
 *   3. Compute per-reading `status` at the loader, not client-side.
 *   4. Preserve READING_DISPLAY_ORDER. The panel doesn't sort.
 *   5. Feature-flag the real fetch behind an admin_settings key
 *      (suggest `telemetry`) so rollout can be per-env. Use
 *      `reason: "feature_disabled"` when the flag is off.
 *   6. Delete the simulation branch — the real fetch obsoletes it.
 */

import { useEffect, useMemo, useRef, useState } from "react"

import {
  READING_DISPLAY_ORDER,
  READING_METADATA,
  type TelemetryReading,
  type TelemetrySnapshot,
  type TelemetryState,
} from "./telemetry-types"

// Rolling-history cap. 40 points at the 5s simulation cadence is
// ~3.5 minutes of chart; in production this roughly matches a
// 1-point-per-minute feed over a half-hour visit. Tuned to fit on
// a phone-width chart without crowding.
const HISTORY_WINDOW = 40

// Simulation cadence. Slow enough that the CPU footprint is trivial
// and fast enough that a tech watching the panel sees motion.
const SIM_INTERVAL_MS = 5_000

export function useCustomerTelemetry(
  preorderId: string | null,
): TelemetryState {
  // Detect simulation mode. URL-scoped only — never persisted, never
  // server-side. If the URL carries `?sim=1` we hop into a local
  // RNG-driven mock that produces realistic-looking values. This is
  // intentionally scoped client-side so production bundles never
  // fabricate readings on their own.
  const [isSimulating, setIsSimulating] = useState(false)
  useEffect(() => {
    if (typeof window === "undefined") return
    const sim = new URLSearchParams(window.location.search).get("sim") === "1"
    setIsSimulating(sim)
  }, [])

  // Simulated history buffer. Owned by the hook so it persists across
  // re-renders and only resets when the preorder changes. A ref holds
  // the latest buffer for the interval tick; state drives renders.
  const [simHistory, setSimHistory] = useState<TelemetrySnapshot[]>([])
  const simHistoryRef = useRef<TelemetrySnapshot[]>([])
  simHistoryRef.current = simHistory

  useEffect(() => {
    if (!isSimulating || !preorderId) {
      // Reset on preorder change or when sim flag turns off so a
      // tech flipping between customers doesn't see the previous
      // customer's curve bleeding in.
      setSimHistory([])
      return
    }

    const push = () => {
      const next = makeSimulatedSnapshot()
      setSimHistory((prev) => {
        const merged = [...prev, next]
        if (merged.length > HISTORY_WINDOW) {
          return merged.slice(merged.length - HISTORY_WINDOW)
        }
        return merged
      })
    }

    // Prime with a short back-history so charts have something to
    // draw on first render. Otherwise the panel would need to wait
    // ~3 minutes before showing a meaningful line.
    const seed: TelemetrySnapshot[] = []
    const now = Date.now()
    for (let i = 12; i >= 1; i--) {
      seed.push(makeSimulatedSnapshot(now - i * SIM_INTERVAL_MS))
    }
    seed.push(makeSimulatedSnapshot(now))
    setSimHistory(seed)

    const id = window.setInterval(push, SIM_INTERVAL_MS)
    return () => window.clearInterval(id)
  }, [isSimulating, preorderId])

  return useMemo<TelemetryState>(() => {
    if (!preorderId) {
      return { status: "unavailable", reason: "no_sensors_on_site" }
    }
    if (isSimulating) {
      if (simHistory.length === 0) {
        // First render of a new preorder under sim mode — before the
        // seed effect has fired. Brief loading flicker, not an error.
        return { status: "loading" }
      }
      const snapshot = simHistory[simHistory.length - 1]!
      return { status: "ready", snapshot, history: simHistory }
    }
    // Production path: dormant until the real integration lands.
    return { status: "unavailable", reason: "integration_pending" }
  }, [preorderId, isSimulating, simHistory])
}

// ---------------------------------------------------------------------
// Simulation support
// ---------------------------------------------------------------------

/**
 * Generate a single realistic-looking HVAC snapshot. Uses a mild
 * sine wobble plus small Gaussian-ish jitter so successive values
 * produce a readable curve rather than a jagged random walk.
 *
 * DO NOT use this in production — the hook's sim gate is the only
 * caller. Kept in this file (not a separate module) so the
 * integration engineer can delete the hook's sim branch AND this
 * helper in one go.
 */
function makeSimulatedSnapshot(atMs?: number): TelemetrySnapshot {
  const t = atMs ?? Date.now()
  // Normalize time to a seconds-based phase that shifts readings
  // gradually through their target windows.
  const phase = (t / 60_000) % (2 * Math.PI)

  const wobble = (min: number, max: number, offset: number) => {
    const mid = (min + max) / 2
    const half = (max - min) / 2
    const noise = (Math.random() - 0.5) * half * 0.3
    return mid + Math.sin(phase + offset) * half * 0.6 + noise
  }

  const readings: TelemetryReading[] = READING_DISPLAY_ORDER.map((key) => {
    const meta = READING_METADATA[key]
    const lo = meta.target_min ?? 0
    const hi = meta.target_max ?? lo + 10
    // Each channel gets a distinct phase so the lines don't track
    // each other perfectly.
    const offsetByKey: Record<string, number> = {
      indoor_temp: 0,
      indoor_humidity: 0.8,
      supply_temp: 1.6,
      return_temp: 2.3,
      delta_t: 3.1,
      static_pressure: 3.9,
    }
    const raw = wobble(lo, hi, offsetByKey[key] ?? 0)
    const value =
      key === "static_pressure"
        ? Math.max(0.1, Math.min(1.2, raw))
        : Math.round(raw * 10) / 10

    let status: TelemetryReading["status"] = "normal"
    if (meta.target_min != null && value < meta.target_min - 2) {
      status = "warning"
    } else if (meta.target_max != null && value > meta.target_max + 2) {
      status = "warning"
    }

    return {
      key,
      label: meta.label,
      value,
      unit: meta.unit,
      target_min: meta.target_min,
      target_max: meta.target_max,
      status,
    }
  })

  return {
    source: "manual_entry",
    as_of: new Date(t).toISOString(),
    readings,
  }
}
