/**
 * Customer health-profile presets — the six admin-pickable templates
 * referenced in scripts/030_customer_health_profiles.sql.
 *
 * These are NOT rows in a database table; they are the canonical
 * starting points the editor offers when a CSR (or Phase 7 tech)
 * creates a new customer_health_profiles row. The `template_key`
 * column on that table stores which preset was chosen so the UI
 * can render a "Template: COPD" chip and so downstream analytics
 * can group customers by base profile.
 *
 * The schema and every server-side consumer intentionally treat
 * `template_key` as free-form TEXT — the DB does not CHECK this
 * union. That lets future phases add new templates here without a
 * migration. The convention is:
 *
 *   - Six canonical presets: asthmatic, allergies,
 *     chemical_sensitive, copd, infant, elderly.
 *   - Plus 'custom' for a blank slate that the editor lets the CSR
 *     build from scratch without starting anywhere.
 *
 * PHI note: this file is a client-safe TS module. It carries NO
 * real customer data — only the preset skeletons. The actual
 * per-customer rows live in public.customer_health_profiles,
 * which is default-deny RLS (script 030) and never round-trips
 * into HCP via the writeback queue.
 */

/** Stable keys the editor surfaces as one-click presets. */
export const HEALTH_TEMPLATE_KEYS = [
  "asthmatic",
  "allergies",
  "chemical_sensitive",
  "copd",
  "infant",
  "elderly",
  "custom",
] as const

export type HealthTemplateKey = (typeof HEALTH_TEMPLATE_KEYS)[number]

/**
 * Structured-condition shape stored inside
 * customer_health_profiles.conditions (JSONB). The editor drives
 * the real schema; the field is intentionally loose so Phase 7
 * can enrich without a migration.
 */
export type HealthCondition = {
  kind: string
  // Free-form metadata — stage, oxygen use, onset, etc.
  [key: string]: unknown
}

/**
 * What a preset looks like. Every non-'custom' preset ships with
 * reasonable defaults that a tech or CSR can accept or tune per
 * household. The 'custom' preset is empty by design.
 */
export type HealthTemplate = {
  key: HealthTemplateKey
  label: string
  /** One-line description rendered next to the preset tile. */
  description: string
  /**
   * Conditions seeded when this preset is picked. Empty array for
   * presets that describe occupant type (infant, elderly) rather
   * than a named condition.
   */
  conditions: HealthCondition[]
  /** Environmental sensitivities seeded as text tags. */
  sensitivities: string[]
  preferred_humidity_min: number | null
  preferred_humidity_max: number | null
  preferred_temp_min: number | null
  preferred_temp_max: number | null
  /**
   * AQI threshold (0–500 scale). Visit briefing cards can flag the
   * outside AQI above this number as "arrive ready to minimize
   * outdoor air exchange during the visit."
   */
  air_quality_threshold: number | null
  /** Human-readable tech-facing briefing paragraph. */
  notes: string
}

// ---------------------------------------------------------------------------
// Presets
// ---------------------------------------------------------------------------
// The values below are the considered defaults discussed in the
// Phase 6.5 scope. They are intentionally conservative — an admin
// can widen or narrow thresholds in the editor. The comments explain
// WHY each number is what it is; techs reading the source later will
// thank you.

