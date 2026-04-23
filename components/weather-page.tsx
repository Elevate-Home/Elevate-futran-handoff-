"use client"

import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"
import { CloudSun, Droplets, Wind, Thermometer, Sun, CloudRain, Cloud, Eye, Loader2 } from "lucide-react"

// Wichita coordinates
const LAT = 37.6872
const LON = -97.3301

interface WeatherData {
  temp: number
  feelsLike: number
  humidity: number
  condition: string
  weatherCode: number
  windSpeed: number
  windDirection: number
  uvIndex: number
  dewPoint: number
}

interface AQIData {
  aqi: number
  aqiLabel: string
}

interface ForecastDay {
  day: string
  high: number
  low: number
  condition: string
  weatherCode: number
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

function getConditionIcon(code: number) {
  if (code === 0 || code === 1) return <Sun size={20} className="text-primary" />
  if (code >= 61 && code <= 67) return <CloudRain size={20} className="text-[var(--elevate-blue)]" />
  if (code >= 80 && code <= 82) return <CloudRain size={20} className="text-[var(--elevate-blue)]" />
  if (code >= 95) return <CloudRain size={20} className="text-[var(--elevate-blue)]" />
  if (code === 3) return <Cloud size={20} className="text-muted-foreground" />
  return <CloudSun size={20} className="text-primary" />
}

function getAqiColor(aqi: number) {
  if (aqi <= 50) return "text-[var(--elevate-green)]"
  if (aqi <= 100) return "text-primary"
  if (aqi <= 150) return "text-accent"
  return "text-destructive"
}

function getWindDirection(degrees: number): string {
  const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
  const index = Math.round(degrees / 45) % 8
  return directions[index]
}

export function WeatherPage() {
  const [weather, setWeather] = useState<WeatherData | null>(null)
  const [aqi, setAqi] = useState<AQIData | null>(null)
  const [forecast, setForecast] = useState<ForecastDay[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function fetchWeatherData() {
      try {
        // Fetch current weather, hourly data for UV, and daily forecast
        const [weatherRes, aqiRes] = await Promise.all([
          fetch(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,dew_point_2m&hourly=uv_index&daily=weather_code,temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&timezone=America/Chicago`),
          fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LAT}&longitude=${LON}&current=us_aqi`)
        ])

        if (!weatherRes.ok || !aqiRes.ok) {
          throw new Error("Failed to fetch weather data")
        }

        const weatherData = await weatherRes.json()
        const aqiData = await aqiRes.json()

        // Current weather
        const current = weatherData.current
        setWeather({
          temp: Math.round(current.temperature_2m),
          feelsLike: Math.round(current.apparent_temperature),
          humidity: Math.round(current.relative_humidity_2m),
          condition: getWeatherCondition(current.weather_code),
          weatherCode: current.weather_code,
          windSpeed: Math.round(current.wind_speed_10m),
          windDirection: current.wind_direction_10m,
          uvIndex: Math.round(weatherData.hourly.uv_index[new Date().getHours()] || 0),
          dewPoint: Math.round(current.dew_point_2m),
        })

        // AQI
        const aqiValue = aqiData.current?.us_aqi || 0
        setAqi({
          aqi: aqiValue,
          aqiLabel: aqiValue <= 50 ? "Good" : aqiValue <= 100 ? "Moderate" : aqiValue <= 150 ? "Unhealthy for Sensitive" : "Unhealthy"
        })

        // 5-day forecast
        const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
        const forecastDays: ForecastDay[] = weatherData.daily.time.slice(0, 5).map((date: string, i: number) => {
          const d = new Date(date)
          return {
            day: i === 0 ? "Today" : days[d.getDay()],
            high: Math.round(weatherData.daily.temperature_2m_max[i]),
            low: Math.round(weatherData.daily.temperature_2m_min[i]),
            condition: getWeatherCondition(weatherData.daily.weather_code[i]),
            weatherCode: weatherData.daily.weather_code[i],
          }
        })
        setForecast(forecastDays)
      } catch (err) {
        setError("Unable to load weather data. Please try again later.")
        console.error("Weather fetch error:", err)
      } finally {
        setLoading(false)
      }
    }

    fetchWeatherData()
  }, [])

  if (loading) {
    return (
      <div className="p-4 lg:p-6 flex items-center justify-center min-h-[400px]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={32} className="text-primary animate-spin" />
          <p className="text-sm text-muted-foreground">Loading Wichita weather...</p>
        </div>
      </div>
    )
  }

