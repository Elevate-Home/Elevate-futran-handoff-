"use client"

import { useState } from "react"
import { useUserProfile } from "@/lib/user-profile-context"
import { isPaidTier } from "@/lib/tier-label"
import { saveUtilityPreferences } from "@/app/actions/settings"
import { cn } from "@/lib/utils"
import { VipInfoDialog } from "@/components/vip-info-dialog"
import {
  Zap,
  DollarSign,
  Thermometer,
  Droplets,
  TrendingDown,
  ArrowRight,
  ToggleLeft,
  ToggleRight,
  Info,
  Wind,
  Loader2,
  Check,
} from "lucide-react"
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  ReferenceLine,
  Cell,
} from "recharts"

/* ---- Evergy Time-of-Use rate schedule (real Kansas market data) ----
 * We only visualize the RATE SCHEDULE here. We do NOT fabricate per-hour
 * cost, kWh, or savings numbers — those require a VIP power sensor which
 * the homeowner does not own yet.
 */
const rateSchedule = Array.from({ length: 24 }, (_, i) => {
  const isPeak = i >= 16 && i < 20 // 4 PM - 8 PM weekdays summer
  return {
    hour: `${i}:00`,
    rate: isPeak ? 0.22 : 0.09,
    isPeak,
  }
})

export function UtilityToolsPage() {
  const { tier, utilityPreferences, updateUtilityPreferences } = useUserProfile()
  const isPaid = isPaidTier(tier)
  const preCoolEnabled = utilityPreferences.peakDodgerPreCool
  const [activeTab, setActiveTab] = useState<"peak" | "cost" | "audit" | "humidity">("peak")
  const [preCoolSaveStatus, setPreCoolSaveStatus] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  )
  const [preCoolSaveError, setPreCoolSaveError] = useState<string | null>(null)
  // Drives the VIP info + reservation chain for the VIP install CTAs
  // inside the locked Live Cost and Efficiency Audit tabs.
  const [vipOpen, setVipOpen] = useState(false)

  async function handleTogglePreCool() {
    const nextValue = !preCoolEnabled
    // Optimistic UI; the toggle flips instantly while we persist.
    updateUtilityPreferences({ peakDodgerPreCool: nextValue })
    setPreCoolSaveStatus("saving")
    setPreCoolSaveError(null)

    const res = await saveUtilityPreferences({ peakDodgerPreCool: nextValue })
    if (res.success) {
      setPreCoolSaveStatus("saved")
      setTimeout(() => setPreCoolSaveStatus("idle"), 2000)
    } else {
      // Revert so the UI never lies about what's saved.
      updateUtilityPreferences({ peakDodgerPreCool: !nextValue })
      setPreCoolSaveStatus("error")
      setPreCoolSaveError(res.error)
      setTimeout(() => setPreCoolSaveStatus("idle"), 5000)
    }
  }

  const tabs = [
    { id: "peak" as const, label: "Peak Dodger", icon: Zap, color: "text-accent" },
    { id: "cost" as const, label: "Live Cost", icon: DollarSign, color: "text-elevate-green" },
    { id: "audit" as const, label: "Efficiency Audit", icon: TrendingDown, color: "text-elevate-blue" },
    { id: "humidity" as const, label: "Humidity Advisor", icon: Droplets, color: "text-primary" },
  ]

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-accent/10 flex items-center justify-center">
          <Zap size={18} className="text-accent" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-foreground">Utility Tools</h2>
          <p className="text-xs text-muted-foreground">Save money and optimize your HVAC with local utility intelligence</p>
        </div>
      </div>

      {/* Manual input banner for free users */}
      {!isPaid && (
        <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 flex items-start gap-3">
          <Info size={16} className="text-primary mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-foreground">Manual Input Mode</p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {"Since your system isn't monitored by Elevate VIP sensors, you can manually enter your readings. Upgrade to VIP for automatic, real-time data."}
            </p>
          </div>
        </div>
      )}

      {/* Tab Navigation */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-all",
              activeTab === t.id
                ? "bg-card border border-border shadow-sm text-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-secondary"
            )}
          >
            <t.icon size={16} className={activeTab === t.id ? t.color : ""} />
            {t.label}
          </button>
        ))}
      </div>

      {/* ==== PEAK DODGER ==== */}
      {activeTab === "peak" && (
        <div className="flex flex-col gap-4">
          {/* TOU Timeline */}
          <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Evergy Peak Pricing Timeline</h3>
                <p className="text-xs text-muted-foreground">Rates are highest 4 PM - 8 PM during summer</p>
              </div>
              <div className="flex items-center gap-3 text-[10px]">
                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-elevate-green" />Off-Peak $0.09/kWh</span>
                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-destructive" />Peak $0.22/kWh</span>
              </div>
            </div>

            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rateSchedule}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="hour" tick={{ fontSize: 9, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} interval={3} />
                  <YAxis
                    tick={{ fontSize: 9, fill: "var(--muted-foreground)" }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => `$${v.toFixed(2)}`}
                    domain={[0, 0.25]}
                  />
                  <Tooltip
                    contentStyle={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 11 }}
                    formatter={(value: number, _name, ctx) => [
                      `$${value.toFixed(2)} / kWh`,
                      ctx?.payload?.isPeak ? "Peak rate" : "Off-peak rate",
                    ]}
                  />
                  <ReferenceLine x="16:00" stroke="var(--destructive)" strokeDasharray="3 3" label={{ value: "Peak Start", fontSize: 9, fill: "var(--destructive)" }} />
                  <ReferenceLine x="20:00" stroke="var(--destructive)" strokeDasharray="3 3" label={{ value: "Peak End", fontSize: 9, fill: "var(--destructive)" }} />
                  <Bar dataKey="rate" radius={[4, 4, 0, 0]}>
                    {rateSchedule.map((entry, i) => (
                      <Cell key={i} fill={entry.isPeak ? "var(--destructive)" : "var(--elevate-green)"} opacity={0.8} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="text-[11px] text-muted-foreground mt-3 leading-relaxed">
              This chart shows Evergy&apos;s Time-of-Use rate schedule, not your personal usage. Per-hour cost tracking requires the Elevate VIP power monitor.
            </p>
          </div>

          {/* Pre-Cool Toggle */}
          <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-accent/10 flex items-center justify-center">
                  <Thermometer size={22} className="text-accent" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Enable Evergy Peak Pre-Cooling</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed max-w-sm">
                    {"Pre-cool your home to 68\u00b0F at 2 PM when power is cheap, then coast through the 4-8 PM peak window."}
                  </p>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <button
                  type="button"
                  role="switch"
                  aria-checked={preCoolEnabled}
                  aria-label="Toggle peak pre-cooling"
                  disabled={preCoolSaveStatus === "saving"}
                  onClick={handleTogglePreCool}
                  className="disabled:opacity-60"
                >
                  {preCoolEnabled ? (
                    <ToggleRight size={40} className="text-elevate-green" />
                  ) : (
                    <ToggleLeft size={40} className="text-muted-foreground" />
                  )}
                </button>
                {preCoolSaveStatus === "saving" && (
                  <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <Loader2 size={10} className="animate-spin" /> Saving
                  </div>
                )}
                {preCoolSaveStatus === "saved" && (
                  <div className="flex items-center gap-1 text-[10px] text-[var(--elevate-green)]">
                    <Check size={10} /> Saved
                  </div>
                )}
              </div>
            </div>
            {preCoolSaveStatus === "error" && preCoolSaveError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs leading-relaxed text-destructive"
              >
                <div className="font-semibold mb-0.5">Could not save preference</div>
                <div className="text-destructive/90 break-words">{preCoolSaveError}</div>
              </div>
            )}
            {preCoolEnabled && (
              <div className="mt-4 p-4 rounded-xl bg-elevate-green/10 border border-elevate-green/20">
                <p className="text-sm text-elevate-green font-medium">Pre-Cooling Enabled</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {"Estimated savings: ~$30/month during summer peak season. Your system will begin cooling to 68\u00b0F at 2:00 PM daily."}
                </p>
              </div>
            )}
          </div>

          {/* What pre-cooling typically saves (industry average, not per-user sensor data) */}
          <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-elevate-green/10 flex items-center justify-center shrink-0">
                <TrendingDown size={18} className="text-elevate-green" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground">Typical pre-cooler savings</p>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  Evergy peak pricing (4-8 PM) is ~2.4x the off-peak rate. Households that pre-cool during the cheap window save roughly <span className="font-semibold text-elevate-green">$20-40/month</span> during summer, according to Evergy&apos;s own TOU program data. Your actual savings depend on home size, insulation, and thermostat setpoint.
                </p>
                <p className="text-[11px] text-muted-foreground mt-2">
                  Install the Elevate VIP power monitor to see your specific dollars saved each month.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==== LIVE COST TRACKER — locked until VIP power monitor is installed ==== */}
      {activeTab === "cost" && (
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6">
            <h3 className="text-sm font-semibold text-foreground mb-1">Live Dollar Translation</h3>
            <p className="text-xs text-muted-foreground mb-5 leading-relaxed max-w-lg">
              Turns your HVAC&apos;s actual power draw into real dollars using the current Evergy rate.
              This tile updates minute-by-minute once a power sensor is installed.
            </p>

            <div className="rounded-xl border border-dashed border-border bg-secondary/40 p-8 text-center">
              <div className="w-12 h-12 rounded-full bg-secondary flex items-center justify-center mx-auto mb-3">
                <DollarSign size={22} className="text-muted-foreground" />
              </div>
              <p className="text-sm font-semibold text-foreground">Sensor data required</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed max-w-sm mx-auto">
                Live cost tracking reads real-time amperage from an Elevate VIP power monitor on your air handler. Once installed, today&apos;s cost, hourly breakdown, and neighbor comparisons appear here automatically.
              </p>
              <button
                onClick={() => setVipOpen(true)}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                Request VIP Install
                <ArrowRight size={12} />
              </button>
            </div>
          </div>

          {/* What we DO know: the Evergy rate schedule */}
          <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">Current Evergy Rate Schedule</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-4 rounded-xl bg-elevate-green/10 border border-elevate-green/20">
                <p className="text-[10px] uppercase tracking-wider text-elevate-green font-semibold mb-1">Off-Peak</p>
                <p className="text-2xl font-bold text-foreground">$0.09<span className="text-sm font-normal text-muted-foreground">/kWh</span></p>
                <p className="text-[11px] text-muted-foreground mt-1">8 PM - 4 PM daily</p>
              </div>
              <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20">
                <p className="text-[10px] uppercase tracking-wider text-destructive font-semibold mb-1">Peak</p>
                <p className="text-2xl font-bold text-foreground">$0.22<span className="text-sm font-normal text-muted-foreground">/kWh</span></p>
                <p className="text-[11px] text-muted-foreground mt-1">4 PM - 8 PM weekdays, summer</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==== WEATHER-NORMALIZED AUDIT — locked until we have runtime history ==== */}
      {activeTab === "audit" && (
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6">
            <h3 className="text-sm font-semibold text-foreground mb-1">Weather-Normalized Efficiency Audit</h3>
            <p className="text-xs text-muted-foreground mb-5 leading-relaxed max-w-lg">
              We compare your HVAC runtime against outdoor temperature severity (Heating Degree Days) to detect efficiency loss over time. When your furnace runs 7 hours on a day it should have run 4, that&apos;s a clogged filter or failing motor waving at us.
            </p>

            <div className="rounded-xl border border-dashed border-border bg-secondary/40 p-8 text-center">
              <div className="w-12 h-12 rounded-full bg-secondary flex items-center justify-center mx-auto mb-3">
                <TrendingDown size={22} className="text-muted-foreground" />
              </div>
              <p className="text-sm font-semibold text-foreground">Needs runtime history</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed max-w-md mx-auto">
                This audit compares day-over-day HVAC runtime against Wichita weather station HDD data. It needs an Elevate VIP thermostat runtime relay to log cycles, plus ~30 days of history before a trend is meaningful. Once active, anomalies (like a 40% runtime jump at the same outdoor temp) will surface here as service recommendations.
              </p>
              <button
                onClick={() => setVipOpen(true)}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                Request VIP Install
                <ArrowRight size={12} />
              </button>
            </div>
          </div>

          {/* What we CAN tell you right now, honestly */}
          <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">Meanwhile, the filter rule of thumb</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Without sensors, the single best preventive move is changing your air filter every 30-90 days (sooner with pets or during peak seasons). A clogged filter is the #1 cause of the kind of efficiency loss this audit is designed to catch.
            </p>
          </div>
        </div>
      )}

      {/* ==== HUMIDITY ADVISOR — manual input mode ==== */}
      {activeTab === "humidity" && (
        <HumidityAdvisor />
      )}

      {/* VIP info + reservation chain used by the VIP install CTAs.
          Auto-chains into VipReservationDialog which prefills name/email
          and generates a password before handing off to the same preorder
          funnel success state. */}
      <VipInfoDialog open={vipOpen} onOpenChange={setVipOpen} />
    </div>
  )
}

/* ==========================================================================
 * HumidityAdvisor
 *
 * Until there's a real indoor hygrometer sensor feed, the advisor is a manual
 * input tool: the user types the reading off their thermostat, and we run
 * honest comfort-zone math against their Happy Number preferences.
 *
 * Kansas summer humidity math:
 *   - Comfort band: 68-76°F @ 30-50% RH (ASHRAE 55 simplified)
 *   - "Sticky" flag: indoor RH > 55% at any indoor temp
 *   - "Dry" flag: indoor RH < 25%
 * ========================================================================== */
function HumidityAdvisor() {
  const { comfortProfile } = useUserProfile()
  const [indoorTemp, setIndoorTemp] = useState<string>("")
  const [indoorRH, setIndoorRH] = useState<string>("")

  const temp = indoorTemp ? Number(indoorTemp) : null
  const rh = indoorRH ? Number(indoorRH) : null
  const hasReading = temp !== null && rh !== null && !Number.isNaN(temp) && !Number.isNaN(rh)

  const preferredTemp = comfortProfile.preferredTemp ?? 72
  const preferredHumidity = comfortProfile.preferredHumidity ?? 45

  // Comfort zone bounds (°F, %RH)
  const COMFORT_TEMP_MIN = 68
  const COMFORT_TEMP_MAX = 76
  const COMFORT_RH_MIN = 30
  const COMFORT_RH_MAX = 50

  const inZone =
    hasReading &&
    temp! >= COMFORT_TEMP_MIN &&
    temp! <= COMFORT_TEMP_MAX &&
    rh! >= COMFORT_RH_MIN &&
    rh! <= COMFORT_RH_MAX

  const isSticky = hasReading && rh! > 55
  const isDry = hasReading && rh! < 25

  let advice: { title: string; body: string; tone: "green" | "primary" | "accent" } | null = null
  if (hasReading) {
    if (isSticky) {
      advice = {
        title: "Your home feels sticky",
        body: `Indoor humidity of ${rh}% is above the comfort band. Drop the thermostat to ${preferredTemp - 2}°F for about an hour to force the AC to dehumidify, then raise it back to your ${preferredTemp}°F setpoint. If this happens often, a whole-home dehumidifier is cheaper to run than overcooling.`,
        tone: "primary",
      }
    } else if (isDry) {
      advice = {
        title: "Your home feels dry",
        body: `Indoor humidity of ${rh}% is below the comfort band — common in Kansas winters. Consider a whole-home humidifier, or run a portable one in the bedroom to get back to 30-40% RH.`,
        tone: "accent",
      }
    } else if (inZone) {
      advice = {
        title: "You're in the comfort zone",
        body: `${temp}°F at ${rh}% RH is right where most families feel best. Your Happy Number target is ${preferredTemp}°F at ${preferredHumidity}% RH — keep doing what you're doing.`,
        tone: "green",
      }
    } else {
      advice = {
        title: "Close, but not in the comfort band",
        body: `Target is 68-76°F at 30-50% RH. You're at ${temp}°F / ${rh}% RH. Small setpoint adjustments should bring you back in range.`,
        tone: "accent",
      }
    }
  }

  // Map reading to comfort-zone SVG coordinates (for the "YOU" dot)
  // X axis: 60-85°F → 40-380 px, Y axis: 10-80% RH → 180-20 px (inverted)
  const dotX = hasReading ? 40 + ((Math.min(Math.max(temp!, 60), 85) - 60) / 25) * 340 : null
  const dotY = hasReading ? 180 - ((Math.min(Math.max(rh!, 10), 80) - 10) / 70) * 160 : null

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6">
        <h3 className="text-sm font-semibold text-foreground mb-1">Kansas Humidity Enthalpy Advisor</h3>
        <p className="text-xs text-muted-foreground mb-5 leading-relaxed max-w-lg">
          75°F at 30% RH feels great. 75°F at 80% RH is miserable. Grab the reading off your
          thermostat or hygrometer and we&apos;ll tell you where you sit relative to the comfort band.
        </p>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
              <Thermometer size={14} className="text-accent" />
              Indoor Temp (°F)
            </label>
            <input
              type="number"
              inputMode="decimal"
              placeholder="e.g. 74"
              value={indoorTemp}
              onChange={(e) => setIndoorTemp(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
            />
          </div>
          <div>
            <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
              <Droplets size={14} className="text-elevate-blue" />
              Indoor Humidity (%)
            </label>
            <input
              type="number"
              inputMode="decimal"
              placeholder="e.g. 55"
              value={indoorRH}
              onChange={(e) => setIndoorRH(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors"
            />
          </div>
        </div>

        {advice && (
          <div
            className={cn(
              "mt-5 p-4 rounded-xl border flex items-start gap-3",
              advice.tone === "green" && "bg-elevate-green/10 border-elevate-green/20",
              advice.tone === "primary" && "bg-primary/10 border-primary/20",
              advice.tone === "accent" && "bg-accent/10 border-accent/20",
            )}
          >
            {advice.tone === "green" ? (
              <Check size={16} className="text-elevate-green mt-0.5 shrink-0" />
            ) : advice.tone === "primary" ? (
              <Droplets size={16} className="text-primary mt-0.5 shrink-0" />
            ) : (
              <Wind size={16} className="text-accent mt-0.5 shrink-0" />
            )}
            <div>
              <p className="text-sm font-medium text-foreground">{advice.title}</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{advice.body}</p>
            </div>
          </div>
        )}

        {!hasReading && (
          <div className="mt-5 p-4 rounded-xl bg-secondary/60 border border-border flex items-start gap-3">
            <Info size={14} className="text-muted-foreground mt-0.5 shrink-0" />
            <p className="text-xs text-muted-foreground leading-relaxed">
              Enter both readings above to see personalized advice. With an Elevate VIP sensor these
              would auto-populate every minute.
            </p>
          </div>
        )}
      </div>

      {/* Comfort Zone Visual — uses the live reading, not fake data */}
      <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Your Comfort Zone
          </h3>
          <span className="text-[10px] text-muted-foreground">
            68-76°F · 30-50% RH
          </span>
        </div>
        <div className="relative h-48 rounded-xl bg-secondary overflow-hidden">
          <svg width="100%" height="100%" viewBox="0 0 400 200">
            {Array.from({ length: 5 }, (_, i) => (
              <line
                key={`h${i}`}
                x1="40"
                y1={20 + i * 40}
                x2="380"
                y2={20 + i * 40}
                stroke="var(--border)"
                strokeWidth="0.5"
              />
            ))}
            {Array.from({ length: 7 }, (_, i) => (
              <line
                key={`v${i}`}
                x1={40 + i * 56}
                y1="20"
                x2={40 + i * 56}
                y2="180"
                stroke="var(--border)"
                strokeWidth="0.5"
              />
            ))}
            {/* Comfort zone: 68-76°F x 30-50% RH */}
            {/* X: 68 → 40 + (68-60)/25 * 340 = 148.8; 76 → 40 + (76-60)/25 * 340 = 257.6 */}
            {/* Y: 50 → 180 - (50-10)/70 * 160 = 88.6; 30 → 180 - (30-10)/70 * 160 = 134.3 */}
            <rect
              x="148.8"
              y="88.6"
              width="108.8"
              height="45.7"
              rx="6"
              fill="var(--elevate-green)"
              opacity="0.15"
              stroke="var(--elevate-green)"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            <text
              x="203"
              y="114"
              textAnchor="middle"
              fontSize="10"
              fill="var(--elevate-green)"
              fontWeight="600"
            >
              COMFORT ZONE
            </text>
            {hasReading && dotX !== null && dotY !== null && (
              <>
                <circle cx={dotX} cy={dotY} r="8" fill="var(--accent)" opacity="0.85">
                  <animate attributeName="r" values="6;10;6" dur="2s" repeatCount="indefinite" />
                </circle>
                <text
                  x={dotX}
                  y={dotY - 14}
                  textAnchor="middle"
                  fontSize="9"
                  fill="var(--accent)"
                  fontWeight="600"
                >
                  YOU
                </text>
              </>
            )}
            <text x="210" y="196" textAnchor="middle" fontSize="9" fill="var(--muted-foreground)">
              Temperature →
            </text>
            <text
              x="15"
              y="100"
              textAnchor="middle"
              fontSize="9"
              fill="var(--muted-foreground)"
              transform="rotate(-90, 15, 100)"
            >
              Humidity →
            </text>
          </svg>
        </div>
        {!hasReading && (
          <p className="text-xs text-muted-foreground mt-3 text-center">
            Your current position will plot here once you enter a reading above.
          </p>
        )}
      </div>
    </div>
  )
}