export const HEALTH_TEMPLATES: Record<HealthTemplateKey, HealthTemplate> = {
  asthmatic: {
    key: "asthmatic",
    label: "Asthmatic",
    description:
      "Households with one or more diagnosed asthma sufferers. Prioritizes dust-mite and mold control.",
    conditions: [{ kind: "asthma" }],
    sensitivities: [
      "dust",
      "mold",
      "pet_dander",
      "smoke",
      "cold_air",
      "strong_odors",
    ],
    // 40–50% is the sweet spot: high enough to keep airways moist,
    // low enough that dust mites and mold cannot proliferate.
    preferred_humidity_min: 40,
    preferred_humidity_max: 50,
    preferred_temp_min: 68,
    preferred_temp_max: 74,
    // AQI 50 is the upper edge of "Good" (US EPA). Treat anything
    // above as reason to tighten envelope + run HEPA.
    air_quality_threshold: 50,
    notes:
      "Use low-VOC cleaning agents on site. Prefer MERV 13+ filtration. Avoid blasting cold air directly at occupants during balance tests — cold air can trigger bronchospasm. Confirm whether rescue inhalers are accessible before any dust-raising work.",
  },

  allergies: {
    key: "allergies",
    label: "Allergies",
    description:
      "Seasonal allergy sufferers. Filtration and humidity control are the primary levers.",
    conditions: [{ kind: "allergies" }],
    sensitivities: [
      "pollen",
      "dust_mites",
      "mold",
      "pet_dander",
      "strong_odors",
    ],
    preferred_humidity_min: 35,
    preferred_humidity_max: 50,
    preferred_temp_min: 68,
    preferred_temp_max: 76,
    air_quality_threshold: 60,
    notes:
      "Recommend MERV 13+ filters and scheduled filter changes tied to pollen seasons. Keep indoor humidity below 50% to suppress dust mites. Confirm if occupants prefer windows stay shut during peak pollen days before opening anything.",
  },

  chemical_sensitive: {
    key: "chemical_sensitive",
    label: "Chemical Sensitive (MCS)",
    description:
      "Multiple Chemical Sensitivity / fragrance-intolerant households. Strictest on-site conduct profile.",
    conditions: [{ kind: "multiple_chemical_sensitivity" }],
    sensitivities: [
      "fragrance",
      "cleaning_chemicals",
      "off_gassing",
      "smoke",
      "perfume",
      "paint",
      "adhesives",
    ],
    preferred_humidity_min: 40,
    preferred_humidity_max: 50,
    preferred_temp_min: 68,
    preferred_temp_max: 76,
    // Tightest threshold — MCS occupants react at much lower AQI
    // levels than the general population.
    air_quality_threshold: 40,
    notes:
      "Tech must arrive fragrance-free: no cologne, aftershave, or scented laundry products. Do NOT use aerosolized cleaners, solvents, or lubricants inside the home without explicit per-visit approval. Any new material (sealant, filter media, duct mastic) must be disclosed to the occupant before install; ventilate aggressively afterward.",
  },

  copd: {
    key: "copd",
    label: "COPD",
    description:
      "Chronic obstructive pulmonary disease occupants, often with supplemental oxygen. Safety-critical.",
    conditions: [{ kind: "copd" }],
    sensitivities: [
      "smoke",
      "dust",
      "cold_air",
      "strong_odors",
      "humidity_extremes",
    ],
    preferred_humidity_min: 40,
    preferred_humidity_max: 50,
    // COPD patients lose heat faster and cold air triggers
    // bronchospasm. Warmer minimum than baseline.
    preferred_temp_min: 70,
    preferred_temp_max: 76,
    air_quality_threshold: 50,
    notes:
      "Oxygen concentrator or tank use is common — confirm before ANY torch, open-flame, or combustion-adjacent work. Never disturb O2 tubing without occupant consent. Dust-raising work (duct cleaning, filter changes in-room) should happen while the occupant is in a separated area with a running HEPA unit. Flag the system as 'no long-outage' — prolonged cold or heat loss is a medical risk, not an inconvenience.",
  },

  infant: {
    key: "infant",
    label: "Infant in Home",
    description:
      "Household with a child under 24 months. Nursery-aware scheduling and noise control.",
    conditions: [{ kind: "infant_in_home" }],
    sensitivities: [
      "dust",
      "temperature_swings",
      "noise",
      "fragrance",
      "cleaning_chemicals",
    ],
    preferred_humidity_min: 40,
    preferred_humidity_max: 60,
    // AAP-recommended nursery range is tight; infants thermo-
    // regulate poorly at either extreme.
    preferred_temp_min: 68,
    preferred_temp_max: 72,
    air_quality_threshold: 50,
    notes:
      "Ask on arrival whether a nap is in progress and coordinate loud work (saw, vacuum, startup cycling) around it. Avoid aerosolized chemicals entirely on any floor where the infant sleeps. Carry drop cloths for any dust-raising work and wet-wipe surfaces afterward — infants are floor-dwellers and ingest what settles.",
  },

  elderly: {
    key: "elderly",
    label: "Elderly in Home",
    description:
      "Occupants 70+. Fall-risk aware routing and tighter temperature floor.",
    conditions: [{ kind: "elderly_in_home" }],
    sensitivities: [
      "cold_air",
      "temperature_swings",
      "strong_odors",
      "loud_noise",
    ],
    preferred_humidity_min: 40,
    preferred_humidity_max: 60,
    // Elderly occupants lose heat quickly; a 68F home that feels
    // fine to a 30-year-old can be dangerous. Push the floor up.
    preferred_temp_min: 70,
    preferred_temp_max: 76,
    air_quality_threshold: 60,
    notes:
      "Walk the path to the equipment before carrying anything heavy; fall-risk is the #1 incident category on elderly visits. Keep tools and hoses out of walkways. Confirm there is no medication schedule or oxygen use disrupted by a temperature swing before shutting down the system. Announce yourself loudly and clearly — hearing aids and doorbells are unreliable.",
  },

  custom: {
    key: "custom",
    label: "Custom",
    description:
      "Blank profile. Use when no preset fits — the editor will start every field empty.",
    conditions: [],
    sensitivities: [],
    preferred_humidity_min: null,
    preferred_humidity_max: null,
    preferred_temp_min: null,
    preferred_temp_max: null,
    air_quality_threshold: null,
    notes: "",
  },
}

/**
 * Ordered list of preset keys for the picker UI (matches the order
 * the editor should render tiles in). 'custom' intentionally sits
 * last so the common presets are always one tap away.
 */
export const HEALTH_TEMPLATE_DISPLAY_ORDER: HealthTemplateKey[] = [
  "asthmatic",
  "allergies",
  "chemical_sensitive",
  "copd",
  "infant",
  "elderly",
  "custom",
]
