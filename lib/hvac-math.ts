/**
 * MECHANICAL ENGINE: hvac-math.ts
 * 
 * This engine takes the human comfort fingerprint (from happy-number.ts) as
 * a TARGET and calculates what the physical HVAC equipment must do mechanically
 * to achieve that target.
 * 
 * Uses industry-standard psychrometric math:
 * - Sensible Heat (temperature change)
 * - Latent Heat via Grain Depression (humidity removal)
 * - Sensible Heat Ratio (SHR)
 * - Enthalpy calculations
 * 
 * This engine is about EXECUTION, not identity. It must never be conflated
 * with the human engine (happy-number.ts).
 */

// Physical constants
const AIR_DENSITY = 0.075 // lb/ft³ at standard conditions
const SPECIFIC_HEAT_AIR = 0.24 // BTU/lb·°F
const LATENT_HEAT_VAPORIZATION = 1061 // BTU/lb of water
const GRAINS_PER_POUND = 7000

// Psychrometric reference
const STANDARD_PRESSURE = 29.92 // inHg (Wichita is close to sea level)

export interface SystemSpecs {
  // Airflow
  cfm: number // Cubic feet per minute
  
  // Temperature readings
  supplyTemp: number // °F - air leaving the unit
  returnTemp: number // °F - air entering the unit
  
  // Humidity readings
  supplyHumidity: number // % RH
  returnHumidity: number // % RH
  
  // Static pressure
  staticPressure: number // inches water column (inWC)
  
  // Equipment identification
  systemType?: 'ac' | 'heat-pump' | 'furnace' | 'dual-fuel' | 'mini-split'
  tonnage?: number // cooling capacity in tons

  // Equipment ratings
  systemAge: number // years
  seer2Rating?: number
  hspf2Rating?: number
  afueRating?: number // for furnace

  // Filter info
  filterType: 'fiberglass' | 'pleated' | 'merv8' | 'merv11' | 'merv13' | 'hepa'
  filterLastChanged?: string // ISO date
}

export interface MechanicalAnalysis {
  // Heat calculations
  sensibleHeat: number // BTU/hr
  latentHeat: number // BTU/hr
  totalHeat: number // BTU/hr
  sensibleHeatRatio: number // 0-1
  
  // Humidity analysis
  grainDepression: number // grains/lb removed
  moistureRemovalRate: number // pints/hr
  
  // Performance metrics
  temperatureDelta: number // °F
  calculatedTonnage: number // tons of cooling
  
  // System health indicators
  staticPressureStatus: 'optimal' | 'high' | 'critical'
  airflowStatus: 'optimal' | 'restricted' | 'excessive'
  
  // Efficiency estimate
  operatingEfficiency: number // % of rated capacity
  
  // Recommendations
  alerts: SystemAlert[]
}

export interface SystemAlert {
  severity: 'info' | 'warning' | 'critical'
  code: string
  message: string
  action: string
}

/**
 * Calculate the mechanical analysis from system specifications.
 * Returns null if critical inputs are missing - UI should show
 * the "Schedule a MeasureQuick Diagnostic" CTA.
 */
export function calculateMechanicalAnalysis(
  specs: Partial<SystemSpecs>
): MechanicalAnalysis | null {
  // Validate critical inputs - never invent data
  if (
    specs.cfm === undefined ||
    specs.supplyTemp === undefined ||
    specs.returnTemp === undefined
  ) {
    return null
  }

  const {
    cfm,
    supplyTemp,
    returnTemp,
    supplyHumidity = 50,
    returnHumidity = 50,
    staticPressure = 0.5,
    filterType = 'pleated',
  } = specs

  // Calculate temperature delta
  const temperatureDelta = returnTemp - supplyTemp

  // Calculate sensible heat (Q = 1.08 × CFM × ΔT)
  // 1.08 = 60 min/hr × 0.075 lb/ft³ × 0.24 BTU/lb·°F
  const sensibleHeat = 1.08 * cfm * temperatureDelta

  // Calculate grain depression and latent heat
  const returnGrains = calculateGrains(returnTemp, returnHumidity)
  const supplyGrains = calculateGrains(supplyTemp, supplyHumidity)
  const grainDepression = Math.max(0, returnGrains - supplyGrains)

  // Latent heat (Q = 0.68 × CFM × Δw)
  // 0.68 = 60 × 0.075 × (1061/7000)
  const latentHeat = 0.68 * cfm * grainDepression

  // Total heat and sensible heat ratio
  const totalHeat = sensibleHeat + latentHeat
  const sensibleHeatRatio = totalHeat > 0 ? sensibleHeat / totalHeat : 1

  // Moisture removal rate (pints per hour)
  const moistureRemovalRate = (latentHeat / LATENT_HEAT_VAPORIZATION) * 8 // 8 pints per gallon

  // Calculate tonnage (12,000 BTU/hr = 1 ton)
  const calculatedTonnage = totalHeat / 12000

  // Analyze static pressure
  const staticPressureStatus = getStaticPressureStatus(staticPressure, filterType)

  // Analyze airflow
  const airflowStatus = getAirflowStatus(cfm, calculatedTonnage)

  // Estimate operating efficiency
  const operatingEfficiency = calculateOperatingEfficiency(
    sensibleHeatRatio,
    staticPressure,
    temperatureDelta
  )

  // Generate alerts
  const alerts = generateAlerts(specs as SystemSpecs, {
    staticPressureStatus,
    airflowStatus,
    temperatureDelta,
    sensibleHeatRatio,
  })

  return {
    sensibleHeat: Math.round(sensibleHeat),
    latentHeat: Math.round(latentHeat),
    totalHeat: Math.round(totalHeat),
    sensibleHeatRatio: Math.round(sensibleHeatRatio * 100) / 100,
    grainDepression: Math.round(grainDepression * 10) / 10,
    moistureRemovalRate: Math.round(moistureRemovalRate * 10) / 10,
    temperatureDelta: Math.round(temperatureDelta * 10) / 10,
    calculatedTonnage: Math.round(calculatedTonnage * 10) / 10,
    staticPressureStatus,
    airflowStatus,
    operatingEfficiency: Math.round(operatingEfficiency),
    alerts,
  }
}

