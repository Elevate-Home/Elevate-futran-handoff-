"use client"

import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from "react"

export type ThemePreset = "midnight" | "navy" | "contrast" | "light" | "ember" | "frost" | "golden" | "sunrise" | "monochrome" | "royal" | "sunset" | "ocean"

interface ThemeColors {
  primary: string
  accent: string
  elevateGreen: string
  elevateBlue: string
  background: string
  foreground: string
  card: string
  cardForeground: string
  secondary: string
  secondaryForeground: string
  muted: string
  mutedForeground: string
  border: string
  surface: string
}

export const themePresets: Record<ThemePreset, ThemeColors & { label: string; description: string }> = {
  midnight: {
    label: "Midnight Black",
    description: "Classic gold accents on deep black",
    primary: "#f7bd38",
    accent: "#ff5500",
    elevateGreen: "#22c55e",
    elevateBlue: "#3b82f6",
    background: "#050505",
    foreground: "#f5f5f5",
    card: "#0d0d0d",
    cardForeground: "#f5f5f5",
    secondary: "#1a1a1a",
    secondaryForeground: "#f5f5f5",
    muted: "#1a1a1a",
    mutedForeground: "#888888",
    border: "#222222",
    surface: "#111111",
  },
  navy: {
    label: "Midnight Navy",
    description: "Brand navy with warm gold highlights",
    primary: "#f7bd38",
    accent: "#ff5500",
    elevateGreen: "#22c55e",
    elevateBlue: "#60a5fa",
    background: "#0a1628",
    foreground: "#eef2f7",
    card: "#102039",
    cardForeground: "#eef2f7",
    secondary: "#162d50",
    secondaryForeground: "#eef2f7",
    muted: "#162d50",
    mutedForeground: "#7a94b8",
    border: "#1e3a5f",
    surface: "#0d1c30",
  },
  contrast: {
    label: "High Contrast",
    description: "Maximum readability, bold blacks and whites",
    primary: "#f7bd38",
    accent: "#ff5500",
    elevateGreen: "#4ade80",
    elevateBlue: "#60a5fa",
    background: "#000000",
    foreground: "#ffffff",
    card: "#0a0a0a",
    cardForeground: "#ffffff",
    secondary: "#1c1c1c",
    secondaryForeground: "#ffffff",
    muted: "#1c1c1c",
    mutedForeground: "#a0a0a0",
    border: "#333333",
    surface: "#0f0f0f",
  },
  light: {
    label: "Clean Light",
    description: "Bright, clean, and modern",
    primary: "#d4970a",
    accent: "#e04400",
    elevateGreen: "#16a34a",
    elevateBlue: "#2563eb",
    background: "#f8f9fb",
    foreground: "#111827",
    card: "#ffffff",
    cardForeground: "#111827",
    secondary: "#f1f3f5",
    secondaryForeground: "#111827",
    muted: "#f1f3f5",
    mutedForeground: "#6b7280",
    border: "#e2e5e9",
    surface: "#f4f5f7",
  },
  ember: {
    label: "Ember Glow",
    description: "Warm orange and red fire tones",
    primary: "#f97316",
    accent: "#ef4444",
    elevateGreen: "#eab308",
    elevateBlue: "#fb923c",
    background: "#0c0604",
    foreground: "#fef3e2",
    card: "#1a0f08",
    cardForeground: "#fef3e2",
    secondary: "#2a1a10",
    secondaryForeground: "#fef3e2",
    muted: "#2a1a10",
    mutedForeground: "#a8845e",
    border: "#3a2518",
    surface: "#140b06",
  },
  frost: {
    label: "Arctic Frost",
    description: "Cool blue winter feel",
    primary: "#38bdf8",
    accent: "#a78bfa",
    elevateGreen: "#34d399",
    elevateBlue: "#60a5fa",
    background: "#060d14",
    foreground: "#e8f0f8",
    card: "#0c1a28",
    cardForeground: "#e8f0f8",
    secondary: "#122438",
    secondaryForeground: "#e8f0f8",
    muted: "#122438",
    mutedForeground: "#6a8caa",
    border: "#1a3050",
    surface: "#091420",
  },
  golden: {
    label: "Golden Hour",
    description: "Warm gold background with dark accents",
    primary: "#102039",
    accent: "#ff5500",
    elevateGreen: "#166534",
    elevateBlue: "#1e40af",
    background: "#f7bd38",
    foreground: "#102039",
    card: "#fcd34d",
    cardForeground: "#102039",
    secondary: "#fbbf24",
    secondaryForeground: "#102039",
    muted: "#f59e0b",
    mutedForeground: "#1e3a5f",
    border: "#d97706",
    surface: "#fcd34d",
  },
  sunrise: {
    label: "Sunrise",
    description: "Orange warmth with navy depth",
    primary: "#ff5500",
    accent: "#f7bd38",
    elevateGreen: "#22c55e",
    elevateBlue: "#102039",
    background: "#fff7ed",
    foreground: "#102039",
    card: "#ffffff",
    cardForeground: "#102039",
    secondary: "#fed7aa",
    secondaryForeground: "#102039",
    muted: "#ffedd5",
    mutedForeground: "#78350f",
    border: "#fdba74",
    surface: "#fff7ed",
  },
  monochrome: {
    label: "Monochrome",
    description: "Sleek black, white, and gold",
    primary: "#f7bd38",
    accent: "#f7bd38",
    elevateGreen: "#a3a3a3",
    elevateBlue: "#d4d4d4",
    background: "#0a0a0a",
    foreground: "#fafafa",
    card: "#171717",
    cardForeground: "#fafafa",
    secondary: "#262626",
    secondaryForeground: "#fafafa",
    muted: "#262626",
    mutedForeground: "#a3a3a3",
    border: "#404040",
    surface: "#171717",
  },
  royal: {
    label: "Royal Navy",
    description: "Deep navy with bold orange accents",
    primary: "#ff5500",
    accent: "#f7bd38",
    elevateGreen: "#10b981",
    elevateBlue: "#6366f1",
    background: "#102039",
    foreground: "#f8fafc",
    card: "#1e3a5f",
    cardForeground: "#f8fafc",
    secondary: "#2a4a70",
    secondaryForeground: "#f8fafc",
    muted: "#1e3a5f",
    mutedForeground: "#94a3b8",
    border: "#3a5a80",
    surface: "#162d50",
  },
  sunset: {
    label: "Desert Sunset",
    description: "Gradient-inspired warm tones",
    primary: "#f7bd38",
    accent: "#ff5500",
    elevateGreen: "#84cc16",
    elevateBlue: "#f97316",
    background: "#1c0a00",
    foreground: "#fef3c7",
    card: "#2d1506",
    cardForeground: "#fef3c7",
    secondary: "#451a03",
    secondaryForeground: "#fef3c7",
    muted: "#451a03",
    mutedForeground: "#d97706",
    border: "#78350f",
    surface: "#27140a",
  },
  ocean: {
    label: "Deep Ocean",
    description: "Navy depths with gold treasures",
    primary: "#f7bd38",
    accent: "#ff5500",
    elevateGreen: "#2dd4bf",
    elevateBlue: "#22d3ee",
    background: "#0c1929",
    foreground: "#e0f2fe",
    card: "#102039",
    cardForeground: "#e0f2fe",
    secondary: "#164e63",
    secondaryForeground: "#e0f2fe",
    muted: "#164e63",
    mutedForeground: "#67e8f9",
    border: "#0e7490",
    surface: "#0e2a40",
  },
}

