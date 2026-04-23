"use client"

import { useEffect, useState } from "react"
import { mockCoupons } from "@/lib/mock-data"
import { parseDate } from "@/lib/utils"
import { getAppointments } from "@/app/actions/scheduling"
import { useUserProfile } from "@/lib/user-profile-context"
import { VipInfoDialog } from "@/components/vip-info-dialog"
import { 
  CalendarDays, 
  CloudSun, 
  Tag, 
  ShoppingBag, 
  ArrowRight, 
  Sparkles, 
  Zap, 
  PiggyBank,
  Thermometer,
  Droplets,
  Wind,
  Shield,
} from "lucide-react"

interface DashboardFreeProps {
  onNavigate: (page: string) => void
}

// Wichita coordinates
const LAT = 37.6872
const LON = -97.3301

interface WeatherData {
  temp: number
  feelsLike: number
  humidity: number
  condition: string
  aqi: number
  aqiLabel: string
}

interface NextAppointment {
  id: string
  service_type: string
  preferred_date: string
  preferred_time: string
  status: string
}

export function DashboardFree({ onNavigate }: DashboardFreeProps) {
  const { isAuthenticated } = useUserProfile()
  const [nextAppt, setNextAppt] = useState<NextAppointment | null>(null)
  const [weather, setWeather] = useState<WeatherData | null>(null)
  const [weatherLoading, setWeatherLoading] = useState(true)
  const [vipDialogOpen, setVipDialogOpen] = useState(false)

  // Fetch the user's next upcoming (non-cancelled) appointment from the DB.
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
        // Silent — the widget falls back to the empty state.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [isAuthenticated])

  const apptDate = nextAppt ? parseDate(nextAppt.preferred_date) : null

  // Fetch real weather data from Open-Meteo
  useEffect(() => {
    async function fetchWeather() {
      try {
        const [weatherRes, aqiRes] = await Promise.all([
          fetch(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code&temperature_unit=fahrenheit`),
          fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LAT}&longitude=${LON}&current=us_aqi`)
        ])

        const weatherData = await weatherRes.json()
        const aqiData = await aqiRes.json()

        const aqi = aqiData.current?.us_aqi || 50
        const aqiLabel = aqi <= 50 ? "Good" : aqi <= 100 ? "Moderate" : aqi <= 150 ? "Unhealthy for Sensitive" : "Unhealthy"

        const weatherCode = weatherData.current?.weather_code || 0
        const condition = getWeatherCondition(weatherCode)

        setWeather({
          temp: Math.round(weatherData.current?.temperature_2m || 72),
          feelsLike: Math.round(weatherData.current?.apparent_temperature || 72),
          humidity: Math.round(weatherData.current?.relative_humidity_2m || 45),
          condition,
          aqi,
          aqiLabel,
        })
      } catch (error) {
        // Fallback to mock data on error
        setWeather({
          temp: 78,
          feelsLike: 82,
          humidity: 45,
          condition: "Partly Cloudy",
          aqi: 42,
          aqiLabel: "Good",
        })
      } finally {
        setWeatherLoading(false)
      }
    }
    fetchWeather()
  }, [])

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-5">
      {/* Welcome Header */}
      <div>
        <h1 className="text-xl font-bold text-foreground mb-1">Welcome to Elevate</h1>
        <p className="text-sm text-muted-foreground">
          Your smart home comfort companion for Wichita
        </p>
      </div>

      {/* Quick Actions Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          onClick={() => onNavigate("schedule")}
          className="flex flex-col items-center gap-3 p-5 rounded-2xl border border-border bg-card/60 backdrop-blur-sm hover:border-primary/40 transition-all group"
        >
          <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
            <CalendarDays size={20} className="text-primary" />
          </div>
          <span className="text-xs sm:text-sm font-medium text-foreground text-center">Schedule</span>
        </button>
        <button
          onClick={() => onNavigate("weather")}
          className="flex flex-col items-center gap-3 p-5 rounded-2xl border border-border bg-card/60 backdrop-blur-sm hover:border-[var(--elevate-blue)]/40 transition-all group"
        >
          <div className="w-11 h-11 rounded-xl bg-[var(--elevate-blue)]/10 flex items-center justify-center group-hover:bg-[var(--elevate-blue)]/20 transition-colors">
            <CloudSun size={20} className="text-[var(--elevate-blue)]" />
          </div>
          <span className="text-xs sm:text-sm font-medium text-foreground text-center">Weather</span>
        </button>
        <button
          onClick={() => onNavigate("coupons")}
          className="flex flex-col items-center gap-3 p-5 rounded-2xl border border-border bg-card/60 backdrop-blur-sm hover:border-accent/40 transition-all group"
        >
          <div className="w-11 h-11 rounded-xl bg-accent/10 flex items-center justify-center group-hover:bg-accent/20 transition-colors">
            <Tag size={20} className="text-accent" />
          </div>
          <span className="text-xs sm:text-sm font-medium text-foreground text-center">Deals</span>
        </button>
        <button
          onClick={() => onNavigate("iaq-store")}
          className="flex flex-col items-center gap-3 p-5 rounded-2xl border border-border bg-card/60 backdrop-blur-sm hover:border-[var(--elevate-green)]/40 transition-all group"
        >
          <div className="w-11 h-11 rounded-xl bg-[var(--elevate-green)]/10 flex items-center justify-center group-hover:bg-[var(--elevate-green)]/20 transition-colors">
            <ShoppingBag size={20} className="text-[var(--elevate-green)]" />
          </div>
          <span className="text-xs sm:text-sm font-medium text-foreground text-center">Filters</span>
        </button>
      </div>

      {/* Main Content Grid */}
      <div className="grid lg:grid-cols-2 gap-4">
        {/* Upcoming Appointment */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-foreground">Upcoming Service</h3>
            <button
              onClick={() => onNavigate("schedule")}
              className="text-xs text-primary hover:underline"
            >
              View All
            </button>
          </div>
          {nextAppt && apptDate ? (
            <div className="flex items-center gap-4 p-4 rounded-xl bg-secondary/50">
              <div className="flex flex-col items-center justify-center w-14 h-14 rounded-xl bg-primary/10">
                <span className="text-lg font-bold text-primary leading-none">
                  {apptDate.day}
                </span>
                <span className="text-[10px] text-primary uppercase">
                  {apptDate.monthShort}
                </span>
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">{nextAppt.service_type}</p>
                <p className="text-xs text-muted-foreground">{formatApptTime(nextAppt.preferred_time)}</p>
                <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--elevate-green)]/20 text-[var(--elevate-green)] uppercase">
                  {nextAppt.status}
                </span>
              </div>
            </div>
          ) : (
            <div className="text-center py-6">
              <p className="text-sm text-muted-foreground mb-3">No upcoming appointments</p>
              <button
                onClick={() => onNavigate("schedule")}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-opacity"
              >
                Schedule Service
              </button>
            </div>
          )}
        </div>

        {/* Weather Widget - Real Data */}
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-foreground">Wichita Weather</h3>
            <button
              onClick={() => onNavigate("weather")}
              className="text-xs text-primary hover:underline"
            >
              Full Report
            </button>
          </div>
          {weatherLoading ? (
            <div className="flex items-center justify-center py-8">
              <div className="w-6 h-6 rounded-full border-2 border-primary border-t-transparent animate-spin" />
            </div>
          ) : weather ? (
            <div className="flex items-center gap-6">
              <div>
                <div className="flex items-end gap-1">
                  <span className="text-4xl font-bold text-foreground leading-none">{weather.temp}</span>
                  <span className="text-lg text-muted-foreground mb-1">°F</span>
                </div>
                <p className="text-sm text-muted-foreground mt-1">{weather.condition}</p>
              </div>
              <div className="flex-1 flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Thermometer size={12} />
                    Feels Like
                  </span>
                  <span className="text-foreground font-medium">{weather.feelsLike}°F</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Droplets size={12} />
                    Humidity
                  </span>
                  <span className="text-foreground font-medium">{weather.humidity}%</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Wind size={12} />
                    Air Quality
                  </span>
                  <span className="text-[var(--elevate-green)] font-medium">{weather.aqi} - {weather.aqiLabel}</span>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Coupons Preview */}
      <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-sm p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-foreground">Current Deals</h3>
          <button
            onClick={() => onNavigate("coupons")}
            className="text-xs text-primary hover:underline"
          >
            View All
          </button>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          {mockCoupons.filter(c => !c.isExclusive).slice(0, 2).map((coupon) => (
            <div key={coupon.id} className="flex items-center gap-3 p-4 rounded-xl bg-secondary/50">
              <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
                <Tag size={16} className="text-accent" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{coupon.title}</p>
                <p className="text-xs text-primary font-bold">{coupon.discount}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Utility Tools & Savings Vault */}
      <div className="grid sm:grid-cols-2 gap-3">
        <button
          onClick={() => onNavigate("utility-tools")}
          className="flex items-center gap-4 p-5 rounded-2xl border border-border/60 bg-card/60 backdrop-blur-sm hover:border-primary/40 transition-all text-left"
        >
          <div className="w-11 h-11 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
            <Zap size={20} className="text-accent" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Utility Tools</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Evergy peak pricing and efficiency tips
            </p>
          </div>
        </button>
        <button
          onClick={() => onNavigate("savings-vault")}
          className="flex items-center gap-4 p-5 rounded-2xl border border-border/60 bg-card/60 backdrop-blur-sm hover:border-primary/40 transition-all text-left"
        >
          <div className="w-11 h-11 rounded-xl bg-[var(--elevate-green)]/10 flex items-center justify-center shrink-0">
            <PiggyBank size={20} className="text-[var(--elevate-green)]" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Savings Vault</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Rebates, credits, and KEEIA incentives
            </p>
          </div>
        </button>
      </div>

      {/* AI Chat Hint */}
      <div className="flex items-center gap-4 p-5 rounded-2xl border border-border/60 bg-card/60 backdrop-blur-sm">
        <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
          <Sparkles size={20} className="text-primary" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-foreground">Ask Elevate AI</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Use the chat below to schedule service, find deals, or get troubleshooting help.
          </p>
        </div>
      </div>

      {/* VIP Upgrade - Subtle Invitation */}
      <div className="rounded-2xl border border-border/60 bg-secondary/30 p-5">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
            <Shield size={18} className="text-primary" />
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-semibold text-foreground mb-1">Ready for more?</h3>
            <p className="text-xs text-muted-foreground mb-3 leading-relaxed">
              VIP members get real-time system monitoring, your Happy Number comfort profile, indoor health tracking, and exclusive hardware access.
            </p>
            <button 
              onClick={() => setVipDialogOpen(true)}
              className="flex items-center gap-2 text-xs text-primary font-medium hover:underline"
            >
              Learn about VIP
              <ArrowRight size={12} />
            </button>
          </div>
        </div>
      </div>

      {/* VIP Info Dialog */}
      <VipInfoDialog 
        open={vipDialogOpen} 
        onOpenChange={setVipDialogOpen}
      />
    </div>
  )
}

function formatApptTime(raw: string): string {
  const match = /^(\d{2}):(\d{2})/.exec(raw)
  if (!match) return raw
  const hours24 = parseInt(match[1], 10)
  const minutes = match[2]
  const period = hours24 >= 12 ? "PM" : "AM"
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12
  return `${hours12}:${minutes} ${period}`
}

function getWeatherCondition(code: number): string {
  const conditions: Record<number, string> = {
    0: "Clear Sky",
    1: "Mainly Clear",
    2: "Partly Cloudy",
    3: "Overcast",
    45: "Foggy",
    48: "Rime Fog",
    51: "Light Drizzle",
    53: "Moderate Drizzle",
    55: "Dense Drizzle",
    61: "Slight Rain",
    63: "Moderate Rain",
    65: "Heavy Rain",
    71: "Slight Snow",
    73: "Moderate Snow",
    75: "Heavy Snow",
    80: "Rain Showers",
    81: "Moderate Showers",
    82: "Violent Showers",
    95: "Thunderstorm",
    96: "Thunderstorm with Hail",
    99: "Severe Thunderstorm",
  }
  return conditions[code] || "Partly Cloudy"
}
