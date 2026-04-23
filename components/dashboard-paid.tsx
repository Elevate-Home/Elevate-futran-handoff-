"use client"

import { useEffect, useState } from "react"
import { useUserProfile } from "@/lib/user-profile-context"
import { getScoreDescription, getProfileTypeLabel } from "@/lib/happy-number"
import { getAppointments } from "@/app/actions/scheduling"
import { PaidWelcomeBanner } from "@/components/paid-welcome-banner"
import { cn, parseDate } from "@/lib/utils"
import {
  AlertTriangle,
  Star,
  ArrowRight,
  Smile,
  CalendarDays,
  Shield,
  X,
  ThumbsUp,
  BarChart3,
  Zap,
  Home,
  Sparkles,
  Heart,
  BarChart,
} from "lucide-react"

/* ---- Glowing SVG metric ring ----
 *
 * Three visual states so the dashboard never misleads:
 *   - "value": the user has entered this rating. Filled glowing arc + number.
 *   - "empty": this rating applies to their system but hasn't been entered.
 *              Dashed neutral ring + em-dash + "Tap to add" sublabel.
 *   - "na":    this rating does NOT apply to their system (e.g. HSPF on a
 *              gas/AC home). Muted solid ring + "N/A" + explanatory sublabel.
 */
type RingState = "value" | "empty" | "na"

function MetricRing({
  value,
  label,
  color,
  maxVal = 100,
  unit = "",
  onClick,
  state,
  naReason,
}: {
  value: number | null
  label: string
  color: string
  maxVal?: number
  unit?: string
  onClick?: () => void
  state: RingState
  naReason?: string
}) {
  const r = 34
  const circ = 2 * Math.PI * r
  const pct = state === "value" && value !== null ? Math.min(value / maxVal, 1) : 0
  const interactive = onClick && state !== "na"

  return (
    <div
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={interactive ? onClick : undefined}
      onKeyDown={interactive ? (e) => { if (e.key === "Enter") onClick() } : undefined}
      aria-label={
        state === "na"
          ? `${label}: not applicable${naReason ? ` — ${naReason}` : ""}`
          : state === "empty"
          ? `${label}: not entered yet, tap to add`
          : `${label}: ${value}${unit ? ` ${unit}` : ""}`
      }
      title={state === "na" ? naReason : undefined}
      className={cn(
        "flex flex-col items-center gap-1.5 p-3 rounded-2xl transition-all",
        interactive && "cursor-pointer hover:bg-secondary/50 hover:scale-105",
        state === "na" && "opacity-60",
      )}
    >
      <svg width="84" height="84" viewBox="0 0 84 84">
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke="var(--border)"
          strokeWidth="4"
          opacity={state === "na" ? 0.5 : 0.3}
          strokeDasharray={state === "empty" ? "3 4" : undefined}
        />
        {state === "value" && (
          <circle
            cx="42"
            cy="42"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="4.5"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - pct)}
            strokeLinecap="round"
            transform="rotate(-90 42 42)"
            style={{
              filter: `drop-shadow(0 0 8px ${color})`,
              transition: "stroke-dashoffset 1s ease",
            }}
          />
        )}
        <text
          x="42"
          y={unit && state === "value" ? "40" : "44"}
          textAnchor="middle"
          dominantBaseline="middle"
          className={cn(
            "font-sans",
            state === "na" ? "fill-muted-foreground" : "fill-foreground",
          )}
          fontSize={state === "na" ? "13" : "17"}
          fontWeight="700"
        >
          {state === "value" ? value : state === "na" ? "N/A" : "—"}
        </text>
        {unit && state === "value" && (
          <text x="42" y="54" textAnchor="middle" dominantBaseline="middle" className="fill-muted-foreground font-sans" fontSize="8">
            {unit}
          </text>
        )}
      </svg>
      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{label}</span>
      {state === "empty" && (
        <span className="text-[9px] text-primary font-medium">Tap to add</span>
      )}
      {state === "na" && naReason && (
        <span className="text-[9px] text-muted-foreground text-center max-w-[90px] leading-tight">
          {naReason}
        </span>
      )}
    </div>
  )
}

