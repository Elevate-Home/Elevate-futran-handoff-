"use client"

/**
 * Phase 7D — Customer Health Profile Editor
 *
 * Dialog surface for creating/updating the EHA-private health
 * profile attached to a matched customer's preorder_id. Opens from
 * the Overview tab of the Matched Customer Drawer.
 *
 * Design contract:
 *   - template picker first (7 tiles) — a CSR who picks "COPD"
 *     should be good to save immediately without touching any
 *     other field.
 *   - tiles pre-populate defaults; user edits override them.
 *   - PHI reminder banner is always visible, not collapsible.
 *   - the "custom" tile clears everything to empty fields.
 *   - conditions are tag-input (type + Enter / comma), never raw JSON.
 *   - sensitivities are checkbox chips drawn from a canonical list
 *     plus a free-text "add custom sensitivity" input.
 *   - number inputs are constrained AND clamped server-side.
 *
 * Accessibility:
 *   - role="dialog" aria-modal="true", Escape closes.
 *   - first focusable element after open is the close button (same
 *     pattern as MatchedCustomerDetailDrawer).
 *   - every label is explicit <label htmlFor=...>.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react"
import {
  X,
  AlertTriangle,
  Loader2,
  Check,
  Plus,
  Trash2,
  Heart,
  ShieldAlert,
} from "lucide-react"

import {
  upsertCustomerHealthProfile,
  type HealthProfileUpsertInput,
} from "@/app/actions/admin-health-profiles"
import type { MatchedCustomerHealthProfile } from "@/lib/admin/matched-customer-types"
import {
  HEALTH_TEMPLATES,
  HEALTH_TEMPLATE_DISPLAY_ORDER,
  type HealthTemplateKey,
} from "@/lib/health-profile-templates"

// Canonical sensitivity tags the editor surfaces as one-click
// checkboxes. Users can still type custom ones via the free-text
// input below the checkbox grid. Order optimized for household
// relevance, not alphabetical.
const COMMON_SENSITIVITIES = [
  "dust",
  "pollen",
  "mold",
  "pet_dander",
  "dust_mites",
  "smoke",
  "fragrance",
  "perfume",
  "cleaning_chemicals",
  "off_gassing",
  "paint",
  "adhesives",
  "strong_odors",
  "cold_air",
  "temperature_swings",
  "humidity_extremes",
  "noise",
  "loud_noise",
] as const

type Condition = { label: string; severity: string | null }

type EditorState = {
  templateKey: HealthTemplateKey | null
  conditions: Condition[]
  sensitivities: string[]
  preferredHumidityMin: number | null
  preferredHumidityMax: number | null
  preferredTempMin: number | null
  preferredTempMax: number | null
  airQualityThreshold: number | null
  notes: string
}

function emptyState(): EditorState {
  return {
    templateKey: null,
    conditions: [],
    sensitivities: [],
    preferredHumidityMin: null,
    preferredHumidityMax: null,
    preferredTempMin: null,
    preferredTempMax: null,
    airQualityThreshold: null,
    notes: "",
  }
}

function stateFromExisting(
  existing: MatchedCustomerHealthProfile | null,
): EditorState {
  if (!existing) return emptyState()
  return {
    templateKey: (existing.template_key as HealthTemplateKey | null) ?? null,
    conditions: existing.conditions
      .map((c) => ({
        label: (c.label ?? "").trim(),
        severity: c.severity ?? null,
      }))
      .filter((c) => c.label.length > 0),
    sensitivities: existing.sensitivities,
    preferredHumidityMin: existing.preferred_humidity_min,
    preferredHumidityMax: existing.preferred_humidity_max,
    preferredTempMin: existing.preferred_temp_min,
    preferredTempMax: existing.preferred_temp_max,
    airQualityThreshold: existing.air_quality_threshold,
    notes: existing.notes ?? "",
  }
}

function stateFromTemplate(key: HealthTemplateKey): EditorState {
  const t = HEALTH_TEMPLATES[key]
  return {
    templateKey: key,
    conditions: t.conditions.map((c) => ({
      label: String(c.kind).replace(/_/g, " "),
      severity: null,
    })),
    sensitivities: [...t.sensitivities],
    preferredHumidityMin: t.preferred_humidity_min,
    preferredHumidityMax: t.preferred_humidity_max,
    preferredTempMin: t.preferred_temp_min,
    preferredTempMax: t.preferred_temp_max,
    airQualityThreshold: t.air_quality_threshold,
    notes: t.notes,
  }
}

// ---------------------------------------------------------------------

export function CustomerHealthProfileEditor({
  preorderId,
  existing,
  onClose,
  onSaved,
}: {
  preorderId: string
  existing: MatchedCustomerHealthProfile | null
  onClose: () => void
  onSaved: () => void
}) {
  const [state, setState] = useState<EditorState>(() =>
    stateFromExisting(existing),
  )
  const [newCondition, setNewCondition] = useState("")
  const [customSensitivity, setCustomSensitivity] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState(false)
  const [pending, startTransition] = useTransition()
  const closeBtnRef = useRef<HTMLButtonElement | null>(null)

  // Escape closes; focus close button on open.
  useEffect(() => {
    closeBtnRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  // Detect dirty state for "Unsaved changes" affordance.
  const initial = useMemo(() => stateFromExisting(existing), [existing])
  const dirty = useMemo(
    () => JSON.stringify(initial) !== JSON.stringify(state),
    [initial, state],
  )

  const pickTemplate = useCallback((key: HealthTemplateKey) => {
    // Explicit reset: picking a preset always overwrites the form.
    // The 'custom' preset resets to a blank slate.
    setState(stateFromTemplate(key))
  }, [])

  const toggleSensitivity = useCallback((tag: string) => {
    setState((s) => {
      const has = s.sensitivities.includes(tag)
      return {
        ...s,
        sensitivities: has
          ? s.sensitivities.filter((t) => t !== tag)
          : [...s.sensitivities, tag],
      }
    })
  }, [])

  const addCustomSensitivity = useCallback(() => {
    const v = customSensitivity.trim().toLowerCase().replace(/\s+/g, "_")
    if (!v) return
    setState((s) => {
      if (s.sensitivities.includes(v)) return s
      return { ...s, sensitivities: [...s.sensitivities, v] }
    })
    setCustomSensitivity("")
  }, [customSensitivity])

  const addCondition = useCallback(() => {
    const label = newCondition.trim()
    if (!label) return
    setState((s) => {
      if (
        s.conditions.some(
          (c) => c.label.toLowerCase() === label.toLowerCase(),
        )
      ) {
        return s
      }
      return {
        ...s,
        conditions: [...s.conditions, { label, severity: null }],
      }
    })
    setNewCondition("")
  }, [newCondition])

  const removeCondition = useCallback((label: string) => {
    setState((s) => ({
      ...s,
      conditions: s.conditions.filter((c) => c.label !== label),
    }))
  }, [])

  const onSave = useCallback(() => {
    const payload: HealthProfileUpsertInput = {
      preorderId,
      templateKey: state.templateKey,
      conditions: state.conditions,
      sensitivities: state.sensitivities,
      preferredHumidityMin: state.preferredHumidityMin,
      preferredHumidityMax: state.preferredHumidityMax,
      preferredTempMin: state.preferredTempMin,
      preferredTempMax: state.preferredTempMax,
      airQualityThreshold: state.airQualityThreshold,
      notes: state.notes.trim() === "" ? null : state.notes,
    }
    startTransition(async () => {
      setError(null)
      setOk(false)
      const res = await upsertCustomerHealthProfile(payload)
      if (!res.success) {
        setError(res.error)
        return
      }
      setOk(true)
      onSaved()
      // Brief confirmation before closing so the user sees the save
      // landed (especially helpful on slow networks where they might
      // otherwise wonder if the click registered).
      window.setTimeout(() => onClose(), 600)
    })
  }, [preorderId, state, onSaved, onClose])

  // -------------------------------------------------------------------

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit customer health profile"
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label="Close editor"
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />

      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <div className="flex items-center gap-2">
            <Heart size={14} className="text-[var(--elevate-yellow,#fbbf24)]" />
            <h2 className="text-sm font-semibold text-foreground">
              {existing ? "Edit health profile" : "New health profile"}
            </h2>
            {dirty && (
              <span className="rounded border border-yellow-500/40 bg-yellow-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-yellow-400">
                Unsaved
              </span>
            )}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close editor"
            className="rounded-lg border border-border bg-background p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <X size={14} />
          </button>
        </div>

        {/* PHI banner — always visible */}
        <div className="flex items-start gap-2 border-b border-border bg-yellow-500/5 px-5 py-2.5">
          <ShieldAlert
            size={14}
            className="mt-0.5 flex-shrink-0 text-yellow-400"
          />
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Health data stays in EHA. It is{" "}
            <span className="font-semibold text-foreground">
              never pushed to Housecall Pro
            </span>{" "}
            and never appears in the audit log as raw text — only the
            field names you change are recorded.
          </p>
        </div>

        {/* Scroll body */}
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
          {/* Template picker */}
          <section>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Template
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {HEALTH_TEMPLATE_DISPLAY_ORDER.map((key) => {
                const t = HEALTH_TEMPLATES[key]
                const active = state.templateKey === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => pickTemplate(key)}
                    className={`flex flex-col gap-0.5 rounded-lg border px-3 py-2 text-left transition ${
                      active
                        ? "border-[var(--elevate-yellow,#fbbf24)] bg-[var(--elevate-yellow,#fbbf24)]/10"
                        : "border-border bg-background hover:bg-muted"
                    }`}
                  >
                    <span
                      className={`text-[12px] font-semibold ${
                        active ? "text-foreground" : "text-foreground"
                      }`}
                    >
                      {t.label}
                    </span>
                    <span className="line-clamp-2 text-[10px] leading-snug text-muted-foreground">
                      {t.description}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          {/* Conditions */}
          <section>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Conditions
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {state.conditions.length === 0 && (
                <span className="text-[11px] text-muted-foreground">
                  No conditions recorded.
                </span>
              )}
              {state.conditions.map((c) => (
                <span
                  key={c.label}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1 text-[11px] text-foreground"
                >
                  <span className="font-semibold capitalize">{c.label}</span>
                  {c.severity && (
                    <span className="text-muted-foreground">
                      ({c.severity})
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeCondition(c.label)}
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={`Remove ${c.label}`}
                  >
                    <Trash2 size={10} />
                  </button>
                </span>
              ))}
            </div>
            <div className="mt-2 flex gap-1.5">
              <input
                type="text"
                value={newCondition}
                onChange={(e) => setNewCondition(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault()
                    addCondition()
                  }
                }}
                placeholder="Add condition (press Enter)…"
                aria-label="Add condition"
                className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-[var(--elevate-yellow,#fbbf24)] focus:outline-none"
              />
              <button
                type="button"
                onClick={addCondition}
                disabled={newCondition.trim() === ""}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-[11px] font-semibold text-foreground transition hover:bg-muted disabled:opacity-50"
              >
                <Plus size={11} /> Add
              </button>
            </div>
          </section>

          {/* Sensitivities */}
          <section>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Sensitivities
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_SENSITIVITIES.map((tag) => {
                const active = state.sensitivities.includes(tag)
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleSensitivity(tag)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider transition ${
                      active
                        ? "border-[var(--elevate-yellow,#fbbf24)] bg-[var(--elevate-yellow,#fbbf24)]/10 text-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {active && <Check size={9} />}
                    {tag.replace(/_/g, " ")}
                  </button>
                )
              })}
              {state.sensitivities
                .filter(
                  (t) => !COMMON_SENSITIVITIES.includes(t as never),
                )
                .map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--elevate-yellow,#fbbf24)] bg-[var(--elevate-yellow,#fbbf24)]/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-foreground"
                  >
                    {tag.replace(/_/g, " ")}
                    <button
                      type="button"
                      onClick={() => toggleSensitivity(tag)}
                      aria-label={`Remove ${tag}`}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <X size={9} />
                    </button>
                  </span>
                ))}
            </div>
            <div className="mt-2 flex gap-1.5">
              <input
                type="text"
                value={customSensitivity}
                onChange={(e) => setCustomSensitivity(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault()
                    addCustomSensitivity()
                  }
                }}
                placeholder="Add custom sensitivity…"
                aria-label="Add custom sensitivity"
                className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-[var(--elevate-yellow,#fbbf24)] focus:outline-none"
              />
              <button
                type="button"
                onClick={addCustomSensitivity}
                disabled={customSensitivity.trim() === ""}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-[11px] font-semibold text-foreground transition hover:bg-muted disabled:opacity-50"
              >
                <Plus size={11} /> Add
              </button>
            </div>
          </section>

          {/* Thresholds */}
          <section>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Preferred thresholds
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <NumField
                label="Humidity min (%)"
                value={state.preferredHumidityMin}
                min={0}
                max={100}
                onChange={(v) =>
                  setState((s) => ({ ...s, preferredHumidityMin: v }))
                }
              />
              <NumField
                label="Humidity max (%)"
                value={state.preferredHumidityMax}
                min={0}
                max={100}
                onChange={(v) =>
                  setState((s) => ({ ...s, preferredHumidityMax: v }))
                }
              />
              <NumField
                label="AQI threshold"
                value={state.airQualityThreshold}
                min={0}
                max={500}
                onChange={(v) =>
                  setState((s) => ({ ...s, airQualityThreshold: v }))
                }
              />
              <NumField
                label="Temp min (°F)"
                value={state.preferredTempMin}
                min={40}
                max={110}
                onChange={(v) =>
                  setState((s) => ({ ...s, preferredTempMin: v }))
                }
              />
              <NumField
                label="Temp max (°F)"
                value={state.preferredTempMax}
                min={40}
                max={110}
                onChange={(v) =>
                  setState((s) => ({ ...s, preferredTempMax: v }))
                }
              />
            </div>
          </section>

          {/* Notes */}
          <section>
            <label
              htmlFor="health-notes"
              className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Tech-facing notes
            </label>
            <textarea
              id="health-notes"
              value={state.notes}
              onChange={(e) =>
                setState((s) => ({ ...s, notes: e.target.value.slice(0, 8000) }))
              }
              rows={5}
              placeholder="Pre-visit briefing paragraph the tech will read before arriving…"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-[var(--elevate-yellow,#fbbf24)] focus:outline-none"
            />
            <p className="mt-1 text-[10px] text-muted-foreground">
              {state.notes.length}/8000
            </p>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-border bg-background/40 px-5 py-3">
          <div className="flex items-center gap-2 text-[11px]">
            {error && (
              <span className="inline-flex items-center gap-1 text-destructive">
                <AlertTriangle size={11} />
                {error}
              </span>
            )}
            {ok && !error && (
              <span className="inline-flex items-center gap-1 text-green-400">
                <Check size={11} />
                Saved
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border bg-background px-3 py-1.5 text-[11px] font-semibold text-foreground transition hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onSave}
              disabled={pending || !dirty}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--elevate-yellow,#fbbf24)] bg-[var(--elevate-yellow,#fbbf24)]/10 px-3 py-1.5 text-[11px] font-semibold text-[var(--elevate-yellow,#fbbf24)] transition hover:bg-[var(--elevate-yellow,#fbbf24)]/20 disabled:opacity-50"
            >
              {pending ? (
                <Loader2 size={11} className="animate-spin" />
              ) : (
                <Check size={11} />
              )}
              {existing ? "Save changes" : "Create profile"}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// NumField — empty string maps to null, clamps inline, respects min/max.
// Rendering numeric inputs as strings we control avoids the React
// "uncontrolled input" warning when value flips between null and number.
// ---------------------------------------------------------------------
function NumField({
  label,
  value,
  onChange,
  min,
  max,
}: {
  label: string
  value: number | null
  onChange: (v: number | null) => void
  min: number
  max: number
}) {
  const [text, setText] = useState(() =>
    value === null ? "" : String(value),
  )

  // Keep local text in sync when upstream value changes (e.g. after
  // a template pick replaces the whole state).
  useEffect(() => {
    setText(value === null ? "" : String(value))
  }, [value])

  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <input
        type="number"
        inputMode="numeric"
        value={text}
        min={min}
        max={max}
        onChange={(e) => {
          const raw = e.target.value
          setText(raw)
          if (raw === "") {
            onChange(null)
            return
          }
          const n = Number(raw)
          if (Number.isNaN(n)) return
          onChange(n)
        }}
        onBlur={() => {
          // Clamp on blur only — typing "9" on the way to "95" shouldn't
          // bounce the cursor while the user is mid-entry.
          if (value === null) return
          const clamped = Math.max(min, Math.min(max, value))
          if (clamped !== value) {
            onChange(clamped)
            setText(String(clamped))
          }
        }}
        className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-[var(--elevate-yellow,#fbbf24)] focus:outline-none"
      />
    </label>
  )
}