  if (error || !weather) {
    return (
      <div className="p-4 lg:p-6">
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
          <p className="text-sm text-destructive">{error || "Unable to load weather data"}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Current Conditions */}
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-border bg-card p-6">
          <div className="flex items-center gap-2 mb-4">
            <CloudSun size={18} className="text-primary" />
            <h2 className="text-sm font-semibold text-foreground">Wichita, KS - Current Conditions</h2>
          </div>
          <div className="flex items-start gap-8">
            <div>
              <div className="flex items-end gap-1">
                <span className="text-6xl font-bold text-foreground leading-none">{weather.temp}</span>
                <span className="text-2xl text-muted-foreground mb-2">°F</span>
              </div>
              <p className="text-sm text-muted-foreground mt-2">{weather.condition}</p>
              <p className="text-xs text-muted-foreground">Feels like {weather.feelsLike}°F</p>
            </div>
            <div className="flex-1 grid grid-cols-2 gap-4">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-secondary">
                <Droplets size={18} className="text-[var(--elevate-blue)] shrink-0" />
                <div>
                  <p className="text-xs text-muted-foreground">Humidity</p>
                  <p className="text-sm font-semibold text-foreground">{weather.humidity}%</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-xl bg-secondary">
                <Wind size={18} className="text-muted-foreground shrink-0" />
                <div>
                  <p className="text-xs text-muted-foreground">Wind</p>
                  <p className="text-sm font-semibold text-foreground">{weather.windSpeed} mph {getWindDirection(weather.windDirection)}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-xl bg-secondary">
                <Thermometer size={18} className="text-accent shrink-0" />
                <div>
                  <p className="text-xs text-muted-foreground">Dew Point</p>
                  <p className="text-sm font-semibold text-foreground">{weather.dewPoint}°F</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-xl bg-secondary">
                <Eye size={18} className="text-muted-foreground shrink-0" />
                <div>
                  <p className="text-xs text-muted-foreground">UV Index</p>
                  <p className="text-sm font-semibold text-foreground">{weather.uvIndex} - {weather.uvIndex <= 2 ? "Low" : weather.uvIndex <= 5 ? "Moderate" : weather.uvIndex <= 7 ? "High" : "Very High"}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* AQI Card */}
        <div className="rounded-2xl border border-border bg-card p-6">
          <h3 className="text-sm font-semibold text-foreground mb-4">Air Quality Index</h3>
          {aqi ? (
            <>
              <div className="flex flex-col items-center justify-center py-4">
                <span className={cn("text-5xl font-bold leading-none", getAqiColor(aqi.aqi))}>
                  {aqi.aqi}
                </span>
                <span className={cn("text-sm font-semibold mt-2", getAqiColor(aqi.aqi))}>
                  {aqi.aqiLabel}
                </span>
                <p className="text-xs text-muted-foreground mt-3 text-center leading-relaxed">
                  {aqi.aqi <= 50 
                    ? "Air quality is satisfactory with no significant pollution risk."
                    : aqi.aqi <= 100
                    ? "Air quality is acceptable. Sensitive individuals should limit prolonged outdoor exertion."
                    : "Air quality may affect sensitive groups. Consider limiting outdoor activities."
                  }
                </p>
              </div>
              <div className="w-full h-2 rounded-full bg-secondary overflow-hidden mt-3">
                <div
                  className={cn("h-full rounded-full transition-all", 
                    aqi.aqi <= 50 ? "bg-[var(--elevate-green)]" : 
                    aqi.aqi <= 100 ? "bg-primary" : 
                    aqi.aqi <= 150 ? "bg-accent" : "bg-destructive"
                  )}
                  style={{ width: `${Math.min(aqi.aqi / 3, 100)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground mt-1">
                <span>0 Good</span>
                <span>100 Moderate</span>
                <span>200 Unhealthy</span>
                <span>300+</span>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground text-center py-8">AQI data unavailable</p>
          )}
        </div>
      </div>

      {/* 5-Day Forecast */}
      <div className="rounded-2xl border border-border bg-card p-6">
        <h3 className="text-sm font-semibold text-foreground mb-4">5-Day Forecast</h3>
        <div className="grid grid-cols-5 gap-3">
          {forecast.map((day) => (
            <div key={day.day} className="flex flex-col items-center gap-3 p-4 rounded-xl bg-secondary">
              <span className="text-xs font-medium text-muted-foreground">{day.day}</span>
              {getConditionIcon(day.weatherCode)}
              <div className="flex items-center gap-1.5 text-xs">
                <span className="font-semibold text-foreground">{day.high}°</span>
                <span className="text-muted-foreground">/</span>
                <span className="text-muted-foreground">{day.low}°</span>
              </div>
              <span className="text-[10px] text-muted-foreground text-center">{day.condition}</span>
            </div>
          ))}
        </div>
      </div>

      {/* HVAC Impact Advisory */}
      <div className="rounded-2xl border border-primary/20 bg-primary/5 p-6">
        <div className="flex items-center gap-2 mb-3">
          <Thermometer size={16} className="text-primary" />
          <h3 className="text-sm font-semibold text-primary">HVAC Weather Advisory</h3>
        </div>
        <p className="text-sm text-muted-foreground leading-relaxed">
          {weather.temp >= 85 
            ? `With outdoor temps at ${weather.temp}°F and ${weather.humidity}% humidity, your AC will be working hard. Set your thermostat to 74-76°F for optimal efficiency. Avoid running major appliances during Evergy's peak hours (3-7pm).`
            : weather.temp >= 70
            ? `Pleasant conditions at ${weather.temp}°F. Consider opening windows during cooler morning hours to give your AC a break. Your system should cycle normally today.`
            : weather.temp >= 50
            ? `Mild temperatures at ${weather.temp}°F. This is a great time for a maintenance check before heating season. Your system may not need to run much today.`
            : `Cold weather at ${weather.temp}°F. Your heating system will be active. Make sure vents are unobstructed and consider setting your thermostat to 68°F while home, 62°F while sleeping.`
          }
        </p>
      </div>
    </div>
  )
}