/**
 * Determine which efficiency ratings are meaningful for the user's system.
 * Keeps the dashboard honest: we show "N/A" on ratings that don't physically
 * apply (e.g. HSPF on a gas furnace + AC home, AFUE on an all-electric heat
 * pump) instead of showing empty rings that look like missing data.
 */
function getMetricApplicability(systemType: string | undefined) {
  switch (systemType) {
    case "ac":
      // Gas furnace + central AC (the Kansas default)
      return { seer2: true, hspf: false, afue: true }
    case "heat-pump":
      return { seer2: true, hspf: true, afue: false }
    case "dual-fuel":
      return { seer2: true, hspf: true, afue: true }
    case "mini-split":
      return { seer2: true, hspf: true, afue: false }
    case "furnace":
      return { seer2: false, hspf: false, afue: true }
    default:
      // No system type picked yet — treat everything as applicable so the
      // user sees "Tap to add" rather than "N/A" everywhere.
      return { seer2: true, hspf: true, afue: true }
  }
}

function getNaReason(metric: "seer2" | "hspf" | "afue", systemType: string | undefined): string {
  if (metric === "hspf") {
    if (systemType === "ac") return "No heat pump"
    if (systemType === "furnace") return "No heat pump"
    return "Not applicable"
  }
  if (metric === "afue") {
    if (systemType === "heat-pump" || systemType === "mini-split") return "No gas furnace"
    return "Not applicable"
  }
  if (metric === "seer2") {
    if (systemType === "furnace") return "No central AC"
    return "Not applicable"
  }
  return ""
}

interface DashboardPaidProps {
  onNavigate: (page: string) => void
}

interface NextAppointment {
  id: string
  service_type: string
  preferred_date: string
  preferred_time: string
  status: string
}

