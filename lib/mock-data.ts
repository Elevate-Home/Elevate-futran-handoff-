import type {
  TelemetryData,
  SystemMetrics,
  IAQProduct,
  Coupon,
  Appointment,
  WeatherData,
  CustomerRecord,
  HealthProfile,
  ServiceVisit,
} from "./types"

// Deterministic seed-based random to avoid SSR hydration mismatches
function seededRandom(seed: number) {
  const x = Math.sin(seed) * 10000
  return x - Math.floor(x)
}

// Generate 24 hours of telemetry data (deterministic)
export const mockTelemetry: TelemetryData[] = Array.from({ length: 24 }, (_, i) => ({
  timestamp: `2026-03-03T${String(i).padStart(2, "0")}:00:00Z`,
  supplyTemp: 55 + seededRandom(i * 7 + 1) * 5,
  returnTemp: 72 + seededRandom(i * 7 + 2) * 4,
  outdoorTemp: 78 + Math.sin(i / 4) * 12,
  humidity: 40 + seededRandom(i * 7 + 3) * 20,
  staticPressure: 0.45 + seededRandom(i * 7 + 4) * 0.1,
  powerDraw: 2.8 + seededRandom(i * 7 + 5) * 1.2,
  runtime: 35 + seededRandom(i * 7 + 6) * 25,
  occupancy: i >= 7 && i <= 22,
}))

export const mockMetrics: SystemMetrics = {
  seer2: 15.2,
  hspf: 8.8,
  afue: 96.5,
  systemStatus: "running",
  lastService: "2026-01-15",
  nextService: "2026-07-15",
  alerts: [
    {
      id: "a1",
      severity: "info",
      message: "Filter replacement recommended in 14 days",
      timestamp: "2026-03-01T10:00:00Z",
    },
    {
      id: "a2",
      severity: "warning",
      message: "Static pressure slightly elevated - check filter",
      timestamp: "2026-03-02T14:30:00Z",
    },
  ],
}

export const mockProducts: IAQProduct[] = [
  {
    id: "p1",
    name: 'MERV 13 Pleated Filter 20x25x4"',
    description: "High-efficiency pleated air filter. Captures 98% of airborne particles.",
    price: 24.99,
    category: "filter",
    image: "/products/filter-merv13.jpg",
    isPremium: false,
  },
  {
    id: "p2",
    name: 'MERV 16 Hospital Grade Filter 20x25x4"',
    description: "Medical-grade filtration for maximum IAQ protection.",
    price: 44.99,
    category: "filter",
    image: "/products/filter-merv16.jpg",
    isPremium: false,
  },
  {
    id: "p3",
    name: "Elevate UV-C Air Purification System",
    description: "Whole-home UV-C germicidal system. Kills 99.9% of airborne pathogens.",
    price: 899.99,
    category: "uv-light",
    image: "/products/uv-purifier.jpg",
    isPremium: true,
  },
  {
    id: "p4",
    name: "Smart Whole-Home Humidifier",
    description: "Automated humidity control integrated with your Elevate system.",
    price: 649.99,
    category: "humidifier",
    image: "/products/humidifier.jpg",
    isPremium: true,
  },
  {
    id: "p5",
    name: "IAQ Monitoring Sensor Pack",
    description: "Additional room sensors for complete home air quality mapping.",
    price: 149.99,
    category: "monitor",
    image: "/products/iaq-sensors.jpg",
    isPremium: true,
  },
  {
    id: "p6",
    name: "HEPA Portable Air Purifier",
    description: "Room-sized HEPA purifier for targeted air cleaning.",
    price: 299.99,
    category: "purifier",
    image: "/products/hepa-purifier.jpg",
    isPremium: false,
  },
]

export const mockCoupons: Coupon[] = [
  {
    id: "c1",
    title: "Spring Tune-Up Special",
    description: "Complete AC tune-up and inspection.",
    discount: "$49 (Reg. $129)",
    code: "SPRING2026",
    expiresAt: "2026-05-31",
    isExclusive: false,
  },
  {
    id: "c2",
    title: "New Customer Discount",
    description: "First-time service call discount.",
    discount: "15% Off",
    code: "WELCOME15",
    expiresAt: "2026-12-31",
    isExclusive: false,
  },
  {
    id: "c3",
    title: "VIP Member: Free Diagnostic",
    description: "Free complete system diagnostic for subscribers.",
    discount: "FREE ($199 value)",
    code: "VIP-DIAG",
    expiresAt: "2026-06-30",
    isExclusive: true,
  },
  {
    id: "c4",
    title: "Member: 20% Off IAQ Products",
    description: "Exclusive subscriber discount on all IAQ products.",
    discount: "20% Off",
    code: "MEMBER20IAQ",
    expiresAt: "2026-12-31",
    isExclusive: true,
  },
]

