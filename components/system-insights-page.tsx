"use client"

import { useState } from "react"
import { useUserProfile } from "@/lib/user-profile-context"
import { getEfficiencyLabel } from "@/lib/hvac-math"
import { cn } from "@/lib/utils"
import { LockedPreviewOverlay } from "@/components/locked-preview-overlay"
import { VipInfoDialog } from "@/components/vip-info-dialog"
import {
  Activity,
  Thermometer,
  Gauge,
  BarChart3,
  AlertTriangle,
  ArrowRight,
  Wrench,
  Zap,
  Lock,
} from "lucide-react"

interface SystemInsightsPageProps {
  onNavigate: (page: string) => void
  /**
   * When true, renders the page with representative sample data behind a
   * blurred "Unlock with VIP" overlay. Used for the free-tier preview so
   * users can SEE the value of upgrading instead of hitting a setup wall.
   */
  locked?: boolean
}

/**
 * Illustrative sample data rendered when the page is locked. Shaped to match
 * the real `mechanicalAnalysis` and `systemSpecs` objects the page consumes
 * so the same UI renders without conditional branches for layout.
 */
const SAMPLE_MECHANICAL_ANALYSIS = {
  sensibleHeat: 24000,
  latentHeat: 6000,
  totalHeat: 30000,
  sensibleHeatRatio: 0.8,
  grainDepression: 18.5,
  moistureRemovalRate: 1.4,
  temperatureDelta: 20,
  calculatedTonnage: 2.5,
  staticPressureStatus: "high" as const,
  airflowStatus: "optimal" as const,
  operatingEfficiency: 78,
  alerts: [
    {
      severity: "warning" as const,
      code: "SP-HIGH",
      message: "Static pressure trending above manufacturer spec",
      action: "Recommend filter check and duct inspection on next visit.",
    },
    {
      severity: "info" as const,
      code: "SEER-OK",
      message: "Cooling efficiency within expected range for your system age",
      action: "No action needed. Continue regular maintenance.",
    },
  ],
}

const SAMPLE_SYSTEM_SPECS = {
  cfm: 1150,
  supplyTemp: 56,
  returnTemp: 76,
  supplyHumidity: 52,
  returnHumidity: 58,
  staticPressure: 0.72,
  systemAge: 6,
}

