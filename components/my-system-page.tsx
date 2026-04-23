"use client"

import { useState } from "react"
import { useUserProfile, type AIPreferences } from "@/lib/user-profile-context"
import { isPaidTier } from "@/lib/tier-label"
import { type HealthFlag, getScoreDescription, getProfileTypeLabel } from "@/lib/happy-number"
import { getEfficiencyLabel } from "@/lib/hvac-math"
import { cn } from "@/lib/utils"
import {
  Home,
  User,
  Wrench,
  Thermometer,
  Droplets,
  Heart,
  Users,
  Activity,
  Wind,
  Gauge,
  Calendar,
  Filter,
  Check,
  AlertCircle,
  Phone,
  Sparkles,
  Lock,
  Loader2,
  Save,
  ChevronRight,
} from "lucide-react"

type SaveStatus = "idle" | "saving" | "saved" | "error"

interface SaveButtonProps {
  status: SaveStatus
  error: string | null
  onClick: () => void
  disabled?: boolean
  label?: string
}

function SaveButton({ status, error, onClick, disabled, label = "Save Changes" }: SaveButtonProps) {
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || status === "saving"}
        className={cn(
          "flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold transition-all",
          status === "saved"
            ? "bg-[var(--elevate-green)] text-white"
            : status === "error"
            ? "bg-destructive text-destructive-foreground"
            : "bg-primary text-primary-foreground hover:opacity-90",
          (disabled || status === "saving") && "opacity-60 cursor-not-allowed",
        )}
      >
        {status === "saving" ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            Saving...
          </>
        ) : status === "saved" ? (
          <>
            <Check size={16} />
            Saved
          </>
        ) : status === "error" ? (
          <>
            <AlertCircle size={16} />
            Try again
          </>
        ) : (
          <>
            <Save size={16} />
            {label}
          </>
        )}
      </button>
      {status === "error" && error && (
        <span className="text-xs text-destructive">{error}</span>
      )}
      {status === "saved" && (
        <span className="text-xs text-muted-foreground">Synced to your account</span>
      )}
    </div>
  )
}

type Tab = "comfort" | "specs" | "elevateai"

const healthFlagOptions: { id: HealthFlag; label: string; icon: typeof Heart }[] = [
  { id: "asthma", label: "Asthma", icon: Wind },
  { id: "allergies", label: "Allergies", icon: Droplets },
  { id: "copd", label: "COPD", icon: Wind },
  { id: "arthritis", label: "Arthritis", icon: Activity },
  { id: "migraine", label: "Migraines", icon: AlertCircle },
  { id: "skin-sensitivity", label: "Skin Sensitivity", icon: Heart },
  { id: "sleep-disorder", label: "Sleep Issues", icon: Activity },
  { id: "none", label: "None", icon: Check },
]

const ageGroupOptions = [
  { value: "young-adult" as const, label: "Young Adults (18-35)" },
  { value: "adult" as const, label: "Adults (36-55)" },
  { value: "senior" as const, label: "Seniors (55+)" },
  { value: "mixed" as const, label: "Mixed Household" },
]

const activityOptions = [
  { value: "sedentary" as const, label: "Sedentary", desc: "Home office, relaxed lifestyle" },
  { value: "moderate" as const, label: "Moderate", desc: "Regular movement, some activity" },
  { value: "active" as const, label: "Active", desc: "Kids, pets, high activity" },
]

const filterOptions = [
  { value: "fiberglass" as const, label: "Fiberglass (Basic)" },
  { value: "pleated" as const, label: "Pleated (Standard)" },
  { value: "merv8" as const, label: "MERV 8" },
  { value: "merv11" as const, label: "MERV 11" },
  { value: "merv13" as const, label: "MERV 13 (Recommended)" },
  { value: "hepa" as const, label: "HEPA" },
]

// Maps the 5 DB-allowed system_type values to human-friendly labels plus the
// set of efficiency metrics that are meaningful for each configuration.
// - SEER2 applies whenever the home has mechanical cooling
// - HSPF applies only to heat-pump-based heating
// - AFUE applies only to gas combustion heating
const systemTypeOptions: Array<{
  value: NonNullable<ReturnType<typeof useUserProfile>["systemSpecs"]["systemType"]>
  label: string
  desc: string
  hasSeer2: boolean
  hasHspf2: boolean
  hasAfue: boolean
}> = [
  {
    value: "ac",
    label: "Gas Furnace + Central AC",
    desc: "Most common in Kansas — gas heat, electric cooling",
    hasSeer2: true,
    hasHspf2: false,
    hasAfue: true,
  },
  {
    value: "heat-pump",
    label: "Heat Pump (All Electric)",
    desc: "One unit handles both heating and cooling",
    hasSeer2: true,
    hasHspf2: true,
    hasAfue: false,
  },
  {
    value: "dual-fuel",
    label: "Dual Fuel",
    desc: "Heat pump with gas furnace for cold snaps",
    hasSeer2: true,
    hasHspf2: true,
    hasAfue: true,
  },
  {
    value: "mini-split",
    label: "Ductless Mini-Split",
    desc: "Ductless heat pump, often zone-by-zone",
    hasSeer2: true,
    hasHspf2: true,
    hasAfue: false,
  },
  {
    value: "furnace",
    label: "Furnace Only (No AC)",
    desc: "Gas heat with no central air conditioning",
    hasSeer2: false,
    hasHspf2: false,
    hasAfue: true,
  },
]