export const mockAppointments: Appointment[] = [
  {
    id: "apt1",
    date: "2026-03-10",
    time: "9:00 AM",
    serviceType: "AC Tune-Up",
    status: "confirmed",
    technicianName: "ElevateAI Technician",
  },
  {
    id: "apt2",
    date: "2026-03-25",
    time: "2:00 PM",
    serviceType: "Filter Replacement",
    status: "scheduled",
  },
]

export const mockWeather: WeatherData = {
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

// Health profiles for demo customers
const healthProfiles: Record<string, HealthProfile> = {
  asthmatic: {
    conditions: [
      {
        id: "h1",
        name: "Asthma",
        severity: "moderate",
        triggers: ["dust", "pollen", "mold", "pet dander", "cold air", "humidity extremes"],
        hvacRecommendations: [
          "Use MERV 13+ filters, change every 30-45 days",
          "Maintain humidity between 40-50%",
          "Install UV-C air purification",
          "Run fan continuously for better filtration",
          "Seal ductwork to prevent particulate infiltration"
        ]
      }
    ],
    sensitivities: ["dust mites", "pollen", "strong fragrances"],
    preferredHumidityMin: 40,
    preferredHumidityMax: 50,
    preferredTempMin: 68,
    preferredTempMax: 72,
    airQualityThreshold: 50,
    notes: "Daughter has severe asthma. Uses nebulizer. Bedroom HEPA unit recommended."
  },
  allergies: {
    conditions: [
      {
        id: "h2",
        name: "Seasonal Allergies",
        severity: "severe",
        triggers: ["pollen", "ragweed", "grass", "tree pollen", "mold spores"],
        hvacRecommendations: [
          "MERV 16 hospital-grade filtration during peak seasons",
          "Whole-home air purifier with HEPA",
          "Keep windows closed during high pollen days",
          "Clean air returns monthly during allergy season",
          "Consider ERV for fresh air without pollen"
        ]
      }
    ],
    sensitivities: ["cottonwood", "ragweed", "bermuda grass"],
    preferredHumidityMin: 35,
    preferredHumidityMax: 45,
    preferredTempMin: 70,
    preferredTempMax: 74,
    airQualityThreshold: 35,
    notes: "Spring and fall are worst. Takes Zyrtec daily. Prefers cooler, drier air."
  },
  chemicalSensitive: {
    conditions: [
      {
        id: "h3",
        name: "Multiple Chemical Sensitivity (MCS)",
        severity: "severe",
        triggers: ["VOCs", "cleaning products", "new carpet", "paint fumes", "pesticides", "fragrances"],
        hvacRecommendations: [
          "Activated carbon filtration for VOC removal",
          "Fresh air ventilation with ERV/HRV",
          "Avoid duct cleaning chemicals - use mechanical only",
          "Low-VOC sealants for ductwork",
          "Consider standalone HEPA with carbon for bedroom"
        ]
      }
    ],
    sensitivities: ["formaldehyde", "benzene", "cleaning chemicals", "new plastics"],
    preferredHumidityMin: 40,
    preferredHumidityMax: 55,
    preferredTempMin: 68,
    preferredTempMax: 73,
    airQualityThreshold: 25,
    notes: "Extremely sensitive. Warn before any chemical use. Use fragrance-free products only."
  },
  copd: {
    conditions: [
      {
        id: "h4",
        name: "COPD",
        severity: "severe",
        triggers: ["smoke", "dust", "cold air", "humidity extremes", "strong odors", "air pollution"],
        hvacRecommendations: [
          "Maintain strict humidity control 40-50%",
          "HEPA filtration essential",
          "Avoid rapid temperature changes",
          "CO detector near HVAC equipment",
          "UV-C for pathogen control",
          "Clean ducts annually"
        ]
      }
    ],
    sensitivities: ["smoke", "exhaust", "perfumes", "cleaning products"],
    preferredHumidityMin: 40,
    preferredHumidityMax: 50,
    preferredTempMin: 70,
    preferredTempMax: 75,
    airQualityThreshold: 40,
    notes: "On supplemental oxygen at night. Nebulizer treatments 2x daily. Critical to maintain air quality."
  },
  infant: {
    conditions: [
      {
        id: "h5",
        name: "Infant in Home",
        severity: "moderate",
        triggers: ["temperature swings", "dry air", "allergens", "pathogens"],
        hvacRecommendations: [
          "Maintain consistent 68-72F in nursery",
          "Humidity 40-60% to prevent dry skin/congestion",
          "MERV 13 minimum filtration",
          "UV-C for pathogen control",
          "Quiet fan operation at night"
        ]
      }
    ],
    sensitivities: ["dry air", "cold drafts", "dust"],
    preferredHumidityMin: 45,
    preferredHumidityMax: 55,
    preferredTempMin: 68,
    preferredTempMax: 72,
    airQualityThreshold: 50,
    notes: "6-month-old baby. Parents concerned about RSV and allergies. Recommend humidifier in nursery."
  },
  elderly: {
    conditions: [
      {
        id: "h6",
        name: "Elderly Resident",
        severity: "moderate",
        triggers: ["extreme temperatures", "poor air quality", "humidity extremes"],
        hvacRecommendations: [
          "Maintain steady temperatures - avoid swings",
          "Warmer preferred (72-76F typical)",
          "Humidity control for arthritis comfort",
          "Good filtration for respiratory health",
          "CO detection essential"
        ]
      }
    ],
    sensitivities: ["cold drafts", "dry air"],
    preferredHumidityMin: 40,
    preferredHumidityMax: 50,
    preferredTempMin: 72,
    preferredTempMax: 76,
    airQualityThreshold: 75,
    notes: "82 years old, lives alone. Check on system regularly. Prefers warmer temperatures."
  }
}

// Service history templates
const serviceHistoryTemplates: ServiceVisit[][] = [
  [
    { id: "sv1", date: "2026-02-10", type: "Spring Tune-Up", technicianName: "Elevate Tech", notes: "Cleaned coils, checked refrigerant. System running well. Discussed MERV 16 upgrade for daughter's asthma.", partsUsed: ["MERV 13 Filter"], cost: 129 },
    { id: "sv2", date: "2025-11-15", type: "Fall Inspection", technicianName: "Maria S.", notes: "Furnace inspection complete. Heat exchanger in good condition. Installed new thermostat.", partsUsed: ["Ecobee Smart Thermostat"], cost: 349 },
    { id: "sv3", date: "2025-06-22", type: "AC Repair", technicianName: "Elevate Tech", notes: "Replaced capacitor. System was struggling to start. Now operating normally.", partsUsed: ["45/5 MFD Capacitor"], cost: 189 },
  ],
  [
    { id: "sv4", date: "2026-01-22", type: "Emergency Call", technicianName: "Elevate Tech", notes: "Compressor short-cycling. Found low refrigerant - likely leak. Scheduled leak search.", cost: 99 },
    { id: "sv5", date: "2025-09-10", type: "Fall Tune-Up", technicianName: "Maria S.", notes: "Standard maintenance. Customer mentioned allergies getting worse - recommended HEPA upgrade.", partsUsed: ["MERV 13 Filter"], cost: 129 },
  ],
  [
    { id: "sv6", date: "2025-11-05", type: "Diagnostic", technicianName: "Elevate Tech", notes: "Customer not on maintenance plan. System is 12 years old, recommend replacement within 2 years. Discussed Elevate VIP subscription benefits.", cost: 99 },
  ],
  [
    { id: "sv7", date: "2026-02-28", type: "UV-C Installation", technicianName: "Elevate Tech", notes: "Installed Elevate UV-C system per customer request due to COPD. Also installed CO detector.", partsUsed: ["UV-C Air Purifier", "CO Detector"], cost: 949 },
    { id: "sv8", date: "2026-01-05", type: "Emergency Heat", technicianName: "Maria S.", notes: "No heat call. Replaced ignitor. Customer is elderly with COPD - prioritized this call.", partsUsed: ["Hot Surface Ignitor"], cost: 249 },
  ],
]

export const mockCustomers: CustomerRecord[] = [
  {
    id: "cust1",
    name: "Sarah Johnson",
    address: "1234 Maple Dr, Wichita, KS 67202",
    phone: "(316) 555-0142",
    email: "sarah.j@email.com",
    isSubscriber: true,
    systemType: "Carrier Infinity 24 - 2 Ton Split",
    lastVisit: "2026-02-10",
    telemetry: mockTelemetry,
    metrics: mockMetrics,
    healthProfile: healthProfiles.asthmatic,
    serviceHistory: serviceHistoryTemplates[0],
  },
  {
    id: "cust2",
    name: "Mike Ramirez",
    address: "5678 Oak Ave, Wichita, KS 67204",
    phone: "(316) 555-0198",
    email: "mike.r@email.com",
    isSubscriber: true,
    systemType: "Trane XR15 - 3 Ton",
    lastVisit: "2026-01-22",
    telemetry: mockTelemetry,
    metrics: { ...mockMetrics, systemStatus: "alert", seer2: 12.1, alerts: [
      { id: "a3", severity: "critical", message: "Compressor short-cycling detected", timestamp: "2026-03-02T08:15:00Z" },
      ...mockMetrics.alerts,
    ]},
    healthProfile: healthProfiles.allergies,
    serviceHistory: serviceHistoryTemplates[1],
  },
  {
    id: "cust3",
    name: "Karen Williams",
    address: "910 Elm St, Wichita, KS 67206",
    phone: "(316) 555-0234",
    email: "karen.w@email.com",
    isSubscriber: false,
    systemType: "Lennox XC21 - 2.5 Ton",
    lastVisit: "2025-11-05",
    serviceHistory: serviceHistoryTemplates[2],
  },
  {
    id: "cust4",
    name: "David Chen",
    address: "2200 Pine Ridge Ln, Wichita, KS 67208",
    phone: "(316) 555-0311",
    email: "david.chen@email.com",
    isSubscriber: true,
    systemType: "Daikin Fit - 3 Ton Inverter",
    lastVisit: "2026-02-28",
    telemetry: mockTelemetry,
    metrics: { ...mockMetrics, seer2: 17.8, hspf: 10.2 },
    healthProfile: healthProfiles.chemicalSensitive,
    serviceHistory: [
      { id: "sv9", date: "2026-02-28", type: "Carbon Filter Install", technicianName: "Elevate Tech", notes: "Customer has MCS. Installed activated carbon filter system. Using only fragrance-free materials.", partsUsed: ["Carbon Filter Housing", "4\" Carbon Filter"], cost: 399 },
    ],
  },
  {
    id: "cust5",
    name: "Margaret Thompson",
    address: "455 Sunset Blvd, Wichita, KS 67212",
    phone: "(316) 555-0422",
    email: "mthompson@email.com",
    isSubscriber: true,
    systemType: "Rheem Classic - 2.5 Ton",
    lastVisit: "2026-02-28",
    telemetry: mockTelemetry,
    metrics: mockMetrics,
    healthProfile: healthProfiles.copd,
    serviceHistory: serviceHistoryTemplates[3],
  },
  {
    id: "cust6",
    name: "The Martinez Family",
    address: "789 Birch Court, Wichita, KS 67203",
    phone: "(316) 555-0556",
    email: "martinez.family@email.com",
    isSubscriber: true,
    systemType: "Goodman GSXC18 - 4 Ton",
    lastVisit: "2026-03-01",
    telemetry: mockTelemetry,
    metrics: { ...mockMetrics, seer2: 18.5 },
    healthProfile: healthProfiles.infant,
    serviceHistory: [
      { id: "sv10", date: "2026-03-01", type: "Nursery Optimization", technicianName: "Maria S.", notes: "New parents with 6-month-old. Balanced airflow to nursery, installed room sensor. Humidifier recommendation made.", partsUsed: ["Ecobee Room Sensor"], cost: 79 },
    ],
  },
  {
    id: "cust7",
    name: "Robert Anderson",
    address: "1100 Willow Way, Wichita, KS 67207",
    phone: "(316) 555-0678",
    email: "r.anderson@email.com",
    isSubscriber: true,
    systemType: "Bryant Evolution - 2 Ton",
    lastVisit: "2026-01-05",
    telemetry: mockTelemetry,
    metrics: mockMetrics,
    healthProfile: healthProfiles.elderly,
    serviceHistory: [
      { id: "sv11", date: "2026-01-05", type: "Winter Check", technicianName: "Elevate Tech", notes: "Elderly customer living alone. System working well. Set thermostat to maintain 74F. Added our number to his emergency contacts.", cost: 0 },
    ],
  },
]
