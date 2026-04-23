/**
 * HUMAN ENGINE: happy-number.ts
 *
 * Calculates the comfort fingerprint — a score from 1-100 that represents
 * how closely a specific family's comfort needs match the statistical
 * Wichita median household.
 *
 *   100  = Wichita median: 72°F at 45% RH, standard adult household,
 *          moderate activity, 2-4 people, no specialized health needs.
 *   ~50  = Moderately specialized profile (e.g. warm-preferring seniors,
 *          or a cool/dry preference with one health condition).
 *   1-20 = Highly specialized profile (elderly household with multiple
 *          health conditions, or a family managing childhood asthma
 *          needing cool + dry year-round, etc.). This is where the
 *          Elevate Watchdog earns its keep — locking the environment
 *          in place against outdoor swings and Evergy peak pricing.
 *
 * Per the product philosophy: lower scores are NOT failure states.
 * They describe who the family IS, not how well their equipment is
 * performing. The equipment side lives entirely in hvac-math.ts.
 *
 * Every axis of specialization lowers the score. The axes are
 * independent and additive, because they compound in real life —
 * a senior household with asthma preferring 76°F is not just
 * "senior + asthma + warm", it's a genuinely rare profile whose
 * needs stack.
 */

// Wichita statistical comfort baseline (the 100-point reference profile)
const BASELINE_TEMP = 72 // °F
const BASELINE_HUMIDITY = 45 // %

// Sliders allow 65-80°F and 25-65% RH. Full-range deviation = full penalty.
const MAX_TEMP_DEVIATION = 15 // °F from 72°F covers 57-87°F, well past the slider
const MAX_HUMIDITY_DEVIATION = 30 // % from 45% covers 15-75%, well past the slider

// Penalty caps per axis. Tuned so the most extreme profile imaginable
// (all axes maxed out) lands near 1, a typical Wichita family lands
// near 100, and real profiles distribute across the full range.
const TEMP_MAX_PENALTY = 22
const HUMIDITY_MAX_PENALTY = 18
const HEALTH_MAX_PENALTY = 36 // Stacks up to ~3 conditions before capping

export interface ComfortProfile {
  // Core preferences
  preferredTemp: number // °F
  preferredHumidity: number // %

  // Household demographics
  ageGroup: "young-adult" | "adult" | "senior" | "mixed"
  activityLevel: "sedentary" | "moderate" | "active"
  householdSize: number

  // Health considerations
  healthFlags: HealthFlag[]

  // Optional notes
  notes?: string
}

export type HealthFlag =
  | "asthma"
  | "allergies"
  | "copd"
  | "arthritis"
  | "migraine"
  | "skin-sensitivity"
  | "sleep-disorder"
  | "none"

export interface HappyNumberResult {
  score: number // 1-100
  preferredTemp: number
  preferredHumidity: number
  profileType: "common" | "customized" | "specialized"
  recommendations: string[]
}

/**
 * Calculate the Happy Number from a user's comfort profile.
 * Returns null if inputs are incomplete — UI should show the empty state.
 */
