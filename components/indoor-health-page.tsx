"use client"

import { useState, useEffect } from "react"
import { cn } from "@/lib/utils"
import { useUserProfile } from "@/lib/user-profile-context"
import { type HealthFlag } from "@/lib/happy-number"
import { LockedPreviewOverlay } from "@/components/locked-preview-overlay"
import {
  Heart,
  Wind,
  Droplets,
  Thermometer,
  AlertTriangle,
  CheckCircle2,
  Shield,
  Sparkles,
  Activity,
  Leaf,
  ArrowRight,
  ExternalLink,
  Filter,
} from "lucide-react"

// Wichita coordinates for AQI
const LAT = 37.6872
const LON = -97.3301

// Health condition configurations mapped to our HealthFlag type
const healthConditionConfig: Record<string, {
  name: string
  description: string
  triggers: string[]
  hvacStrategies: { priority: "critical" | "high" | "medium"; text: string }[]
  idealConditions: { tempMin: number; tempMax: number; humidityMin: number; humidityMax: number; aqiMax: number }
  iaqProducts: { name: string; reason: string }[]
}> = {
  asthma: {
    name: "Asthma Management",
    description: "Respiratory condition requiring careful air quality and humidity management",
    triggers: ["Dust mites", "Pollen", "Mold spores", "Pet dander", "Cold air", "Humidity extremes"],
    hvacStrategies: [
      { priority: "critical", text: "Use MERV 13+ filters, replace every 30-45 days" },
      { priority: "critical", text: "Maintain humidity between 40-50%" },
      { priority: "high", text: "Install UV-C air purification to kill airborne pathogens" },
      { priority: "high", text: "Run fan continuously for better whole-home filtration" },
      { priority: "medium", text: "Seal ductwork to prevent particle infiltration" },
    ],
    idealConditions: { tempMin: 68, tempMax: 72, humidityMin: 40, humidityMax: 50, aqiMax: 50 },
    iaqProducts: [
      { name: "MERV 13 Filter Pack", reason: "Captures 90% of airborne particles triggering asthma" },
      { name: "UV-C Air Purifier", reason: "Neutralizes mold spores and pathogens" },
    ],
  },
  allergies: {
    name: "Allergy Relief",
    description: "Sensitivity to airborne allergens like pollen, ragweed, and grass",
    triggers: ["Tree pollen", "Grass pollen", "Ragweed", "Mold spores", "Cottonwood"],
    hvacStrategies: [
      { priority: "critical", text: "MERV 16 hospital-grade filtration during peak seasons" },
      { priority: "critical", text: "Keep windows closed during high pollen counts" },
      { priority: "high", text: "Clean outdoor condenser coils of pollen buildup" },
      { priority: "medium", text: "Consider ERV for fresh air without allergen infiltration" },
    ],
    idealConditions: { tempMin: 70, tempMax: 74, humidityMin: 35, humidityMax: 45, aqiMax: 35 },
    iaqProducts: [
      { name: "HEPA Air Purifier", reason: "Removes 99.97% of particles including pollen" },
      { name: "Electrostatic Filter", reason: "Captures fine allergens that bypass standard filters" },
    ],
  },
  copd: {
    name: "COPD / Respiratory Care",
    description: "Chronic obstructive pulmonary disease requiring pristine air quality",
    triggers: ["Smoke", "Dust", "Cold air", "Strong odors", "Air pollution"],
    hvacStrategies: [
      { priority: "critical", text: "HEPA filtration essential for particle removal" },
      { priority: "critical", text: "Strict humidity control 40-50%" },
      { priority: "critical", text: "CO detector near all combustion equipment" },
      { priority: "high", text: "Avoid rapid temperature changes" },
    ],
    idealConditions: { tempMin: 70, tempMax: 75, humidityMin: 40, humidityMax: 50, aqiMax: 40 },
    iaqProducts: [
      { name: "Whole-Home HEPA System", reason: "Essential for managing COPD symptoms" },
      { name: "CO Monitor", reason: "Critical safety device for respiratory health" },
    ],
  },
  arthritis: {
    name: "Arthritis Comfort",
    description: "Joint condition sensitive to temperature and humidity changes",
    triggers: ["Cold temperatures", "Humidity swings", "Barometric pressure changes"],
    hvacStrategies: [
      { priority: "critical", text: "Maintain consistent temperature (avoid swings)" },
      { priority: "high", text: "Keep humidity 40-50% to reduce joint stiffness" },
      { priority: "medium", text: "Warmer setpoints typical (72-76°F)" },
    ],
    idealConditions: { tempMin: 72, tempMax: 76, humidityMin: 40, humidityMax: 50, aqiMax: 75 },
    iaqProducts: [
      { name: "Smart Thermostat", reason: "Maintains consistent temperatures throughout the day" },
      { name: "Whole-Home Humidifier", reason: "Prevents dry air that aggravates joint pain" },
    ],
  },
  migraine: {
    name: "Migraine Prevention",
    description: "Environmental triggers for chronic migraines and headaches",
    triggers: ["Barometric pressure changes", "Strong odors", "Temperature extremes"],
    hvacStrategies: [
      { priority: "critical", text: "Maintain stable indoor conditions regardless of weather" },
      { priority: "high", text: "Carbon filtration for odor removal" },
      { priority: "medium", text: "Avoid rapid heating/cooling cycles" },
    ],
    idealConditions: { tempMin: 68, tempMax: 72, humidityMin: 40, humidityMax: 50, aqiMax: 50 },
    iaqProducts: [
      { name: "Activated Carbon Filter", reason: "Removes odors that trigger migraines" },
    ],
  },
  "skin-sensitivity": {
    name: "Skin Sensitivity Care",
    description: "Dry skin, eczema, and dermatitis management through humidity control",
    triggers: ["Dry air", "Low humidity", "Dust", "Allergens"],
    hvacStrategies: [
      { priority: "critical", text: "Maintain humidity 45-55% to prevent dry skin" },
      { priority: "high", text: "Use quality filtration to reduce irritants" },
      { priority: "medium", text: "Clean air ducts to remove dust buildup" },
    ],
    idealConditions: { tempMin: 68, tempMax: 74, humidityMin: 45, humidityMax: 55, aqiMax: 60 },
    iaqProducts: [
      { name: "Whole-Home Humidifier", reason: "Maintains optimal moisture for skin health" },
    ],
  },
  "sleep-disorder": {
    name: "Sleep Quality Optimization",
    description: "Temperature and air quality optimization for better sleep",
    triggers: ["High temperatures", "Poor air quality", "Inconsistent conditions"],
    hvacStrategies: [
      { priority: "critical", text: "Nighttime temperature scheduling (65-68°F)" },
      { priority: "high", text: "Good air quality in bedroom (MERV 11+)" },
      { priority: "medium", text: "Quiet fan operation during sleep hours" },
    ],
    idealConditions: { tempMin: 65, tempMax: 68, humidityMin: 40, humidityMax: 50, aqiMax: 50 },
    iaqProducts: [
      { name: "Bedroom Air Purifier", reason: "Clean air promotes deeper, more restful sleep" },
    ],
  },
}