function getApplicableMetrics(systemType: string | undefined) {
  const opt = systemTypeOptions.find((o) => o.value === systemType)
  // If no type selected yet, treat everything as applicable so the user can
  // still fill in whatever they know. Once they pick a type we hide the
  // fields that don't apply.
  if (!opt) return { hasSeer2: true, hasHspf2: true, hasAfue: true }
  return { hasSeer2: opt.hasSeer2, hasHspf2: opt.hasHspf2, hasAfue: opt.hasAfue }
}

interface MySystemPageProps {
  /**
   * Optional navigation callback. When provided, cross-links inside the
   * page (e.g. "Schedule a MeasureQuick Diagnostic", "Order a Filter")
   * will route to the relevant page instead of no-op'ing.
   */
  onNavigate?: (page: string) => void
}

export function MySystemPage({ onNavigate }: MySystemPageProps = {}) {
  const [activeTab, setActiveTab] = useState<Tab>("comfort")
  const {
    tier,
    comfortProfile,
    updateComfortProfile,
    happyNumberResult,
    hasCompletedComfortProfile,
    systemSpecs,
    updateSystemSpecs,
    mechanicalAnalysis,
    hasCompletedSystemSpecs,
  } = useUserProfile()
  
  const isPaid = isPaidTier(tier)

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
          <Home size={18} className="text-primary" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-foreground">My System</h2>
          <p className="text-xs text-muted-foreground">Your comfort profile and system specifications</p>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex gap-2 p-1 rounded-xl bg-secondary/50 w-fit">
        <button
          onClick={() => setActiveTab("comfort")}
          className={cn(
            "flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all",
            activeTab === "comfort"
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <User size={16} />
          Comfort Profile
          {hasCompletedComfortProfile && (
            <div className="w-2 h-2 rounded-full bg-[var(--elevate-green)]" />
          )}
        </button>
        <button
          onClick={() => isPaid && setActiveTab("specs")}
          className={cn(
            "flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all",
            !isPaid && "opacity-60 cursor-not-allowed",
            activeTab === "specs"
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {!isPaid && <Lock size={14} />}
          <Wrench size={16} />
          System Specs
          {isPaid && hasCompletedSystemSpecs && (
            <div className="w-2 h-2 rounded-full bg-[var(--elevate-green)]" />
          )}
        </button>
        <button
          onClick={() => setActiveTab("elevateai")}
          className={cn(
            "flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all",
            activeTab === "elevateai"
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <Sparkles size={16} />
          ElevateAI
        </button>
      </div>

      {/* Content */}
      {activeTab === "comfort" ? (
        <ComfortProfileTab
          profile={comfortProfile}
          onUpdate={updateComfortProfile}
          result={happyNumberResult}
        />
      ) : activeTab === "elevateai" ? (
        <ElevateAIPreferencesTab />
      ) : isPaid ? (
            <SystemSpecsTab
              specs={systemSpecs}
              onUpdate={updateSystemSpecs}
              analysis={mechanicalAnalysis}
              hasComfortProfile={hasCompletedComfortProfile}
              onNavigate={onNavigate}
            />
      ) : (
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <Lock size={28} className="text-primary" />
          </div>
          <h3 className="text-lg font-semibold text-foreground mb-2">VIP Feature</h3>
          <p className="text-sm text-muted-foreground mb-4 max-w-md mx-auto">
            System Specs tracking requires VIP access. Upgrade to get a professional MeasureQuick diagnostic and real-time system monitoring.
          </p>
          <p className="text-xs text-muted-foreground">
            Your comfort profile is saved. Upgrade anytime to unlock full system intelligence.
          </p>
        </div>
      )}
    </div>
  )
}

interface ComfortProfileTabProps {
  profile: ReturnType<typeof useUserProfile>["comfortProfile"]
  onUpdate: (updates: Partial<typeof profile>) => void
  result: ReturnType<typeof useUserProfile>["happyNumberResult"]
}

function ComfortProfileTab({ profile, onUpdate, result }: ComfortProfileTabProps) {
  const { saveComfortProfileToDb, isAuthenticated, isDemo, isTestMode } = useUserProfile()
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle")
  const [saveError, setSaveError] = useState<string | null>(null)
  const selectedHealthFlags = profile.healthFlags || []

  async function handleSave() {
    if (!isAuthenticated || isDemo || isTestMode) {
      setSaveStatus("error")
      setSaveError(isDemo || isTestMode ? "Sign in to save your profile" : "Not signed in")
      setTimeout(() => setSaveStatus("idle"), 3000)
      return
    }
    setSaveStatus("saving")
    setSaveError(null)
    const res = await saveComfortProfileToDb()
    if (res.success) {
      setSaveStatus("saved")
      setTimeout(() => setSaveStatus("idle"), 2500)
    } else {
      setSaveStatus("error")
      setSaveError(res.error)
      setTimeout(() => setSaveStatus("idle"), 5000)
    }
  }

  function toggleHealthFlag(flag: HealthFlag) {
    let newFlags: HealthFlag[]
    if (flag === "none") {
      newFlags = ["none"]
    } else {
      const withoutNone = selectedHealthFlags.filter((f) => f !== "none")
      if (withoutNone.includes(flag)) {
        newFlags = withoutNone.filter((f) => f !== flag)
      } else {
        newFlags = [...withoutNone, flag]
      }
    }
    onUpdate({ healthFlags: newFlags.length > 0 ? newFlags : [] })
  }

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      {/* Form */}
      <div className="lg:col-span-7 flex flex-col gap-6">
        {/* Temperature & Humidity */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6">
          <h3 className="text-sm font-semibold text-foreground mb-1">Temperature & Humidity</h3>
          <p className="text-xs text-muted-foreground mb-5">
            What indoor conditions feel perfect to your family?
          </p>

          <div className="flex flex-col gap-6">
            {/* Temperature Slider */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Thermometer size={14} />
                  Preferred Temperature
                </label>
                <span className="text-lg font-semibold text-foreground">
                  {profile.preferredTemp || 72}°F
                </span>
              </div>
              <input
                type="range"
                min={65}
                max={80}
                value={profile.preferredTemp || 72}
                onChange={(e) => onUpdate({ preferredTemp: Number(e.target.value) })}
                className="w-full h-2 bg-secondary rounded-lg appearance-none cursor-pointer accent-primary"
              />
              <div className="flex justify-between text-[10px] text-muted-foreground mt-1">
                <span>65°F (Cool)</span>
                <span>72°F (Median)</span>
                <span>80°F (Warm)</span>
              </div>
            </div>

            {/* Humidity Slider */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Droplets size={14} />
                  Preferred Humidity
                </label>
                <span className="text-lg font-semibold text-foreground">
                  {profile.preferredHumidity || 45}%
                </span>
              </div>
              <input
                type="range"
                min={25}
                max={65}
                value={profile.preferredHumidity || 45}
                onChange={(e) => onUpdate({ preferredHumidity: Number(e.target.value) })}
                className="w-full h-2 bg-secondary rounded-lg appearance-none cursor-pointer accent-primary"
              />
              <div className="flex justify-between text-[10px] text-muted-foreground mt-1">
                <span>25% (Dry)</span>
                <span>45% (Median)</span>
                <span>65% (Humid)</span>
              </div>
            </div>
          </div>
        </div>

        {/* Household Demographics */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6">
          <h3 className="text-sm font-semibold text-foreground mb-1">Household Demographics</h3>
          <p className="text-xs text-muted-foreground mb-5">
            Help us understand who lives in your home
          </p>

          <div className="flex flex-col gap-5">
            {/* Age Group */}
            <div>
              <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-2">
                <Users size={14} />
                Primary Age Group
              </label>
              <div className="grid grid-cols-2 gap-2">
                {ageGroupOptions.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => onUpdate({ ageGroup: opt.value })}
                    className={cn(
                      "px-4 py-3 rounded-xl border text-sm font-medium transition-all text-left",
                      profile.ageGroup === opt.value
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-secondary text-muted-foreground hover:border-primary/50"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Activity Level */}
            <div>
              <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-2">
                <Activity size={14} />
                Activity Level
              </label>
              <div className="flex flex-col gap-2">
                {activityOptions.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => onUpdate({ activityLevel: opt.value })}
                    className={cn(
                      "px-4 py-3 rounded-xl border text-left transition-all",
                      profile.activityLevel === opt.value
                        ? "border-primary bg-primary/10"
                        : "border-border bg-secondary hover:border-primary/50"
                    )}
                  >
                    <span className="text-sm font-medium text-foreground">{opt.label}</span>
                    <span className="text-xs text-muted-foreground ml-2">{opt.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Household Size */}
            <div>
              <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-2">
                <Users size={14} />
                Household Size
              </label>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    onClick={() => onUpdate({ householdSize: n })}
                    className={cn(
                      "w-10 h-10 rounded-xl border text-sm font-medium transition-all",
                      profile.householdSize === n
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-secondary text-muted-foreground hover:border-primary/50"
                    )}
                  >
                    {n}{n === 6 && "+"}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Health Considerations */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6">
          <h3 className="text-sm font-semibold text-foreground mb-1">Health Considerations</h3>
          <p className="text-xs text-muted-foreground mb-5">
            Select any conditions that affect your comfort needs (optional)
          </p>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {healthFlagOptions.map((opt) => {
              const isSelected = selectedHealthFlags.includes(opt.id)
              return (
                <button
                  key={opt.id}
                  onClick={() => toggleHealthFlag(opt.id)}
                  className={cn(
                    "flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-medium transition-all",
                    isSelected
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border bg-secondary text-muted-foreground hover:border-primary/50"
                  )}
                >
                  <opt.icon size={14} />
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Save */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground">Save your comfort profile</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              ElevateAI and your dashboard will use this to tailor recommendations.
            </p>
          </div>
          <SaveButton status={saveStatus} error={saveError} onClick={handleSave} />
        </div>
      </div>

      {/* Happy Number Preview */}
      <div className="lg:col-span-5">
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6 sticky top-6">
          <h3 className="text-sm font-semibold text-foreground mb-4">Your Happy Number</h3>

          {result ? (
            <div className="flex flex-col items-center gap-4">
              {/* Score Ring */}
              <div className="relative w-40 h-40">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="42"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="8"
                    className="text-secondary"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="42"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={`${result.score * 2.64} 264`}
                    className="text-primary transition-all duration-500"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-4xl font-bold text-foreground">{result.score}</span>
                  <span className="text-xs text-muted-foreground">out of 100</span>
                </div>
              </div>

              {/* Profile Type Badge */}
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10">
                <Sparkles size={14} className="text-primary" />
                <span className="text-xs font-medium text-foreground">
                  {getProfileTypeLabel(result.profileType)}
                </span>
              </div>

              {/* Description */}
              <p className="text-sm text-center text-muted-foreground">
                {getScoreDescription(result.score)}
              </p>

              {/* Summary */}
              <div className="w-full p-4 rounded-xl bg-secondary/50 flex flex-col gap-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Preferred Temp</span>
                  <span className="font-medium text-foreground">{result.preferredTemp}°F</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Preferred Humidity</span>
                  <span className="font-medium text-foreground">{result.preferredHumidity}%</span>
                </div>
              </div>

              {/* Recommendations */}
              {result.recommendations.length > 0 && (
                <div className="w-full">
                  <h4 className="text-xs font-semibold text-foreground mb-2">Recommendations</h4>
                  <div className="flex flex-col gap-1.5">
                    {result.recommendations.map((rec, i) => (
                      <div key={i} className="flex gap-2 text-xs text-muted-foreground">
                        <Check size={12} className="text-[var(--elevate-green)] mt-0.5 shrink-0" />
                        {rec}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4 py-8">
              <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center">
                <User size={24} className="text-muted-foreground" />
              </div>
              <p className="text-sm text-center text-muted-foreground">
                Complete your comfort profile to calculate your Happy Number
              </p>
              <div className="text-xs text-muted-foreground">
                Required: Temperature, Humidity, Age Group, Activity Level
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

interface SystemSpecsTabProps {
  specs: ReturnType<typeof useUserProfile>["systemSpecs"]
  onUpdate: (updates: Partial<typeof specs>) => void
  analysis: ReturnType<typeof useUserProfile>["mechanicalAnalysis"]
  hasComfortProfile: boolean
  onNavigate?: (page: string) => void
}

function SystemSpecsTab({ specs, onUpdate, analysis, hasComfortProfile, onNavigate }: SystemSpecsTabProps) {
  const { saveSystemSpecsToDb, isAuthenticated, isDemo, isTestMode } = useUserProfile()
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle")
  const [saveError, setSaveError] = useState<string | null>(null)
  const hasMinimumSpecs = specs.cfm !== undefined && specs.supplyTemp !== undefined && specs.returnTemp !== undefined

  async function handleSave() {
    if (!isAuthenticated || isDemo || isTestMode) {
      setSaveStatus("error")
      setSaveError(isDemo || isTestMode ? "Sign in to save your specs" : "Not signed in")
      setTimeout(() => setSaveStatus("idle"), 3000)
      return
    }
    setSaveStatus("saving")
    setSaveError(null)
    const res = await saveSystemSpecsToDb()
    if (res.success) {
      setSaveStatus("saved")
      setTimeout(() => setSaveStatus("idle"), 2500)
    } else {
      setSaveStatus("error")
      setSaveError(res.error)
      setTimeout(() => setSaveStatus("idle"), 5000)
    }
  }

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      {/* Form */}
      <div className="lg:col-span-7 flex flex-col gap-6">
        {/* Help Banner - The Lead Gen Moment */}
        {!hasMinimumSpecs && (
          <div className="rounded-2xl border border-primary/30 bg-primary/5 p-6">
            <div className="flex gap-4">
              <div className="w-12 h-12 rounded-xl bg-primary/20 flex items-center justify-center shrink-0">
                <Wrench size={20} className="text-primary" />
              </div>
              <div className="flex-1">
                <h3 className="text-sm font-semibold text-foreground mb-1">
                  Not sure about these specs?
                </h3>
                <p className="text-xs text-muted-foreground mb-4">
                  Most homeowners don&apos;t know their system&apos;s airflow rate or static pressure - and that&apos;s completely normal. Our certified technicians can capture every specification during a diagnostic visit and upload them directly to your dashboard.
                </p>
                <button
                  onClick={() => {
                    // Drop a one-shot prefill hint so the Schedule page
                    // lands with "System Diagnostic" preselected and the
                    // notes mentioning a MeasureQuick visit.
                    try {
                      sessionStorage.setItem("elevate-prefill-service", "System Diagnostic")
                      sessionStorage.setItem(
                        "elevate-prefill-notes",
                        "Requesting a MeasureQuick diagnostic — please capture full system specs (airflow, static pressure, temps).",
                      )
                    } catch {
                      // sessionStorage unavailable — the page will just
                      // open blank and the user can select manually
                    }
                    onNavigate?.("schedule")
                  }}
                  disabled={!onNavigate}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Phone size={16} />
                  Schedule a MeasureQuick Diagnostic
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Airflow & Temperature */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6">
          <h3 className="text-sm font-semibold text-foreground mb-1">Airflow & Temperature</h3>
          <p className="text-xs text-muted-foreground mb-5">
            Core measurements from your HVAC system
          </p>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
                <Wind size={14} />
                Airflow (CFM)
              </label>
              <input
                type="number"
                placeholder="e.g. 1200"
                value={specs.cfm || ""}
                onChange={(e) => onUpdate({ cfm: e.target.value ? Number(e.target.value) : undefined })}
                className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
              />
            </div>
            <div>
              <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
                <Gauge size={14} />
                Static Pressure (inWC)
              </label>
              <input
                type="number"
                step="0.1"
                placeholder="e.g. 0.5"
                value={specs.staticPressure || ""}
                onChange={(e) => onUpdate({ staticPressure: e.target.value ? Number(e.target.value) : undefined })}
                className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
              />
            </div>
            <div>
              <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
                <Thermometer size={14} />
                Supply Air Temp (°F)
              </label>
              <input
                type="number"
                placeholder="e.g. 55"
                value={specs.supplyTemp || ""}
                onChange={(e) => onUpdate({ supplyTemp: e.target.value ? Number(e.target.value) : undefined })}
                className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
              />
            </div>
            <div>
              <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
                <Thermometer size={14} />
                Return Air Temp (°F)
              </label>
              <input
                type="number"
                placeholder="e.g. 75"
                value={specs.returnTemp || ""}
                onChange={(e) => onUpdate({ returnTemp: e.target.value ? Number(e.target.value) : undefined })}
                className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
              />
            </div>
            <div>
              <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
                <Droplets size={14} />
                Supply Humidity (%)
              </label>
              <input
                type="number"
                placeholder="e.g. 50"
                value={specs.supplyHumidity || ""}
                onChange={(e) => onUpdate({ supplyHumidity: e.target.value ? Number(e.target.value) : undefined })}
                className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
              />
            </div>
            <div>
              <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
                <Droplets size={14} />
                Return Humidity (%)
              </label>
              <input
                type="number"
                placeholder="e.g. 55"
                value={specs.returnHumidity || ""}
                onChange={(e) => onUpdate({ returnHumidity: e.target.value ? Number(e.target.value) : undefined })}
                className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
              />
            </div>
          </div>
        </div>

        {/* System Type — must be picked BEFORE efficiency ratings so we know
            which ratings are even meaningful for this home. */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6">
          <h3 className="text-sm font-semibold text-foreground mb-1">System Type</h3>
          <p className="text-xs text-muted-foreground mb-5">
            What kind of HVAC system heats and cools your home? This determines which
            efficiency ratings apply to you.
          </p>

          <div className="grid md:grid-cols-2 gap-2">
            {systemTypeOptions.map((opt) => {
              const isSelected = specs.systemType === opt.value
              return (
                <button
                  key={opt.value}
                  onClick={() => onUpdate({ systemType: opt.value })}
                  className={cn(
                    "px-4 py-3 rounded-xl border text-left transition-all",
                    isSelected
                      ? "border-primary bg-primary/10"
                      : "border-border bg-secondary hover:border-primary/50"
                  )}
                >
                  <div className="text-sm font-medium text-foreground">{opt.label}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">{opt.desc}</div>
                </button>
              )
            })}
          </div>

          {specs.systemType && (
            <div className="mt-4 flex items-start gap-2 p-3 rounded-xl bg-secondary/50 border border-border/40">
              <Sparkles size={12} className="text-primary mt-0.5 shrink-0" />
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                {(() => {
                  const app = getApplicableMetrics(specs.systemType)
                  const parts: string[] = []
                  if (app.hasSeer2) parts.push("SEER2 (cooling)")
                  if (app.hasHspf2) parts.push("HSPF2 (heat pump)")
                  if (app.hasAfue) parts.push("AFUE (gas furnace)")
                  return `For this system type we track ${parts.join(", ")}.`
                })()}
              </p>
            </div>
          )}
        </div>

        {/* Equipment Details */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6">
          <h3 className="text-sm font-semibold text-foreground mb-1">Equipment Details</h3>
          <p className="text-xs text-muted-foreground mb-5">
            {specs.systemType
              ? "Enter the nameplate ratings from your equipment stickers. These don't require sensors — they're printed on the unit."
              : "Information about your HVAC equipment. Pick a system type above to see which ratings apply to you."}
          </p>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
                <Calendar size={14} />
                System Age (years)
              </label>
              <input
                type="number"
                placeholder="e.g. 8"
                value={specs.systemAge || ""}
                onChange={(e) => onUpdate({ systemAge: e.target.value ? Number(e.target.value) : undefined })}
                className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
              />
            </div>
            <div>
              <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
                <Filter size={14} />
                Filter Type
              </label>
              <select
                value={specs.filterType || ""}
                onChange={(e) => onUpdate({ filterType: e.target.value as typeof specs.filterType })}
                className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground focus:border-primary outline-none transition-colors"
              >
                <option value="">Select...</option>
                {filterOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
              {/* Quick cross-link to the IAQ Store for reordering. Only shown
                  when a nav callback is wired so the button is never dead. */}
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate("iaq-store")}
                  className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                >
                  Order new filters
                  <ChevronRight size={11} />
                </button>
              )}
            </div>
            {getApplicableMetrics(specs.systemType).hasSeer2 && (
              <div>
                <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
                  SEER2 Rating
                </label>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 15.2"
                  value={specs.seer2Rating || ""}
                  onChange={(e) => onUpdate({ seer2Rating: e.target.value ? Number(e.target.value) : undefined })}
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
                />
                <p className="text-[10px] text-muted-foreground mt-1">Off the AC nameplate sticker</p>
              </div>
            )}
            {getApplicableMetrics(specs.systemType).hasHspf2 && (
              <div>
                <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
                  HSPF2 Rating
                </label>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 8.8"
                  value={specs.hspf2Rating || ""}
                  onChange={(e) => onUpdate({ hspf2Rating: e.target.value ? Number(e.target.value) : undefined })}
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
                />
                <p className="text-[10px] text-muted-foreground mt-1">Off the heat pump nameplate</p>
              </div>
            )}
            {getApplicableMetrics(specs.systemType).hasAfue && (
              <div>
                <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
                  AFUE %
                </label>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 95"
                  value={specs.afueRating || ""}
                  onChange={(e) => onUpdate({ afueRating: e.target.value ? Number(e.target.value) : undefined })}
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
                />
                <p className="text-[10px] text-muted-foreground mt-1">
                  Off the furnace nameplate. Live verification needs a combustion analyzer / VIP sensor install.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Save */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground">Save your system specs</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Used by the Mechanical Engine and tailored ElevateAI advice.
            </p>
          </div>
          <SaveButton status={saveStatus} error={saveError} onClick={handleSave} />
        </div>
      </div>

      {/* Analysis Preview */}
      <div className="lg:col-span-5">
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6 sticky top-6">
          <h3 className="text-sm font-semibold text-foreground mb-4">System Analysis</h3>

          {analysis ? (
            <div className="flex flex-col gap-4">
              {/* Efficiency Score */}
              <div className="p-4 rounded-xl bg-secondary/50">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs text-muted-foreground">Operating Efficiency</span>
                  <span className={cn(
                    "text-xs font-medium px-2 py-0.5 rounded-full",
                    analysis.operatingEfficiency >= 85 ? "bg-[var(--elevate-green)]/20 text-[var(--elevate-green)]" :
                    analysis.operatingEfficiency >= 70 ? "bg-primary/20 text-primary" :
                    "bg-destructive/20 text-destructive"
                  )}>
                    {getEfficiencyLabel(analysis.operatingEfficiency)}
                  </span>
                </div>
                <div className="text-3xl font-bold text-foreground">{analysis.operatingEfficiency}%</div>
              </div>

              {/* Heat Analysis */}
              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Sensible Heat</span>
                  <span className="font-medium text-foreground">{analysis.sensibleHeat.toLocaleString()} BTU/hr</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Latent Heat</span>
                  <span className="font-medium text-foreground">{analysis.latentHeat.toLocaleString()} BTU/hr</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Total Capacity</span>
                  <span className="font-medium text-foreground">{analysis.totalHeat.toLocaleString()} BTU/hr</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Calculated Tonnage</span>
                  <span className="font-medium text-foreground">{analysis.calculatedTonnage} tons</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Temperature Delta</span>
                  <span className="font-medium text-foreground">{analysis.temperatureDelta}°F</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">SHR</span>
                  <span className="font-medium text-foreground">{analysis.sensibleHeatRatio}</span>
                </div>
              </div>

              {/* Status Indicators */}
              <div className="flex gap-2">
                <div className={cn(
                  "flex-1 p-3 rounded-xl text-center",
                  analysis.staticPressureStatus === "optimal" ? "bg-[var(--elevate-green)]/10" :
                  analysis.staticPressureStatus === "high" ? "bg-primary/10" :
                  "bg-destructive/10"
                )}>
                  <div className="text-xs text-muted-foreground mb-1">Static Pressure</div>
                  <div className={cn(
                    "text-sm font-medium capitalize",
                    analysis.staticPressureStatus === "optimal" ? "text-[var(--elevate-green)]" :
                    analysis.staticPressureStatus === "high" ? "text-primary" :
                    "text-destructive"
                  )}>
                    {analysis.staticPressureStatus}
                  </div>
                </div>
                <div className={cn(
                  "flex-1 p-3 rounded-xl text-center",
                  analysis.airflowStatus === "optimal" ? "bg-[var(--elevate-green)]/10" :
                  "bg-primary/10"
                )}>
                  <div className="text-xs text-muted-foreground mb-1">Airflow</div>
                  <div className={cn(
                    "text-sm font-medium capitalize",
                    analysis.airflowStatus === "optimal" ? "text-[var(--elevate-green)]" :
                    "text-primary"
                  )}>
                    {analysis.airflowStatus}
                  </div>
                </div>
              </div>

              {/* Alerts */}
              {analysis.alerts.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-foreground mb-2">Alerts</h4>
                  <div className="flex flex-col gap-2">
                    {analysis.alerts.map((alert, i) => (
                      <div
                        key={i}
                        className={cn(
                          "p-3 rounded-xl text-xs",
                          alert.severity === "critical" ? "bg-destructive/10 border border-destructive/30" :
                          alert.severity === "warning" ? "bg-primary/10 border border-primary/30" :
                          "bg-secondary border border-border"
                        )}
                      >
                        <div className="font-medium text-foreground mb-1">{alert.message}</div>
                        <div className="text-muted-foreground">{alert.action}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4 py-8">
              <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center">
                <Wrench size={24} className="text-muted-foreground" />
              </div>
              <p className="text-sm text-center text-muted-foreground">
                Enter your system specifications to see the mechanical analysis
              </p>
              <div className="text-xs text-muted-foreground text-center">
                Required: CFM, Supply Temp, Return Temp
              </div>
              {!hasComfortProfile && (
                <div className="p-3 rounded-xl bg-primary/10 text-xs text-center">
                  <span className="text-primary font-medium">Tip:</span>{" "}
                  <span className="text-muted-foreground">Complete your Comfort Profile first to set your target conditions</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ============================================================================
// ElevateAI Preferences Tab — adjustable personality for the chat assistant.
// Persists `response_length` and `response_tone` on the `users` row.
// ============================================================================

const RESPONSE_LENGTH_OPTIONS = [
  {
    value: "brief" as const,
    label: "Brief",
    description: "Short, to the point. 1-3 sentences.",
  },
  {
    value: "balanced" as const,
    label: "Balanced",
    description: "A conversational paragraph or two.",
  },
  {
    value: "detailed" as const,
    label: "Detailed",
    description: "Thorough explanations with context and next steps.",
  },
]

const RESPONSE_TONE_OPTIONS = [
  {
    value: "friendly" as const,
    label: "Friendly neighbor",
    description: "Warm, plain English. The default.",
  },
  {
    value: "plain" as const,
    label: '"Explain it to Mom"',
    description: "Zero jargon. Everyday words.",
  },
  {
    value: "technical" as const,
    label: "Technical",
    description: "Proper HVAC terminology, units, and specifics.",
  },
  {
    value: "coach" as const,
    label: "Coach",
    description: "Motivating and direct. Encourages DIY first.",
  },
]

function ElevateAIPreferencesTab() {
  const {
    aiPreferences,
    updateAIPreferences,
    saveAIPreferencesToDb,
    isAuthenticated,
    isDemo,
    isTestMode,
  } = useUserProfile()
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle")
  const [saveError, setSaveError] = useState<string | null>(null)

  async function handleSave() {
    if (!isAuthenticated || isDemo || isTestMode) {
      setSaveStatus("error")
      setSaveError(isDemo || isTestMode ? "Sign in to save your preferences" : "Not signed in")
      setTimeout(() => setSaveStatus("idle"), 3000)
      return
    }
    setSaveStatus("saving")
    setSaveError(null)
    const res = await saveAIPreferencesToDb()
    if (res.success) {
      setSaveStatus("saved")
      setTimeout(() => setSaveStatus("idle"), 2500)
    } else {
      setSaveStatus("error")
      setSaveError(res.error)
      setTimeout(() => setSaveStatus("idle"), 5000)
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 flex flex-col gap-4">
        {/* Intro */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
              <Sparkles size={18} className="text-primary" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-foreground">ElevateAI personality</h3>
              <p className="text-xs text-muted-foreground">
                Tailor how the assistant talks to you.
              </p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            These preferences apply to every ElevateAI reply, in both the floating chat
            bar and the Ask a Tech page.
          </p>
        </div>

        {/* Response length */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5 flex flex-col gap-3">
          <div>
            <h4 className="text-sm font-semibold text-foreground">Response length</h4>
            <p className="text-xs text-muted-foreground">How long should answers be?</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {RESPONSE_LENGTH_OPTIONS.map((opt) => {
              const isSelected = aiPreferences.responseLength === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateAIPreferences({ responseLength: opt.value })}
                  className={cn(
                    "flex flex-col items-start gap-1 p-3 rounded-xl border text-left transition-all",
                    isSelected
                      ? "border-primary bg-primary/10"
                      : "border-border bg-secondary hover:border-primary/50",
                  )}
                >
                  <span
                    className={cn(
                      "text-sm font-medium",
                      isSelected ? "text-foreground" : "text-foreground/90",
                    )}
                  >
                    {opt.label}
                  </span>
                  <span className="text-xs text-muted-foreground">{opt.description}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Response tone */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5 flex flex-col gap-3">
          <div>
            <h4 className="text-sm font-semibold text-foreground">Response tone</h4>
            <p className="text-xs text-muted-foreground">
              How technical or casual should ElevateAI sound?
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {RESPONSE_TONE_OPTIONS.map((opt) => {
              const isSelected = aiPreferences.responseTone === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateAIPreferences({ responseTone: opt.value })}
                  className={cn(
                    "flex flex-col items-start gap-1 p-3 rounded-xl border text-left transition-all",
                    isSelected
                      ? "border-primary bg-primary/10"
                      : "border-border bg-secondary hover:border-primary/50",
                  )}
                >
                  <span
                    className={cn(
                      "text-sm font-medium",
                      isSelected ? "text-foreground" : "text-foreground/90",
                    )}
                  >
                    {opt.label}
                  </span>
                  <span className="text-xs text-muted-foreground">{opt.description}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Save */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground">Save your preferences</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Future ElevateAI replies will match this style.
            </p>
          </div>
          <SaveButton status={saveStatus} error={saveError} onClick={handleSave} />
        </div>
      </div>

      {/* Preview */}
      <div className="lg:col-span-1">
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5 flex flex-col gap-3 sticky top-4">
          <div className="flex items-center gap-2">
            <Sparkles size={14} className="text-primary" />
            <h4 className="text-sm font-semibold text-foreground">Preview</h4>
          </div>
          <p className="text-xs text-muted-foreground">
            Example ElevateAI answer to{" "}
            <span className="text-foreground font-medium">{'"How often should I change my filter?"'}</span>
          </p>
          <div className="rounded-xl bg-secondary/70 border border-border p-3 text-xs text-foreground leading-relaxed whitespace-pre-line">
            {buildPreviewAnswer(aiPreferences.responseLength, aiPreferences.responseTone)}
          </div>
        </div>
      </div>
    </div>
  )
}

function buildPreviewAnswer(
  length: AIPreferences["responseLength"],
  tone: AIPreferences["responseTone"],
): string {
  // Hardcoded representative samples so users can feel the difference before saving.
  const byTone: Record<AIPreferences["responseTone"], Record<AIPreferences["responseLength"], string>> = {
    friendly: {
      brief: "Every 30 to 90 days. Sooner if you have pets or allergies.",
      balanced:
        "Plan on swapping your filter every 30-90 days. If you have pets, allergies, or it's been a dusty stretch in Wichita, lean toward the shorter end. A clean filter keeps airflow healthy and your system happier.",
      detailed:
        "A good rule of thumb in Wichita is every 30-90 days. Households with pets, allergies, or heavy-use seasons (peak summer, peak winter) should check monthly. Hold the filter up to a light - if you can't see through it, swap it. Skipping changes restricts airflow, which forces your blower to work harder, shortens the life of your system, and can even freeze the evaporator coil. Tip: buy a multi-pack and write the date on the edge of each one.",
    },
    plain: {
      brief: "Every 1 to 3 months. More often if you have pets.",
      balanced:
        "Change it every one to three months. If you have pets or allergies, check it monthly. Hold it up to a light - if you can't see through it, it's time for a new one.",
      detailed:
        "Most people should change the air filter every one to three months. Check it every month if you have pets, kids with allergies, or it's been really hot or cold (your system runs more then). An easy test: hold the old filter up to a lamp. If light doesn't shine through, swap it. A dirty filter makes your system work harder, which costs you money and wears it out faster.",
    },
    technical: {
      brief:
        "30-90 days. Monitor pressure drop; replace when static pressure exceeds 0.3 inWC across the filter.",
      balanced:
        "Standard pleated MERV 8-13 filters last 30-90 days. Monitor pressure drop: replace when Δp across the filter exceeds ~0.3 inWC, or when total external static pressure exceeds 0.5 inWC. Shorter intervals for homes with pets, higher MERV ratings, or >800 CFM airflow demand.",
      detailed:
        "Industry guidance: 30-90 days for residential 1-2\" pleated filters at MERV 8-13. The better metric is pressure drop across the media: target <0.3 inWC Δp, with total external static pressure <0.5 inWC. Higher MERV ratings (13+) increase initial Δp and load faster - verify your blower's fan curve can handle it. Homes with >2 ACH infiltration, multiple pets, or zoning systems with variable airflow should inspect monthly. Document static pressure at each change to track filter loading trends over time.",
    },
    coach: {
      brief: "Every 30 days, set a reminder. You've got this.",
      balanced:
        "Set a 30-day reminder on your phone right now - seriously, do it before you forget. Changing your filter is the single cheapest thing you can do to protect your system. It takes 60 seconds and saves hundreds in energy and repairs.",
      detailed:
        "Here's your move: grab your phone and set a recurring 30-day reminder titled \"Check filter.\" When it buzzes, walk to the return, pull the filter, and hold it up to a light. Can't see through it? Swap it. It takes a minute and saves you hundreds in energy costs and repairs over a year. Bonus: buy a pack of 6 filters, stash them near the return, write the date on each. When you slide the new one in, you just beat 80% of homeowners who forget. That's a win.",
    },
  }
  return byTone[tone][length]
}