export function DashboardPaid({ onNavigate }: DashboardPaidProps) {
  const {
    happyNumberResult,
    hasCompletedComfortProfile,
    mechanicalAnalysis,
    hasCompletedSystemSpecs,
    systemSpecs,
    isAuthenticated,
  } = useUserProfile()

  // Real SEER2/HSPF/AFUE from the user's own system_specs row.
  const seer2 = systemSpecs.seer2Rating ?? null
  const hspf = systemSpecs.hspf2Rating ?? null
  const afue = systemSpecs.afueRating ?? null

  // Which of the three efficiency metrics even apply to this kind of system?
  // A gas-furnace + AC home has no HSPF. A heat pump has no AFUE. etc.
  const applies = getMetricApplicability(systemSpecs.systemType)
  const seer2State: RingState = !applies.seer2 ? "na" : seer2 === null ? "empty" : "value"
  const hspfState: RingState = !applies.hspf ? "na" : hspf === null ? "empty" : "value"
  const afueState: RingState = !applies.afue ? "na" : afue === null ? "empty" : "value"

  // Real system alerts come from the mechanical analysis engine, not a
  // hardcoded list. Shape: { severity, code, message, action }.
  const alerts = mechanicalAnalysis?.alerts ?? []

  // Fetch the user's next upcoming (non-cancelled) appointment from the DB.
  const [nextAppt, setNextAppt] = useState<NextAppointment | null>(null)
  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    ;(async () => {
      try {
        const result = await getAppointments()
        if (cancelled || !result.success || !result.appointments) return
        const today = new Date().toISOString().slice(0, 10)
        const upcoming = (result.appointments as NextAppointment[])
          .filter((a) => a.status !== "cancelled" && a.preferred_date >= today)
          .sort((a, b) => a.preferred_date.localeCompare(b.preferred_date))[0] ?? null
        setNextAppt(upcoming)
      } catch {
        // Silent — dashboard should keep rendering even if this fails.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [isAuthenticated])

  const apptDate = nextAppt ? parseDate(nextAppt.preferred_date) : null

  const [showHappyDetail, setShowHappyDetail] = useState(false)
  const [showInsight, setShowInsight] = useState<string | null>(null)

  // Comfort Anchor: record the moment the user says their home feels perfect.
  //
  // Until VIP sensors are physically installed, the app has no way to
  // observe the actual indoor climate on its own — so "my home feels
  // perfect" can't anchor anything meaningful unless we let the user
  // record the current dry-bulb temp and relative humidity at that
  // instant manually. Those two readings, paired with a timestamp,
  // become real comfort anchors that the Happy Number engine can use
  // today (and that the AI learning pipeline can ingest later once
  // hardware is online).
  //
  // Persistence shape:
  //   { at: ISO timestamp, dryBulbF: number, humidityRh: number,
  //     preferredTemp: number|null, preferredHumidity: number|null }
  //
  // The preferred* fields carry the user's stated target from their
  // comfort profile, so analytics can reason about "measured vs. target"
  // drift once we have a history of anchors.
  const ANCHOR_KEY = "elevate-comfort-anchor"
  const [anchorAt, setAnchorAt] = useState<string | null>(null)
  const [anchorJustSaved, setAnchorJustSaved] = useState(false)
  // Most-recent captured readings — used to populate the
  // "Comfort anchor saved" confirmation and to show the last-known
  // values back to the user on return visits.
  const [anchorDryBulb, setAnchorDryBulb] = useState<number | null>(null)
  const [anchorHumidity, setAnchorHumidity] = useState<number | null>(null)
  // Live form values (strings because number inputs can be empty).
  const [dryBulbInput, setDryBulbInput] = useState<string>("")
  const [humidityInput, setHumidityInput] = useState<string>("")

  useEffect(() => {
    try {
      const raw = localStorage.getItem(ANCHOR_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as {
          at?: string
          dryBulbF?: number
          humidityRh?: number
        }
        if (parsed?.at) setAnchorAt(parsed.at)
        if (typeof parsed?.dryBulbF === "number") setAnchorDryBulb(parsed.dryBulbF)
        if (typeof parsed?.humidityRh === "number") setAnchorHumidity(parsed.humidityRh)
      }
    } catch {
      // localStorage not available — anchor simply won't persist across reloads
    }
  }, [])

  // Input validation. Reasonable HVAC comfort bounds:
  //   - Temp: 50–95°F covers anything a homeowner would ever consider
  //     "feels perfect" without being a typo.
  //   - RH: 10–90% covers the full comfort-relevant range.
  const parsedDryBulb = dryBulbInput === "" ? null : Number(dryBulbInput)
  const parsedHumidity = humidityInput === "" ? null : Number(humidityInput)
  const dryBulbValid =
    parsedDryBulb !== null &&
    Number.isFinite(parsedDryBulb) &&
    parsedDryBulb >= 50 &&
    parsedDryBulb <= 95
  const humidityValid =
    parsedHumidity !== null &&
    Number.isFinite(parsedHumidity) &&
    parsedHumidity >= 10 &&
    parsedHumidity <= 90
  const canAnchor = dryBulbValid && humidityValid

  function logComfortAnchor() {
    if (!canAnchor || parsedDryBulb === null || parsedHumidity === null) return
    const now = new Date().toISOString()
    const payload = {
      at: now,
      dryBulbF: parsedDryBulb,
      humidityRh: parsedHumidity,
      preferredTemp: happyNumberResult?.preferredTemp ?? null,
      preferredHumidity: happyNumberResult?.preferredHumidity ?? null,
    }
    try {
      localStorage.setItem(ANCHOR_KEY, JSON.stringify(payload))
    } catch {
      // Non-fatal — we still update UI so the user gets feedback
    }
    setAnchorAt(now)
    setAnchorDryBulb(parsedDryBulb)
    setAnchorHumidity(parsedHumidity)
    setAnchorJustSaved(true)
    window.setTimeout(() => setAnchorJustSaved(false), 6000)
  }
  function formatAnchorTime(iso: string): string {
    try {
      const d = new Date(iso)
      const now = new Date()
      const sameDay = d.toDateString() === now.toDateString()
      if (sameDay) {
        return `today at ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
      }
      return d.toLocaleDateString([], { month: "short", day: "numeric" })
    } catch {
      return "recently"
    }
  }

  // Get the happy number score, or null if profile not complete
  const happyScore = happyNumberResult?.score ?? null

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-5">
      {/* Welcome banner for newly-paid VIPs. Self-hides after 2 sessions
          and is invisible for anyone who isn't tier='paid'. Mounting it
          here (not in elevate-app.tsx) keeps it out of the free / demo /
          test dashboards entirely. */}
      <PaidWelcomeBanner onNavigate={onNavigate} />

      {/* Status bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div
            className={cn(
              "w-3 h-3 rounded-full",
              hasCompletedSystemSpecs
                ? "bg-[var(--elevate-green)] animate-pulse"
                : "bg-muted-foreground"
            )}
          />
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              {hasCompletedSystemSpecs
                ? "System profile active"
                : "System profile incomplete"}
            </h2>
            <p className="text-xs text-muted-foreground">Elevate VIP Beta</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Shield size={14} className="text-[var(--elevate-green)]" />
          <span className="text-xs font-bold text-[var(--elevate-green)] uppercase">VIP Beta</span>
        </div>
      </div>

      {/* Setup Progress - Only show if profile incomplete */}
      {(!hasCompletedComfortProfile || !hasCompletedSystemSpecs) && (
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5">
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center shrink-0">
              <Home size={18} className="text-primary" />
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-semibold text-foreground mb-1">Complete Your Setup</h3>
              <p className="text-xs text-muted-foreground mb-3">
                Set up your comfort profile to unlock your personalized Happy Number and system analysis.
              </p>
              <div className="flex flex-wrap gap-2 mb-3">
                <div className={cn(
                  "flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs",
                  hasCompletedComfortProfile 
                    ? "bg-[var(--elevate-green)]/10 text-[var(--elevate-green)]" 
                    : "bg-secondary text-muted-foreground"
                )}>
                  <Smile size={12} />
                  Comfort Profile
                  {hasCompletedComfortProfile && <span className="font-bold">Done</span>}
                </div>
                <div className={cn(
                  "flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs",
                  hasCompletedSystemSpecs 
                    ? "bg-[var(--elevate-green)]/10 text-[var(--elevate-green)]" 
                    : "bg-secondary text-muted-foreground"
                )}>
                  <BarChart size={12} />
                  System Specs
                  {hasCompletedSystemSpecs && <span className="font-bold">Done</span>}
                </div>
              </div>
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

      {/* Metric rings */}
      <div 
        className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5"
        style={{ boxShadow: "0 0 40px rgba(247,189,56,0.04)" }}
      >
        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">System Metrics</h3>
        <div className="flex items-center justify-around flex-wrap gap-4">
          <MetricRing
            value={seer2 !== null ? Math.round(seer2) : null}
            label="SEER2"
            color="var(--primary)"
            maxVal={25}
            onClick={() =>
              seer2State === "empty" ? onNavigate("my-system") : setShowInsight("seer2")
            }
            state={seer2State}
            naReason={getNaReason("seer2", systemSpecs.systemType)}
          />
          <MetricRing
            value={hspf !== null ? Math.round(hspf * 10) / 10 : null}
            label="HSPF"
            color="var(--accent)"
            maxVal={14}
            onClick={() =>
              hspfState === "empty" ? onNavigate("my-system") : setShowInsight("hspf")
            }
            state={hspfState}
            naReason={getNaReason("hspf", systemSpecs.systemType)}
          />
          <MetricRing
            value={afue !== null ? Math.round(afue) : null}
            label="AFUE %"
            color="var(--elevate-blue)"
            onClick={() =>
              afueState === "empty" ? onNavigate("my-system") : setShowInsight("afue")
            }
            state={afueState}
            naReason={getNaReason("afue", systemSpecs.systemType)}
          />
          <MetricRing
            value={happyScore}
            label="Happy #"
            color="var(--elevate-green)"
            onClick={() =>
              hasCompletedComfortProfile ? setShowHappyDetail(true) : onNavigate("my-system")
            }
            state={hasCompletedComfortProfile ? "value" : "empty"}
          />
        </div>
      </div>

      {/* System Insight Overlay — explains the nameplate rating, no fake history */}
      {showInsight && (
        <div
          className="rounded-2xl border border-border/60 bg-card/80 backdrop-blur-xl p-6 relative"
          style={{ boxShadow: "0 0 30px rgba(247,189,56,0.08)" }}
        >
          <button onClick={() => setShowInsight(null)} className="absolute top-4 right-4 p-1.5 rounded-lg hover:bg-secondary text-muted-foreground">
            <X size={16} />
          </button>
          <div className="flex items-center gap-3 mb-4">
            <BarChart3 size={18} className="text-primary" />
            <h3 className="text-sm font-semibold text-foreground uppercase">{showInsight} Insight</h3>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div>
              <p className="text-xs text-muted-foreground mb-4 leading-relaxed">
                {showInsight === "seer2" && "SEER2 measures your AC's cooling efficiency. Higher is better. A rating of 15+ is considered good for Kansas summers."}
                {showInsight === "hspf" && "HSPF measures your heat pump's heating efficiency. Higher is better. 8.5+ is good for Wichita winters."}
                {showInsight === "afue" && "AFUE measures your furnace's fuel efficiency as a percentage. 96%+ means very little energy is wasted."}
              </p>
              <div className="flex items-center gap-6">
                <div>
                  <p className="text-3xl font-bold text-foreground">
                    {showInsight === "seer2" && (seer2 ?? "—")}
                    {showInsight === "hspf" && (hspf ?? "—")}
                    {showInsight === "afue" && (afue !== null ? `${afue}%` : "—")}
                  </p>
                  <p className="text-[10px] text-muted-foreground uppercase">Your Rating</p>
                </div>
                <div>
                  <p className="text-3xl font-bold text-[var(--elevate-green)]">
                    {showInsight === "seer2" && "20+"}
                    {showInsight === "hspf" && "10+"}
                    {showInsight === "afue" && "98%+"}
                  </p>
                  <p className="text-[10px] text-muted-foreground uppercase">Top Tier</p>
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground mt-4 leading-relaxed">
                This is your equipment&apos;s nameplate rating from the System Specs form. It doesn&apos;t change without replacing hardware.
              </p>
            </div>
            <div className="rounded-xl border border-dashed border-border bg-secondary/40 p-5 flex flex-col justify-center">
              <p className="text-xs font-semibold text-foreground mb-1">Seasonal performance trend</p>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                A real year-over-year efficiency curve requires logged runtime and power draw from
                Elevate VIP sensors. Once installed, this panel shows how your system degrades (or
                doesn&apos;t) between tune-ups.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Happy Number Detail Overlay */}
      {showHappyDetail && happyNumberResult && (
        <div 
          className="rounded-2xl border border-[var(--elevate-green)]/30 bg-card/80 backdrop-blur-xl p-6 relative"
          style={{ boxShadow: "0 0 30px rgba(34,197,94,0.08)" }}
        >
          <button onClick={() => setShowHappyDetail(false)} className="absolute top-4 right-4 p-1.5 rounded-lg hover:bg-secondary text-muted-foreground">
            <X size={16} />
          </button>
          <div className="flex items-center gap-3 mb-4">
            <Smile size={18} className="text-[var(--elevate-green)]" />
            <h3 className="text-sm font-semibold text-foreground">Your Happy Number</h3>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div>
              <p className="text-xs text-muted-foreground leading-relaxed mb-4">
                {getScoreDescription(happyNumberResult.score)}
              </p>
              <div className="flex items-center gap-4 mb-4">
                <div className="text-center">
                  <p className="text-3xl font-bold text-[var(--elevate-green)]">{happyNumberResult.score}</p>
                  <p className="text-[10px] text-muted-foreground uppercase">Happy #</p>
                </div>
                <div className="text-center">
                  <p className="text-xl font-bold text-foreground">{happyNumberResult.preferredTemp}°F</p>
                  <p className="text-[10px] text-muted-foreground uppercase">Ideal Temp</p>
                </div>
                <div className="text-center">
                  <p className="text-xl font-bold text-foreground">{happyNumberResult.preferredHumidity}%</p>
                  <p className="text-[10px] text-muted-foreground uppercase">Ideal Humidity</p>
                </div>
              </div>
              
              {/* Profile type badge */}
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--elevate-green)]/10 w-fit mb-4">
                <Sparkles size={12} className="text-[var(--elevate-green)]" />
                <span className="text-xs font-medium text-foreground">
                  {getProfileTypeLabel(happyNumberResult.profileType)}
                </span>
              </div>

              {/* Recommendations */}
              {happyNumberResult.recommendations.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-foreground mb-2">Personalized Recommendations</h4>
                  <div className="flex flex-col gap-1.5">
                    {happyNumberResult.recommendations.map((rec, i) => (
                      <div key={i} className="flex gap-2 text-xs text-muted-foreground">
                        <ThumbsUp size={12} className="text-[var(--elevate-green)] mt-0.5 shrink-0" />
                        {rec}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div>
              <div className="p-4 rounded-xl bg-[var(--elevate-green)]/10 border border-[var(--elevate-green)]/20">
                <div className="flex items-center gap-2 mb-2">
                  <ThumbsUp size={14} className="text-[var(--elevate-green)]" />
                  <span className="text-xs font-semibold text-[var(--elevate-green)]">Training Mode</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  When your home feels exactly right, record the current temperature
                  and humidity to drop a real comfort anchor on your profile.
                </p>

                {/* Two compact number inputs — dry-bulb temp and RH.
                    Using native number inputs with inputMode="decimal"
                    so mobile keyboards open straight to the numeric pad.
                    Validation bounds (50–95°F, 10–90%) are enforced in
                    the handler and mirrored via min/max for browser UI. */}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      Current Temp (°F)
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={50}
                      max={95}
                      step={0.5}
                      value={dryBulbInput}
                      onChange={(e) => setDryBulbInput(e.target.value)}
                      placeholder="72"
                      aria-label="Current dry-bulb temperature in Fahrenheit"
                      className="w-full px-3 py-2 rounded-lg bg-background/60 border border-[var(--elevate-green)]/20 text-sm font-semibold text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-[var(--elevate-green)]/60 focus:ring-1 focus:ring-[var(--elevate-green)]/40"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      Current RH (%)
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={10}
                      max={90}
                      step={1}
                      value={humidityInput}
                      onChange={(e) => setHumidityInput(e.target.value)}
                      placeholder="45"
                      aria-label="Current relative humidity percentage"
                      className="w-full px-3 py-2 rounded-lg bg-background/60 border border-[var(--elevate-green)]/20 text-sm font-semibold text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-[var(--elevate-green)]/60 focus:ring-1 focus:ring-[var(--elevate-green)]/40"
                    />
                  </label>
                </div>

                {/* Inline validation hint — only shows when the user has
                    started typing but values are out of range, so we
                    don't yell at them before they've entered anything. */}
                {(dryBulbInput !== "" && !dryBulbValid) ||
                (humidityInput !== "" && !humidityValid) ? (
                  <p className="mt-2 text-[10px] text-[var(--elevate-yellow,#fbbf24)]">
                    Enter a temp between 50–95°F and humidity between 10–90%.
                  </p>
                ) : null}

                <button
                  type="button"
                  onClick={logComfortAnchor}
                  disabled={!canAnchor}
                  className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--elevate-green)] text-background text-xs font-bold hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ThumbsUp size={14} />
                  My Home Feels Perfect Right Now
                </button>

                {anchorJustSaved && (
                  <div className="mt-3 p-3 rounded-lg bg-background/40 border border-[var(--elevate-green)]/20">
                    <p className="text-[11px] text-foreground font-medium mb-1">
                      Comfort anchor saved.
                    </p>
                    {anchorDryBulb !== null && anchorHumidity !== null && (
                      <p className="text-[11px] text-muted-foreground leading-relaxed mb-1">
                        Captured {anchorDryBulb.toFixed(1)}°F at {anchorHumidity}% RH.
                      </p>
                    )}
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      Once Elevate VIP sensors are installed, anchors will also capture
                      supply/return temps and runtime automatically — training the
                      system to recreate this state on its own.
                    </p>
                  </div>
                )}

                {!anchorJustSaved && anchorAt && (
                  <p className="mt-3 text-[10px] text-muted-foreground">
                    Last anchored {formatAnchorTime(anchorAt)}
                    {anchorDryBulb !== null && anchorHumidity !== null && (
                      <> — {anchorDryBulb.toFixed(1)}°F / {anchorHumidity}% RH</>
                    )}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Happy Number Card - Shows real data or warm empty state */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => hasCompletedComfortProfile ? setShowHappyDetail(true) : onNavigate("my-system")}
        onKeyDown={(e) => { if (e.key === "Enter") { hasCompletedComfortProfile ? setShowHappyDetail(true) : onNavigate("my-system") }}}
        className={cn(
          "rounded-2xl border backdrop-blur-md p-6 cursor-pointer transition-colors",
          hasCompletedComfortProfile 
            ? "border-[var(--elevate-green)]/30 bg-[var(--elevate-green)]/5 hover:bg-[var(--elevate-green)]/10"
            : "border-border bg-secondary/30 hover:bg-secondary/50"
        )}
        style={hasCompletedComfortProfile ? { boxShadow: "0 0 30px rgba(34,197,94,0.06)" } : undefined}
      >
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Smile size={18} className={hasCompletedComfortProfile ? "text-[var(--elevate-green)]" : "text-muted-foreground"} />
              <span className={cn(
                "text-xs font-bold uppercase tracking-wider",
                hasCompletedComfortProfile ? "text-[var(--elevate-green)]" : "text-muted-foreground"
              )}>
                {hasCompletedComfortProfile ? "Your Happy Number" : "Set Up Your Happy Number"}
              </span>
            </div>
            {hasCompletedComfortProfile && happyNumberResult ? (
              <>
                <p className="text-2xl font-bold text-foreground text-balance">
                  Happy Number:{" "}
                  <span className="text-[var(--elevate-green)]">{happyNumberResult.score}</span>
                </p>
                <p className="text-sm text-muted-foreground mt-1">
                  Ideal: {happyNumberResult.preferredTemp}°F at {happyNumberResult.preferredHumidity}% humidity. Tap to explore.
                </p>
              </>
            ) : (
              <>
                <p className="text-lg font-semibold text-foreground text-balance">
                  Discover your personalized comfort score
                </p>
                <p className="text-sm text-muted-foreground mt-1">
                  Complete your comfort profile in My System to calculate your Happy Number.
                </p>
              </>
            )}
          </div>
          <ArrowRight size={18} className={hasCompletedComfortProfile ? "text-[var(--elevate-green)] mt-1" : "text-muted-foreground mt-1"} />
        </div>
      </div>

      {/* Understanding Your Numbers — no fake 24h chart, just real educational content */}
      {hasCompletedSystemSpecs && (
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">Understanding Your Numbers</h3>
          <div className="grid lg:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-secondary/50">
              <div className="flex items-center gap-2 mb-1.5">
                <BarChart3 size={14} className="text-accent" />
                <span className="text-xs font-semibold text-foreground">System Efficiency</span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Your SEER2, HSPF, and AFUE ratings measure how efficiently your system converts energy to comfort. Higher numbers mean lower utility bills.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--elevate-green)]/5 border border-[var(--elevate-green)]/10">
              <div className="flex items-center gap-2 mb-1.5">
                <Smile size={14} className="text-[var(--elevate-green)]" />
                <span className="text-xs font-semibold text-foreground">Happy Number</span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Your personalized comfort fingerprint. Elevate uses this to tailor recommendations and,
                once a thermostat relay is installed, to automate setpoints around Evergy peak hours.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Quick Links */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <button
          onClick={() => onNavigate("system-insights")}
          className="flex items-center gap-4 p-4 rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md hover:bg-card/80 transition-colors text-left"
        >
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
            <BarChart3 size={18} className="text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground">System Insights</p>
            <p className="text-xs text-muted-foreground truncate">Telemetry & diagnostics</p>
          </div>
          <ArrowRight size={14} className="text-muted-foreground shrink-0" />
        </button>

        <button
          onClick={() => onNavigate("indoor-health")}
          className="flex items-center gap-4 p-4 rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md hover:bg-card/80 transition-colors text-left"
        >
          <div className="w-10 h-10 rounded-xl bg-[var(--elevate-green)]/10 flex items-center justify-center shrink-0">
            <Heart size={18} className="text-[var(--elevate-green)]" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground">Indoor Health</p>
            <p className="text-xs text-muted-foreground truncate">Air quality & wellness</p>
          </div>
          <ArrowRight size={14} className="text-muted-foreground shrink-0" />
        </button>

        <button
          onClick={() => onNavigate("rewards")}
          className="flex items-center gap-4 p-4 rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md hover:bg-card/80 transition-colors text-left"
        >
          <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
            <Star size={18} className="text-accent" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground">Rewards</p>
            <p className="text-xs text-muted-foreground truncate">Credits & referrals</p>
          </div>
          <ArrowRight size={14} className="text-muted-foreground shrink-0" />
        </button>
      </div>

      {/* Bottom row */}
      <div className="grid lg:grid-cols-2 gap-4">
        {/* Alerts — driven by the real mechanical-analysis engine */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">
            System Alerts
          </h3>
          {!hasCompletedSystemSpecs ? (
            <div className="p-4 rounded-xl bg-secondary/60 text-center">
              <p className="text-xs text-muted-foreground">
                Complete your system specs to surface real alerts.
              </p>
            </div>
          ) : alerts.length > 0 ? (
            <div className="flex flex-col gap-2">
              {alerts.map((alert) => (
                <div key={alert.code} className="flex items-start gap-2 p-2.5 rounded-xl bg-secondary/50">
                  <AlertTriangle
                    size={14}
                    className={cn(
                      "mt-0.5 shrink-0",
                      alert.severity === "critical"
                        ? "text-destructive"
                        : alert.severity === "warning"
                        ? "text-accent"
                        : "text-[var(--elevate-blue)]"
                    )}
                  />
                  <div>
                    <p className="text-xs text-foreground">{alert.message}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">{alert.action}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-[var(--elevate-green)]/10 text-center">
              <p className="text-xs text-[var(--elevate-green)] font-medium">All systems normal</p>
            </div>
          )}
        </div>

        {/* Upcoming appointment + utility tools */}
        <div className="flex flex-col gap-3">
          <button
            onClick={() => onNavigate("schedule")}
            className="flex items-center gap-4 p-4 rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md hover:bg-card/80 transition-colors text-left"
          >
            <div className="w-10 h-10 rounded-xl bg-[var(--elevate-blue)]/10 flex items-center justify-center shrink-0">
              <CalendarDays size={18} className="text-[var(--elevate-blue)]" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground">Next Service</p>
              <p className="text-xs text-muted-foreground truncate">
                {nextAppt && apptDate
                  ? `${nextAppt.service_type} — ${apptDate.formatted}`
                  : "No upcoming appointments"}
              </p>
            </div>
            <ArrowRight size={14} className="text-muted-foreground shrink-0" />
          </button>

          <button
            onClick={() => onNavigate("utility-tools")}
            className="flex items-center gap-4 p-4 rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md hover:bg-card/80 transition-colors text-left"
          >
            <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
              <Zap size={18} className="text-accent" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground">Utility Tools</p>
              <p className="text-xs text-muted-foreground truncate">Peak Dodger & Live Cost</p>
            </div>
            <ArrowRight size={14} className="text-muted-foreground shrink-0" />
          </button>
        </div>
      </div>
    </div>
  )
}