interface AirQualityData {
  outdoorAqi: number
  aqiLabel: string
  pm25: number
  pm10: number
}

interface IndoorHealthPageProps {
  onNavigate: (page: string) => void
  /**
   * When true, renders the page with representative sample data behind a
   * blurred "Unlock with VIP" overlay. Used for the free-tier preview so
   * users see the shape of the feature instead of hitting a setup wall.
   */
  locked?: boolean
}

/**
 * Illustrative sample values for the locked preview. We pick a family with
 * asthma + allergies so the downstream render paths (conditions grid,
 * insights, product recommendations) all populate naturally.
 */
const SAMPLE_COMFORT_PROFILE = {
  preferredTemp: 71,
  preferredHumidity: 45,
  healthFlags: ["asthma", "allergies"] as HealthFlag[],
}

export function IndoorHealthPage({ onNavigate, locked = false }: IndoorHealthPageProps) {
  const profile = useUserProfile()
  const [airQuality, setAirQuality] = useState<AirQualityData | null>(null)
  const [loading, setLoading] = useState(true)

  // Swap in sample data when we're rendering the locked preview so the full
  // UI (conditions, insights, product suggestions) has enough context to
  // populate something visually meaningful.
  const comfortProfile = locked
    ? { ...profile.comfortProfile, ...SAMPLE_COMFORT_PROFILE }
    : profile.comfortProfile
  const hasCompletedComfortProfile = locked ? true : profile.hasCompletedComfortProfile

  // Get health flags from user's comfort profile, or default to empty
  const userHealthFlags = comfortProfile.healthFlags?.filter(f => f !== "none") || []

  // Simulated indoor conditions based on comfort profile
  const indoorTemp = comfortProfile.preferredTemp || 72
  const indoorHumidity = comfortProfile.preferredHumidity || 45

  // Fetch real AQI data for Wichita
  useEffect(() => {
    async function fetchAQI() {
      try {
        const res = await fetch(
          `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LAT}&longitude=${LON}&current=us_aqi,pm2_5,pm10`
        )
        const data = await res.json()
        
        const aqi = data.current?.us_aqi || 42
        const aqiLabel = aqi <= 50 ? "Good" : aqi <= 100 ? "Moderate" : aqi <= 150 ? "Unhealthy for Sensitive Groups" : "Unhealthy"
        
        setAirQuality({
          outdoorAqi: aqi,
          aqiLabel,
          pm25: data.current?.pm2_5 || 8.2,
          pm10: data.current?.pm10 || 15,
        })
      } catch {
        // Fallback
        setAirQuality({
          outdoorAqi: 42,
          aqiLabel: "Good",
          pm25: 8.2,
          pm10: 15,
        })
      } finally {
        setLoading(false)
      }
    }
    fetchAQI()
  }, [])

  // Calculate health score based on conditions and current values
  const calculateHealthScore = () => {
    if (userHealthFlags.length === 0) return 92
    
    let score = 100
    const aqiVal = airQuality?.outdoorAqi || 42
    
    userHealthFlags.forEach((flagId) => {
      const config = healthConditionConfig[flagId]
      if (!config) return
      
      const { tempMin, tempMax, humidityMin, humidityMax, aqiMax } = config.idealConditions
      if (indoorTemp < tempMin || indoorTemp > tempMax) score -= 8
      if (indoorHumidity < humidityMin || indoorHumidity > humidityMax) score -= 10
      if (aqiVal > aqiMax) score -= 15
    })
    
    return Math.max(0, Math.min(100, score))
  }

  const healthScore = calculateHealthScore()

  // Generate insights based on conditions and current air quality
  const generateInsights = () => {
    const insights: { type: "success" | "warning" | "alert" | "tip"; text: string }[] = []
    const aqiVal = airQuality?.outdoorAqi || 42
    
    userHealthFlags.forEach((flagId) => {
      const config = healthConditionConfig[flagId]
      if (!config) return
      
      const { tempMin, tempMax, humidityMin, humidityMax, aqiMax } = config.idealConditions
      
      if (indoorTemp >= tempMin && indoorTemp <= tempMax) {
        insights.push({ type: "success", text: `Temperature ${indoorTemp}°F is optimal for ${config.name}.` })
      } else {
        insights.push({ type: "warning", text: `Temperature ${indoorTemp}°F is outside ideal range (${tempMin}-${tempMax}°F) for ${config.name}.` })
      }
      
      if (indoorHumidity >= humidityMin && indoorHumidity <= humidityMax) {
        insights.push({ type: "success", text: `Humidity ${indoorHumidity}% is in the comfort zone for ${config.name}.` })
      } else if (indoorHumidity < humidityMin) {
        insights.push({ type: "warning", text: `Humidity ${indoorHumidity}% is below ideal for ${config.name}. Consider a humidifier.` })
      } else {
        insights.push({ type: "warning", text: `Humidity ${indoorHumidity}% is above ideal for ${config.name}. Consider a dehumidifier.` })
      }
      
      if (aqiVal <= aqiMax) {
        insights.push({ type: "success", text: `Outdoor AQI ${aqiVal} (${airQuality?.aqiLabel}) is within safe limits for ${config.name}.` })
      } else {
        insights.push({ type: "alert", text: `Outdoor AQI ${aqiVal} exceeds threshold (${aqiMax}) for ${config.name}. Keep windows closed.` })
      }
    })
    
    // General tips
    if (userHealthFlags.includes("asthma") || userHealthFlags.includes("allergies")) {
      insights.push({ type: "tip", text: "Peak pollen hours in Wichita are 5-10 AM. Consider pre-cooling before these hours." })
    }
    
    return insights.slice(0, 6)
  }

  const insights = generateInsights()

  // Get active health conditions from user profile
  const activeConditions = userHealthFlags
    .map((flagId) => ({ id: flagId, ...healthConditionConfig[flagId] }))
    .filter((c) => c.name)

  const body = (
    <div className="p-4 lg:p-6 flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--elevate-green)]/10 flex items-center justify-center">
            <Heart size={18} className="text-[var(--elevate-green)]" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">Indoor Health</h2>
            <p className="text-xs text-muted-foreground">Air quality and wellness for your family</p>
          </div>
        </div>
        <div className={cn(
          "px-4 py-2 rounded-xl flex items-center gap-2",
          healthScore >= 80 ? "bg-[var(--elevate-green)]/10 text-[var(--elevate-green)]" :
          healthScore >= 60 ? "bg-primary/10 text-primary" :
          "bg-destructive/10 text-destructive"
        )}>
          <Heart size={16} />
          <span className="text-lg font-bold">{healthScore}</span>
          <span className="text-xs font-medium">Health Score</span>
        </div>
      </div>

      {/* Setup prompt if no comfort profile */}
      {!hasCompletedComfortProfile && (
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5">
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center shrink-0">
              <Heart size={18} className="text-primary" />
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-semibold text-foreground mb-1">Personalize Your Health Profile</h3>
              <p className="text-xs text-muted-foreground mb-3">
                Complete your comfort profile in My System to get personalized indoor health recommendations based on your family&apos;s needs.
              </p>
              <button
                onClick={() => onNavigate("my-system")}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-opacity"
              >
                Go to My System
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Current Conditions Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-4 flex flex-col items-center text-center">
          <Thermometer size={16} className="text-accent mb-1" />
          <span className="text-xl font-bold text-foreground">{indoorTemp}°F</span>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Indoor Temp</span>
        </div>
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-4 flex flex-col items-center text-center">
          <Droplets size={16} className="text-[var(--elevate-blue)] mb-1" />
          <span className="text-xl font-bold text-foreground">{indoorHumidity}%</span>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Humidity</span>
        </div>
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-4 flex flex-col items-center text-center">
          {loading ? (
            <div className="w-5 h-5 rounded-full border-2 border-[var(--elevate-green)] border-t-transparent animate-spin mb-1" />
          ) : (
            <>
              <Wind size={16} className="text-[var(--elevate-green)] mb-1" />
              <span className="text-xl font-bold text-foreground">{airQuality?.outdoorAqi}</span>
            </>
          )}
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Outdoor AQI</span>
        </div>
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-4 flex flex-col items-center text-center">
          {loading ? (
            <div className="w-5 h-5 rounded-full border-2 border-muted border-t-transparent animate-spin mb-1" />
          ) : (
            <>
              <Leaf size={16} className="text-muted-foreground mb-1" />
              <span className="text-xl font-bold text-foreground">{airQuality?.pm25}</span>
            </>
          )}
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">PM2.5 (µg/m³)</span>
        </div>
      </div>

      {/* AQI Status Banner */}
      {airQuality && (
        <div className={cn(
          "rounded-2xl border p-4",
          airQuality.outdoorAqi <= 50 
            ? "border-[var(--elevate-green)]/30 bg-[var(--elevate-green)]/5" 
            : airQuality.outdoorAqi <= 100
            ? "border-primary/30 bg-primary/5"
            : "border-destructive/30 bg-destructive/5"
        )}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Wind size={20} className={
                airQuality.outdoorAqi <= 50 
                  ? "text-[var(--elevate-green)]" 
                  : airQuality.outdoorAqi <= 100
                  ? "text-primary"
                  : "text-destructive"
              } />
              <div>
                <p className="text-sm font-semibold text-foreground">Wichita Air Quality: {airQuality.aqiLabel}</p>
                <p className="text-xs text-muted-foreground">
                  {airQuality.outdoorAqi <= 50 
                    ? "Great day to open windows and get fresh air" 
                    : airQuality.outdoorAqi <= 100
                    ? "Sensitive individuals should limit outdoor exposure"
                    : "Keep windows closed and rely on HVAC filtration"}
                </p>
              </div>
            </div>
            <span className={cn(
              "text-2xl font-bold",
              airQuality.outdoorAqi <= 50 
                ? "text-[var(--elevate-green)]" 
                : airQuality.outdoorAqi <= 100
                ? "text-primary"
                : "text-destructive"
            )}>
              {airQuality.outdoorAqi}
            </span>
          </div>
        </div>
      )}

      {/* Active Health Conditions */}
      {activeConditions.length > 0 ? (
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">
            Your Health Conditions
          </h3>
          <div className="flex flex-col gap-4">
            {activeConditions.map((condition) => (
              <div key={condition.id} className="rounded-xl border border-border bg-secondary/30 p-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[var(--elevate-green)]/10 flex items-center justify-center shrink-0">
                    <Heart size={18} className="text-[var(--elevate-green)]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-semibold text-foreground">{condition.name}</h4>
                    <p className="text-xs text-muted-foreground mt-0.5">{condition.description}</p>
                    
                    {/* Triggers */}
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {condition.triggers.map((trigger, i) => (
                        <span key={i} className="px-2 py-0.5 rounded-full bg-secondary text-[10px] text-muted-foreground">
                          {trigger}
                        </span>
                      ))}
                    </div>

                    {/* HVAC Strategies */}
                    <div className="mt-4">
                      <h5 className="text-xs font-semibold text-foreground mb-2 flex items-center gap-1.5">
                        <Sparkles size={12} className="text-primary" />
                        Recommended HVAC Strategies
                      </h5>
                      <div className="space-y-1.5">
                        {condition.hvacStrategies.map((strategy, i) => (
                          <div key={i} className="flex items-start gap-2 text-xs">
                            <span className={cn(
                              "shrink-0 mt-1.5 w-1.5 h-1.5 rounded-full",
                              strategy.priority === "critical" ? "bg-destructive" :
                              strategy.priority === "high" ? "bg-primary" :
                              "bg-muted-foreground"
                            )} />
                            <span className="text-muted-foreground">{strategy.text}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* IAQ Products */}
                    {condition.iaqProducts.length > 0 && (
                      <div className="mt-4">
                        <h5 className="text-xs font-semibold text-foreground mb-2 flex items-center gap-1.5">
                          <Filter size={12} className="text-[var(--elevate-green)]" />
                          Recommended Products
                        </h5>
                        <div className="flex flex-col gap-2">
                          {condition.iaqProducts.map((product, i) => (
                            <button
                              key={i}
                              onClick={() => onNavigate("iaq-store")}
                              className="flex items-center justify-between p-2.5 rounded-lg bg-card border border-border hover:border-primary/30 transition-colors text-left"
                            >
                              <div>
                                <p className="text-xs font-medium text-foreground">{product.name}</p>
                                <p className="text-[10px] text-muted-foreground">{product.reason}</p>
                              </div>
                              <ExternalLink size={12} className="text-muted-foreground shrink-0" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : hasCompletedComfortProfile ? (
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-8 text-center">
          <Heart size={32} className="mx-auto mb-3 text-muted-foreground opacity-50" />
          <h3 className="text-sm font-semibold text-foreground mb-1">No Health Conditions Set</h3>
          <p className="text-xs text-muted-foreground mb-4">
            Add health considerations in My System to receive personalized HVAC recommendations.
          </p>
          <button
            onClick={() => onNavigate("my-system")}
            className="text-sm text-primary font-medium hover:underline"
          >
            Update My System
          </button>
        </div>
      ) : null}

      {/* Real-Time Insights */}
      {insights.length > 0 && (
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-2">
            <Sparkles size={14} className="text-primary" />
            Real-Time Health Insights
          </h3>
          <div className="grid sm:grid-cols-2 gap-3">
            {insights.map((insight, i) => (
              <div
                key={i}
                className={cn(
                  "flex items-start gap-3 p-3 rounded-xl border",
                  insight.type === "success" ? "bg-[var(--elevate-green)]/5 border-[var(--elevate-green)]/20" :
                  insight.type === "warning" ? "bg-primary/5 border-primary/20" :
                  insight.type === "alert" ? "bg-destructive/5 border-destructive/20" :
                  "bg-[var(--elevate-blue)]/5 border-[var(--elevate-blue)]/20"
                )}
              >
                {insight.type === "success" && <CheckCircle2 size={16} className="text-[var(--elevate-green)] mt-0.5 shrink-0" />}
                {insight.type === "warning" && <AlertTriangle size={16} className="text-primary mt-0.5 shrink-0" />}
                {insight.type === "alert" && <AlertTriangle size={16} className="text-destructive mt-0.5 shrink-0" />}
                {insight.type === "tip" && <Sparkles size={16} className="text-[var(--elevate-blue)] mt-0.5 shrink-0" />}
                <p className="text-xs text-foreground">{insight.text}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* IAQ Store CTA */}
      <button
        onClick={() => onNavigate("iaq-store")}
        className="flex items-center gap-4 p-5 rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md hover:border-primary/40 transition-colors text-left"
      >
        <div className="w-11 h-11 rounded-xl bg-[var(--elevate-green)]/10 flex items-center justify-center shrink-0">
          <Shield size={20} className="text-[var(--elevate-green)]" />
        </div>
        <div className="flex-1">
          <h3 className="text-sm font-semibold text-foreground">Browse IAQ Products</h3>
          <p className="text-xs text-muted-foreground">Filters, purifiers, and monitors for better indoor air</p>
        </div>
        <ArrowRight size={16} className="text-muted-foreground" />
      </button>
    </div>
  )

  // Free-tier users see the full page behind the unlock overlay. Because
  // the header + first-row condition cards stay visible under the blur,
  // they immediately understand the feature's shape before being asked to
  // upgrade — no blank setup wall.
  if (locked) {
    return (
      <LockedPreviewOverlay
        featureName="Indoor Health"
        pitch="Live indoor air quality, humidity, and health insights tuned to the people actually living in your home — asthma, allergies, arthritis, sleep, and more."
        highlights={[
          "Real-time Wichita AQI with HVAC-specific recommendations",
          "Personalized strategies for every health condition in your household",
          "Smart product suggestions matched to your triggers",
          "Alerts when indoor conditions drift from your family's ideal range",
        ]}
      >
        {body}
      </LockedPreviewOverlay>
    )
  }

  return body
}