interface ThemeContextType {
  theme: ThemePreset
  setTheme: (theme: ThemePreset) => void
  themes: typeof themePresets
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined)

const lightBgThemes: ThemePreset[] = ["light", "golden", "sunrise"]

function applyTheme(preset: ThemePreset) {
  const t = themePresets[preset]
  const isLightBg = lightBgThemes.includes(preset)
  const root = document.documentElement
  root.style.setProperty("--background", t.background)
  root.style.setProperty("--foreground", t.foreground)
  root.style.setProperty("--card", t.card)
  root.style.setProperty("--card-foreground", t.cardForeground)
  root.style.setProperty("--popover", t.card)
  root.style.setProperty("--popover-foreground", t.cardForeground)
  root.style.setProperty("--primary", t.primary)
  root.style.setProperty("--primary-foreground", isLightBg ? "#ffffff" : "#050505")
  root.style.setProperty("--secondary", t.secondary)
  root.style.setProperty("--secondary-foreground", t.secondaryForeground)
  root.style.setProperty("--muted", t.muted)
  root.style.setProperty("--muted-foreground", t.mutedForeground)
  root.style.setProperty("--accent", t.accent)
  root.style.setProperty("--accent-foreground", isLightBg ? "#ffffff" : "#050505")
  root.style.setProperty("--border", t.border)
  root.style.setProperty("--input", t.secondary)
  root.style.setProperty("--ring", t.primary)
  root.style.setProperty("--sidebar", t.surface)
  root.style.setProperty("--sidebar-foreground", t.foreground)
  root.style.setProperty("--sidebar-primary", t.primary)
  root.style.setProperty("--sidebar-primary-foreground", isLightBg ? "#ffffff" : "#050505")
  root.style.setProperty("--sidebar-accent", t.secondary)
  root.style.setProperty("--sidebar-accent-foreground", t.secondaryForeground)
  root.style.setProperty("--sidebar-border", t.border)
  root.style.setProperty("--sidebar-ring", t.primary)
  root.style.setProperty("--elevate-gold", t.primary)
  root.style.setProperty("--elevate-orange", t.accent)
  root.style.setProperty("--elevate-green", t.elevateGreen)
  root.style.setProperty("--elevate-blue", t.elevateBlue)
  root.style.setProperty("--elevate-surface", t.surface)
  root.style.setProperty("--chart-1", t.primary)
  root.style.setProperty("--chart-2", t.accent)
  root.style.setProperty("--chart-3", t.elevateGreen)
  root.style.setProperty("--chart-4", t.elevateBlue)
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreset>("midnight")
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    try {
      const saved = localStorage.getItem("elevate-theme") as ThemePreset | null
      if (saved && themePresets[saved]) {
        setThemeState(saved)
        applyTheme(saved)
      }
    } catch {}
  }, [])

  useEffect(() => {
    if (!mounted) return
    applyTheme(theme)
  }, [theme, mounted])

  const setTheme = useCallback((newTheme: ThemePreset) => {
    setThemeState(newTheme)
    try { localStorage.setItem("elevate-theme", newTheme) } catch {}
  }, [])

  return (
    <ThemeContext.Provider value={{ theme, setTheme, themes: themePresets }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error("useTheme must be used within ThemeProvider")
  return context
}
