export type UserRole = "free" | "paid" | "employee" | "admin"

export interface User {
  id: string
  name: string
  email: string
  role: UserRole
  avatar?: string
  creditsBalance?: number
  happyNumber?: {
    temperature: number
    humidity: number
    enthalpy: number
  }
  subscriptionActive?: boolean
}

export interface ChatMessage {
  id: string
  role: "user" | "assistant"
  content: string
  timestamp: Date
}

export interface TelemetryData {
  timestamp: string
  supplyTemp: number
  returnTemp: number
  outdoorTemp: number
  humidity: number
  staticPressure: number
  powerDraw: number
  runtime: number
  occupancy: boolean
}

export interface SystemMetrics {
  seer2: number
  hspf: number
  afue: number
  systemStatus: "running" | "idle" | "alert" | "offline"
  lastService: string
  nextService: string
  alerts: SystemAlert[]
}

export interface SystemAlert {
  id: string
  severity: "info" | "warning" | "critical"
  message: string
  timestamp: string
}

export interface IAQProduct {
  id: string
  name: string
  description: string
  price: number
  category: "filter" | "purifier" | "humidifier" | "monitor" | "uv-light"
  image: string
  isPremium: boolean
}

export interface Coupon {
  id: string
  title: string
  description: string
  discount: string
  code: string
  expiresAt: string
  isExclusive: boolean
}

export interface Appointment {
  id: string
  date: string
  time: string
  serviceType: string
  status: "scheduled" | "confirmed" | "completed" | "cancelled"
  technicianName?: string
}

export interface WeatherData {
  temp: number
  feelsLike: number
  humidity: number
  aqi: number
  aqiLabel: string
  condition: string
  icon: string
  forecast: WeatherForecast[]
}

export interface WeatherForecast {
  day: string
  high: number
  low: number
  condition: string
}

export interface HealthCondition {
  id: string
  name: string
  severity: "mild" | "moderate" | "severe"
  triggers: string[]
  hvacRecommendations: string[]
}

export interface HealthProfile {
  conditions: HealthCondition[]
  sensitivities: string[]
  preferredHumidityMin: number
  preferredHumidityMax: number
  preferredTempMin: number
  preferredTempMax: number
  airQualityThreshold: number // AQI threshold for alerts
  notes?: string
}

export interface CustomerRecord {
  id: string
  name: string
  address: string
  phone: string
  email: string
  isSubscriber: boolean
  systemType: string
  lastVisit: string
  telemetry?: TelemetryData[]
  metrics?: SystemMetrics
  healthProfile?: HealthProfile
  serviceHistory?: ServiceVisit[]
}

export interface ServiceVisit {
  id: string
  date: string
  type: string
  technicianName: string
  notes: string
  partsUsed?: string[]
  cost?: number
}

// Placeholder API functions
export async function fetchHousecallProJobs(): Promise<Appointment[]> {
  // TODO: Wire to Housecall Pro API
  return []
}

export async function createHousecallProJob(data: Partial<Appointment>): Promise<Appointment | null> {
  // TODO: Wire to Housecall Pro API
  console.log("Creating HCP job:", data)
  return null
}

export async function sendHousecallMessage(message: string): Promise<boolean> {
  // TODO: Wire to HCP messaging API
  console.log("Sending HCP message:", message)
  return true
}

export async function fetchTelemetryForCustomer(customerId: string): Promise<TelemetryData[]> {
  // TODO: Wire to SmartAC / Shelley API
  console.log("Fetching telemetry for:", customerId)
  return []
}

export function calculateSeer2(data: TelemetryData[]): number {
  // TODO: Implement real SEER2 calculation from sensor data
  if (data.length === 0) return 15.2
  const avgPower = data.reduce((sum, d) => sum + d.powerDraw, 0) / data.length
  const avgCooling = data.reduce((sum, d) => sum + (d.returnTemp - d.supplyTemp), 0) / data.length
  return Math.round((avgCooling / Math.max(avgPower, 0.1)) * 1000 * 100) / 100
}

export function calculateHspf(data: TelemetryData[]): number {
  // TODO: Implement real HSPF calculation
  if (data.length === 0) return 8.8
  return 8.8
}

export function calculateAfue(data: TelemetryData[]): number {
  // TODO: Implement real AFUE calculation
  if (data.length === 0) return 96.5
  return 96.5
}

export function calculateHappyNumber(
  comfortLogs: { temp: number; humidity: number; rating: number }[]
): { temperature: number; humidity: number; enthalpy: number } {
  // TODO: Implement enthalpy-based comfort tracking
  if (comfortLogs.length === 0) return { temperature: 72, humidity: 20, enthalpy: 45 }
  const best = comfortLogs.reduce((a, b) => (a.rating > b.rating ? a : b))
  return { temperature: best.temp, humidity: best.humidity, enthalpy: 45 }
}

export async function fetchWeatherAndAqi(location: string): Promise<WeatherData> {
  // TODO: Wire to weather API
  console.log("Fetching weather for:", location)
  return {
    temp: 78,
    feelsLike: 82,
    humidity: 45,
    aqi: 42,
    aqiLabel: "Good",
    condition: "Partly Cloudy",
    icon: "cloud-sun",
    forecast: [
      { day: "Mon", high: 82, low: 65, condition: "Sunny" },
      { day: "Tue", high: 79, low: 63, condition: "Cloudy" },
      { day: "Wed", high: 85, low: 67, condition: "Sunny" },
      { day: "Thu", high: 76, low: 60, condition: "Rain" },
      { day: "Fri", high: 80, low: 64, condition: "Sunny" },
    ],
  }
}