/**
 * Calculate grains of moisture per pound of dry air.
 * Uses simplified psychrometric calculation for HVAC applications.
 */
function calculateGrains(tempF: number, relativeHumidity: number): number {
  // Saturation vapor pressure (simplified Magnus formula)
  const tempC = (tempF - 32) * 5/9
  const saturationPressure = 6.112 * Math.exp((17.67 * tempC) / (tempC + 243.5))
  
  // Actual vapor pressure
  const actualPressure = saturationPressure * (relativeHumidity / 100)
  
  // Humidity ratio (grains per pound)
  const humidityRatio = 0.622 * (actualPressure / (STANDARD_PRESSURE * 33.864 - actualPressure))
  
  return humidityRatio * GRAINS_PER_POUND
}

/**
 * Evaluate static pressure based on filter type and reading.
 */
function getStaticPressureStatus(
  pressure: number,
  filterType: SystemSpecs['filterType']
): MechanicalAnalysis['staticPressureStatus'] {
  // Higher MERV filters naturally have higher pressure drop
  const thresholds = {
    fiberglass: { optimal: 0.4, high: 0.6 },
    pleated: { optimal: 0.5, high: 0.7 },
    merv8: { optimal: 0.5, high: 0.7 },
    merv11: { optimal: 0.6, high: 0.8 },
    merv13: { optimal: 0.7, high: 0.9 },
    hepa: { optimal: 0.9, high: 1.2 },
  }

  const limits = thresholds[filterType]
  
  if (pressure <= limits.optimal) return 'optimal'
  if (pressure <= limits.high) return 'high'
  return 'critical'
}

/**
 * Evaluate airflow based on CFM and calculated tonnage.
 * Rule of thumb: 400 CFM per ton of cooling.
 */
function getAirflowStatus(
  cfm: number,
  tonnage: number
): MechanicalAnalysis['airflowStatus'] {
  if (tonnage <= 0) return 'optimal'
  
  const cfmPerTon = cfm / tonnage
  
  if (cfmPerTon < 350) return 'restricted'
  if (cfmPerTon > 450) return 'excessive'
  return 'optimal'
}

/**
 * Estimate system operating efficiency as percentage of rated capacity.
 */
function calculateOperatingEfficiency(
  shr: number,
  staticPressure: number,
  tempDelta: number
): number {
  let efficiency = 100

  // Penalty for suboptimal SHR (ideal is 0.70-0.80 for humid climates)
  if (shr > 0.85) efficiency -= 5 // Not removing enough humidity
  if (shr < 0.65) efficiency -= 3 // System oversized for sensible load

  // Penalty for high static pressure
  if (staticPressure > 0.6) efficiency -= (staticPressure - 0.6) * 20
  
  // Penalty for abnormal temperature delta (ideal is 18-22°F)
  if (tempDelta < 16) efficiency -= 8 // Low refrigerant or airflow issues
  if (tempDelta > 24) efficiency -= 5 // Possible airflow restriction

  return Math.max(0, Math.min(100, efficiency))
}

/**
 * Generate system alerts based on analysis.
 */