export function calculateHappyNumber(
  profile: Partial<ComfortProfile>,
): HappyNumberResult | null {
  // Validate required inputs — never invent data.
  if (
    profile.preferredTemp === undefined ||
    profile.preferredHumidity === undefined ||
    !profile.ageGroup ||
    !profile.activityLevel
  ) {
    return null
  }

  const {
    preferredTemp,
    preferredHumidity,
    ageGroup,
    activityLevel,
    householdSize,
    healthFlags = [],
  } = profile

  // Start at a perfect match to the Wichita baseline, then subtract
  // for each axis on which the family deviates.
  let score = 100

  // --- Axis 1: Temperature preference -------------------------------------
  // 72°F is the median. The further a family is from that, the more
  // specialized their needs. Capped at TEMP_MAX_PENALTY for full-range
  // deviation.
  const tempDev = Math.abs(preferredTemp - BASELINE_TEMP)
  const tempPenalty =
    Math.min(tempDev / MAX_TEMP_DEVIATION, 1) * TEMP_MAX_PENALTY
  score -= tempPenalty

  // --- Axis 2: Humidity preference ----------------------------------------
  // 45% RH is the median. Both very dry (dust-mite-hostile) and very
  // humid (mold-prone) preferences deviate — symmetric penalty.
  const humidityDev = Math.abs(preferredHumidity - BASELINE_HUMIDITY)
  const humidityPenalty =
    Math.min(humidityDev / MAX_HUMIDITY_DEVIATION, 1) * HUMIDITY_MAX_PENALTY
  score -= humidityPenalty

  // --- Axis 3: Primary age group ------------------------------------------
  // Thermoregulation changes dramatically with age. Seniors are the
  // most specialized (circulation changes, medication side-effects).
  // "Adult" and "mixed" are closest to the median.
  const ageGroupPenalty: Record<ComfortProfile["ageGroup"], number> = {
    adult: 0,
    mixed: 2, // Slight deviation — different members want different things
    "young-adult": 4, // Tend to run warm / prefer cooler
    senior: 14, // Most specialized thermoregulation needs
  }
  score -= ageGroupPenalty[ageGroup]

  // --- Axis 4: Activity level ---------------------------------------------
  // Moderate activity is the Wichita median. Sedentary households
  // lose less body heat (feel colder at the same setpoint). Active
  // households generate more heat (feel warmer at the same setpoint).
  // Both deviate from the baseline comfort curve.
  const activityPenalty: Record<ComfortProfile["activityLevel"], number> = {
    moderate: 0,
    sedentary: 5,
    active: 7,
  }
  score -= activityPenalty[activityLevel]

  // --- Axis 5: Household size ---------------------------------------------
  // 2-4 is the statistical norm. Singles lose the "body-heat averaging"
  // that multi-person homes have. Large households (6+) introduce
  // significant internal heat load and usually compete for setpoint.
  if (typeof householdSize === "number") {
    let sizePenalty = 0
    if (householdSize === 1) sizePenalty = 3
    else if (householdSize >= 2 && householdSize <= 4) sizePenalty = 0
    else if (householdSize === 5) sizePenalty = 3
    else if (householdSize >= 6) sizePenalty = 7
    score -= sizePenalty
  }

  // --- Axis 6: Health considerations --------------------------------------
  // This is where the Watchdog earns its keep. Each condition narrows
  // the viable comfort envelope — someone managing asthma can't just
  // "put up with" a 5% humidity swing, because it triggers attacks.
  // Multi-condition households are the most specialized of all.
  const realFlags = healthFlags.filter((f) => f !== "none")
  // Per-condition penalty, stacking up to the cap.
  const healthPenalty = Math.min(realFlags.length * 13, HEALTH_MAX_PENALTY)
  score -= healthPenalty

  // Clamp to [1, 100]. Floor at 1 (never 0) because 0 would imply
  // "impossible to serve" which is never true — the Watchdog just
  // works harder for lower numbers.
  score = Math.max(1, Math.min(100, Math.round(score)))

  return {
    score,
    preferredTemp,
    preferredHumidity,
    profileType: getProfileType(score, realFlags),
    recommendations: generateRecommendations(profile as ComfortProfile),
  }
}

/**
 * Classify the comfort profile type for UI messaging.
 * Health-condition households always read as "specialized" regardless
 * of score, because the Watchdog behavior differs for them.
 */
function getProfileType(
  score: number,
  realHealthFlags: HealthFlag[],
): HappyNumberResult["profileType"] {
  if (realHealthFlags.length > 0) return "specialized"
  if (score >= 80) return "common"
  return "customized"
}

/**
 * Generate actionable recommendations based on the comfort profile.
 */
function generateRecommendations(profile: ComfortProfile): string[] {
  const recs: string[] = []
  const { preferredTemp, preferredHumidity, healthFlags = [], ageGroup } = profile

  // Temperature-based
  if (preferredTemp < 70) {
    recs.push("Pre-cooling before Evergy peak hours (4-8 PM) will maximize savings")
  } else if (preferredTemp > 74) {
    recs.push("Your warmer preference naturally aligns with energy-efficient settings")
  }

  // Humidity-based
  if (preferredHumidity < 40) {
    recs.push("Consider a whole-home dehumidifier to maintain crisp, dry air")
  } else if (preferredHumidity > 50) {
    recs.push("A humidifier may help during dry Kansas winters")
  }

  // Health-specific
  if (healthFlags.includes("asthma")) {
    recs.push("MERV 13+ filtration recommended to reduce airborne triggers")
    recs.push("Maintaining humidity below 50% helps prevent mold and dust mites")
  }
  if (healthFlags.includes("allergies")) {
    recs.push("UV-C air purification can neutralize airborne allergens")
  }
  if (healthFlags.includes("arthritis")) {
    recs.push("Consistent temperature reduces joint stiffness flare-ups")
  }
  if (healthFlags.includes("sleep-disorder")) {
    recs.push("Nighttime temperature scheduling (65-68°F) supports better sleep")
  }

  // Age-based
  if (ageGroup === "senior") {
    recs.push("Elevate monitors for temperature swings that affect comfort")
  }

  return recs.slice(0, 4)
}

/**
 * Human-readable description of the Happy Number score. Tuned to match
 * the new distribution — most real users will land 30-80, so the
 * copy has to cover that range meaningfully.
 */
export function getScoreDescription(score: number): string {
  if (score >= 85) return "Your comfort profile aligns closely with most Wichita homes"
  if (score >= 65) return "You have a moderately customized comfort preference"
  if (score >= 40) return "Your comfort needs are quite specific — Elevate excels here"
  if (score >= 20) return "You have a highly specialized comfort profile"
  return "Your comfort requirements are unique — precision monitoring recommended"
}

/**
 * Get the profile type label for UI display.
 */
export function getProfileTypeLabel(type: HappyNumberResult["profileType"]): string {
  switch (type) {
    case "common":
      return "Standard Profile"
    case "customized":
      return "Customized Profile"
    case "specialized":
      return "Health-Optimized Profile"
  }
}