export function SystemInsightsPage({ onNavigate, locked = false }: SystemInsightsPageProps) {
  const profile = useUserProfile()

  // Drives the shared VIP info + countdown modal used across the app
  // (Utility Tools, Coupons, Settings, etc.). Branching inside
  // VipInfoDialog handles tier-specific copy — free users see the $49
  // reservation sell, paid users see the live launch countdown + email
  // opt-in — so this page doesn't need to know which variant to show.
  const [vipOpen, setVipOpen] = useState(false)

  // When locked we substitute sample shapes so the full UI still renders
  // behind the overlay — the whole point of the preview is to show off
  // what the page looks like populated.
  const mechanicalAnalysis = locked ? SAMPLE_MECHANICAL_ANALYSIS : profile.mechanicalAnalysis
  const hasCompletedSystemSpecs = locked ? true : profile.hasCompletedSystemSpecs
  const systemSpecs = locked ? SAMPLE_SYSTEM_SPECS : profile.systemSpecs

  // Only the unlocked (real) flow shows the "Complete your system setup" wall.
  // Locked previews never redirect users to My System — the CTA to upgrade
  // lives in the overlay instead.
  if (!hasCompletedSystemSpecs) {
    return (
      <div className="p-4 lg:p-6 flex flex-col gap-6">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
            <BarChart3 size={18} className="text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">System Insights</h2>
            <p className="text-xs text-muted-foreground">Mechanical telemetry and diagnostics</p>
          </div>
        </div>

        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center mx-auto mb-4">
            <Wrench size={28} className="text-muted-foreground" />
          </div>
          <h3 className="text-lg font-semibold text-foreground mb-2">Complete Your System Setup</h3>
          <p className="text-sm text-muted-foreground mb-6 max-w-md mx-auto">
            To view system insights and diagnostics, we need your HVAC system specifications. This helps Elevate provide accurate analysis.
          </p>
          <button
            onClick={() => onNavigate("my-system")}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-opacity"
          >
            Go to My System
            <ArrowRight size={16} />
          </button>
        </div>

        {/* Preview of what they'll see */}
        <div className="rounded-2xl border border-border/60 bg-secondary/30 p-5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">What you'll unlock</h4>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { icon: Thermometer, label: "Temperature Trends" },
              { icon: Gauge, label: "Static Pressure Monitoring" },
              { icon: Zap, label: "Power Consumption Tracking" },
              { icon: Activity, label: "Runtime Analysis" },
            ].map((item, i) => (
              <div key={i} className="flex items-center gap-3 p-3 rounded-xl bg-card/60">
                <item.icon size={16} className="text-muted-foreground" />
                <span className="text-sm text-muted-foreground">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  const body = (
    <div className="p-4 lg:p-6 flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
            <BarChart3 size={18} className="text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">System Insights</h2>
            <p className="text-xs text-muted-foreground">Mechanical analysis from your system specs</p>
          </div>
        </div>
        {mechanicalAnalysis && (
          <div className={cn(
            "px-3 py-1.5 rounded-full text-xs font-semibold",
            mechanicalAnalysis.operatingEfficiency >= 85 
              ? "bg-[var(--elevate-green)]/20 text-[var(--elevate-green)]"
              : mechanicalAnalysis.operatingEfficiency >= 70
              ? "bg-primary/20 text-primary"
              : "bg-destructive/20 text-destructive"
          )}>
            {getEfficiencyLabel(mechanicalAnalysis.operatingEfficiency)} Efficiency
          </div>
        )}
      </div>

      {/* Mechanical Analysis Summary */}
      {mechanicalAnalysis && (
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">Mechanical Analysis</h3>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-secondary/50">
              <p className="text-xs text-muted-foreground mb-1">Sensible Heat</p>
              <p className="text-xl font-bold text-foreground">{mechanicalAnalysis.sensibleHeat.toLocaleString()}</p>
              <p className="text-[10px] text-muted-foreground">BTU/hr</p>
            </div>
            <div className="p-4 rounded-xl bg-secondary/50">
              <p className="text-xs text-muted-foreground mb-1">Latent Heat</p>
              <p className="text-xl font-bold text-foreground">{mechanicalAnalysis.latentHeat.toLocaleString()}</p>
              <p className="text-[10px] text-muted-foreground">BTU/hr</p>
            </div>
            <div className="p-4 rounded-xl bg-secondary/50">
              <p className="text-xs text-muted-foreground mb-1">Calculated Tonnage</p>
              <p className="text-xl font-bold text-foreground">{mechanicalAnalysis.calculatedTonnage}</p>
              <p className="text-[10px] text-muted-foreground">tons</p>
            </div>
            <div className="p-4 rounded-xl bg-secondary/50">
              <p className="text-xs text-muted-foreground mb-1">SHR</p>
              <p className="text-xl font-bold text-foreground">{mechanicalAnalysis.sensibleHeatRatio}</p>
              <p className="text-[10px] text-muted-foreground">sensible heat ratio</p>
            </div>
          </div>

          {/* Status indicators */}
          <div className="flex gap-3 mt-4">
            <div className={cn(
              "flex-1 flex items-center justify-between p-3 rounded-xl",
              mechanicalAnalysis.staticPressureStatus === "optimal" 
                ? "bg-[var(--elevate-green)]/10" 
                : mechanicalAnalysis.staticPressureStatus === "high"
                ? "bg-primary/10"
                : "bg-destructive/10"
            )}>
              <div className="flex items-center gap-2">
                <Gauge size={14} className={
                  mechanicalAnalysis.staticPressureStatus === "optimal" 
                    ? "text-[var(--elevate-green)]" 
                    : mechanicalAnalysis.staticPressureStatus === "high"
                    ? "text-primary"
                    : "text-destructive"
                } />
                <span className="text-xs text-foreground">Static Pressure</span>
              </div>
              <span className={cn(
                "text-xs font-semibold capitalize",
                mechanicalAnalysis.staticPressureStatus === "optimal" 
                  ? "text-[var(--elevate-green)]" 
                  : mechanicalAnalysis.staticPressureStatus === "high"
                  ? "text-primary"
                  : "text-destructive"
              )}>
                {mechanicalAnalysis.staticPressureStatus}
              </span>
            </div>
            <div className={cn(
              "flex-1 flex items-center justify-between p-3 rounded-xl",
              mechanicalAnalysis.airflowStatus === "optimal" 
                ? "bg-[var(--elevate-green)]/10" 
                : "bg-primary/10"
            )}>
              <div className="flex items-center gap-2">
                <Activity size={14} className={
                  mechanicalAnalysis.airflowStatus === "optimal" 
                    ? "text-[var(--elevate-green)]" 
                    : "text-primary"
                } />
                <span className="text-xs text-foreground">Airflow</span>
              </div>
              <span className={cn(
                "text-xs font-semibold capitalize",
                mechanicalAnalysis.airflowStatus === "optimal" 
                  ? "text-[var(--elevate-green)]" 
                  : "text-primary"
              )}>
                {mechanicalAnalysis.airflowStatus}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Snapshot readings from system specs (one-time, not live) */}
      {systemSpecs && (systemSpecs.supplyTemp !== undefined || systemSpecs.returnTemp !== undefined) && (
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Spec Snapshot
            </h3>
            <span className="text-[10px] text-muted-foreground">
              From your last entered specs
            </span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-secondary/50">
              <div className="flex items-center gap-2 mb-1">
                <Thermometer size={14} className="text-[var(--elevate-blue)]" />
                <span className="text-[10px] text-muted-foreground uppercase">Supply Temp</span>
              </div>
              <span className="text-xl font-bold text-foreground">
                {systemSpecs.supplyTemp !== undefined ? `${systemSpecs.supplyTemp}°F` : "—"}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-secondary/50">
              <div className="flex items-center gap-2 mb-1">
                <Thermometer size={14} className="text-primary" />
                <span className="text-[10px] text-muted-foreground uppercase">Return Temp</span>
              </div>
              <span className="text-xl font-bold text-foreground">
                {systemSpecs.returnTemp !== undefined ? `${systemSpecs.returnTemp}°F` : "—"}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-secondary/50">
              <div className="flex items-center gap-2 mb-1">
                <Gauge size={14} className="text-accent" />
                <span className="text-[10px] text-muted-foreground uppercase">Static Pressure</span>
              </div>
              <span className="text-xl font-bold text-foreground">
                {systemSpecs.staticPressure !== undefined
                  ? `${systemSpecs.staticPressure.toFixed(2)} inWC`
                  : "—"}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-secondary/50">
              <div className="flex items-center gap-2 mb-1">
                <Activity size={14} className="text-elevate-green" />
                <span className="text-[10px] text-muted-foreground uppercase">Airflow</span>
              </div>
              <span className="text-xl font-bold text-foreground">
                {systemSpecs.cfm !== undefined ? `${systemSpecs.cfm} CFM` : "—"}
              </span>
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground mt-3 leading-relaxed">
            These are the values you (or your tech) entered. They don&apos;t update automatically —
            retest and re-enter after service to keep the mechanical analysis accurate.
          </p>
        </div>
      )}

      {/* Locked telemetry section — honest about what needs hardware */}
      <div className="rounded-2xl border border-dashed border-border bg-secondary/30 p-6">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-secondary flex items-center justify-center shrink-0">
            <Lock size={18} className="text-muted-foreground" />
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-semibold text-foreground mb-1">
              Live telemetry needs Elevate VIP sensors
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed max-w-xl">
              24-hour charts for temperature, static pressure, power draw, and runtime all require
              physical sensors on your air handler (power meter, supply/return probes, and a
              thermostat runtime relay). Once the hardware is installed, these trends populate automatically
              and drive the weather-normalized efficiency audit in Utility Tools.
            </p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2 mt-4">
              {[
                { icon: Thermometer, label: "Temperature Trends" },
                { icon: Gauge, label: "Static Pressure" },
                { icon: Zap, label: "Power Consumption" },
                { icon: Activity, label: "Runtime %" },
              ].map((item, i) => (
                <div
                  key={i}
                  className="flex items-center gap-2 p-2.5 rounded-xl bg-card/60 border border-border/60"
                >
                  <item.icon size={14} className="text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">{item.label}</span>
                </div>
              ))}
            </div>
            <button
              onClick={() => setVipOpen(true)}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              Request VIP Install
              <ArrowRight size={12} />
            </button>
          </div>
        </div>
      </div>

      {/* Alerts from mechanical analysis */}
      {mechanicalAnalysis && mechanicalAnalysis.alerts.length > 0 && (
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5">
          <h3 className="text-sm font-semibold text-foreground mb-4">System Alerts</h3>
          <div className="flex flex-col gap-2">
            {mechanicalAnalysis.alerts.map((alert, i) => (
              <div 
                key={i} 
                className={cn(
                  "p-4 rounded-xl border",
                  alert.severity === "critical" ? "bg-destructive/10 border-destructive/30" :
                  alert.severity === "warning" ? "bg-primary/10 border-primary/30" :
                  "bg-secondary border-border"
                )}
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle size={16} className={cn(
                    "mt-0.5 shrink-0",
                    alert.severity === "critical" ? "text-destructive" :
                    alert.severity === "warning" ? "text-primary" :
                    "text-muted-foreground"
                  )} />
                  <div>
                    <p className="text-sm font-medium text-foreground">{alert.message}</p>
                    <p className="text-xs text-muted-foreground mt-1">{alert.action}</p>
                    <span className="inline-block mt-2 text-[10px] font-mono text-muted-foreground bg-secondary px-2 py-0.5 rounded">
                      {alert.code}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Shared VIP info + reservation chain used by the Request VIP Install
          CTA in the locked telemetry card. Auto-branches on tier:
            - Free (not reserved) → $49 reservation sell + funnel
            - Paid (already reserved) → live launch countdown + email opt-in
          Mounted here so the portal lives inside the page tree but opens
          cleanly on top of the LockedPreviewOverlay for free users and on
          top of the raw body for paid users. */}
      <VipInfoDialog open={vipOpen} onOpenChange={setVipOpen} />
    </div>
  )

  // Free-tier users get the same body wrapped in the blur/unlock overlay.
  // Paid users get the body directly. Keeping this branching at the very
  // end of render means the layout/spacing logic is shared between both.
  if (locked) {
    return (
      <LockedPreviewOverlay
        featureName="System Insights"
        pitch="Track your HVAC system's live mechanical health — airflow, static pressure, runtime, and efficiency — so you catch issues before they become repair bills."
        highlights={[
          "Real-time sensible and latent heat load analysis",
          "Static pressure and airflow diagnostics from your actual ductwork",
          "MeasureQuick-verified specs captured during pro installation",
          "Alerts when operating efficiency drifts from your system's baseline",
        ]}
      >
        {body}
      </LockedPreviewOverlay>
    )
  }

  return body
}