function generateAlerts(
  specs: SystemSpecs,
  analysis: {
    staticPressureStatus: MechanicalAnalysis['staticPressureStatus']
    airflowStatus: MechanicalAnalysis['airflowStatus']
    temperatureDelta: number
    sensibleHeatRatio: number
  }
): SystemAlert[] {
  const alerts: SystemAlert[] = []

  // Static pressure alerts
  if (analysis.staticPressureStatus === 'critical') {
    alerts.push({
      severity: 'critical',
      code: 'SP-001',
      message: 'Static pressure critically high - possible duct obstruction or filter blockage',
      action: 'Schedule service immediately to prevent equipment damage',
    })
  } else if (analysis.staticPressureStatus === 'high') {
    alerts.push({
      severity: 'warning',
      code: 'SP-002',
      message: 'Static pressure elevated - check filter condition',
      action: 'Consider replacing air filter',
    })
  }

  // Airflow alerts
  if (analysis.airflowStatus === 'restricted') {
    alerts.push({
      severity: 'warning',
      code: 'AF-001',
      message: 'Airflow below optimal range for system capacity',
      action: 'Check for closed vents, dirty filter, or duct restrictions',
    })
  }

  // Temperature delta alerts
  if (analysis.temperatureDelta < 14) {
    alerts.push({
      severity: 'warning',
      code: 'TD-001',
      message: 'Temperature differential below normal - possible refrigerant or airflow issue',
      action: 'Schedule diagnostic service',
    })
  } else if (analysis.temperatureDelta > 26) {
    alerts.push({
      severity: 'info',
      code: 'TD-002',
      message: 'High temperature differential - check for airflow restrictions',
      action: 'Verify all supply vents are open',
    })
  }

  // SHR alerts
  if (analysis.sensibleHeatRatio > 0.9) {
    alerts.push({
      severity: 'info',
      code: 'SHR-001',
      message: 'Low latent cooling - system may not be adequately dehumidifying',
      action: 'Consider dehumidifier or slower fan speed during cooling',
    })
  }

  // System age alert
  if (specs.systemAge && specs.systemAge > 15) {
    alerts.push({
      severity: 'info',
      code: 'AGE-001',
      message: `System is ${specs.systemAge} years old - approaching end of typical lifespan`,
      action: 'Consider planning for system replacement',
    })
  }

  return alerts
}

/**
 * Calculate enthalpy (total heat content) of air.
 * Useful for comparing indoor vs outdoor conditions.
 */
export function calculateEnthalpy(tempF: number, relativeHumidity: number): number {
  const grains = calculateGrains(tempF, relativeHumidity)
  const humidityRatio = grains / GRAINS_PER_POUND
  
  // h = 0.24 × T + W × (1061 + 0.444 × T)
  const enthalpy = 0.24 * tempF + humidityRatio * (1061 + 0.444 * tempF)
  
  return Math.round(enthalpy * 10) / 10
}

/**
 * Determine if pre-cooling makes sense based on outdoor conditions
 * and Evergy's peak hours (4-8 PM).
 */
export function shouldPreCool(
  currentHour: number,
  outdoorTemp: number,
  indoorTemp: number,
  targetTemp: number
): { shouldPreCool: boolean; reason: string; savingsEstimate: number } {
  // Peak hours are 4 PM (16) to 8 PM (20)
  const peakStart = 16
  const peakEnd = 20
  
  // Pre-cooling window is 2-4 PM
  const preCoolWindow = currentHour >= 14 && currentHour < 16
  
  // During peak hours, it's too late to pre-cool
  const duringPeak = currentHour >= peakStart && currentHour < peakEnd
  
  if (duringPeak) {
    return {
      shouldPreCool: false,
      reason: 'Currently in peak hours - maintain current setpoint',
      savingsEstimate: 0,
    }
  }
  
  if (preCoolWindow && outdoorTemp > 85) {
    // Calculate estimated savings from rate differential
    // Peak rate: ~$0.35/kWh, off-peak: ~$0.09/kWh
    const rateDiff = 0.26 // $/kWh
    const estimatedKwh = Math.max(0, (targetTemp - indoorTemp + 3)) * 0.5
    const savingsEstimate = Math.round(estimatedKwh * rateDiff * 100) / 100
    
    return {
      shouldPreCool: true,
      reason: `Pre-cool to ${targetTemp - 2}°F before 4 PM peak pricing`,
      savingsEstimate,
    }
  }
  
  return {
    shouldPreCool: false,
    reason: 'No pre-cooling needed at this time',
    savingsEstimate: 0,
  }
}

/**
 * Get readable status for UI display.
 */
export function getEfficiencyLabel(efficiency: number): string {
  if (efficiency >= 95) return 'Excellent'
  if (efficiency >= 85) return 'Good'
  if (efficiency >= 70) return 'Fair'
  if (efficiency >= 50) return 'Poor'
  return 'Critical'
}
