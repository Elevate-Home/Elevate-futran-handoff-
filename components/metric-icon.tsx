"use client"

import { cn } from "@/lib/utils"
import { useEffect, useState } from "react"

interface MetricIconProps {
  value: number
  label: string
  unit?: string
  color: "primary" | "accent" | "green" | "blue"
  size?: "sm" | "md" | "lg"
  animated?: boolean
}

const colorMap = {
  primary: {
    bg: "bg-primary/10",
    ring: "ring-primary/30",
    text: "text-primary",
    glow: "shadow-primary/20",
  },
  accent: {
    bg: "bg-accent/10",
    ring: "ring-accent/30",
    text: "text-accent",
    glow: "shadow-accent/20",
  },
  green: {
    bg: "bg-elevate-green/10",
    ring: "ring-elevate-green/30",
    text: "text-elevate-green",
    glow: "shadow-elevate-green/20",
  },
  blue: {
    bg: "bg-elevate-blue/10",
    ring: "ring-elevate-blue/30",
    text: "text-elevate-blue",
    glow: "shadow-elevate-blue/20",
  },
}

const sizeMap = {
  sm: {
    container: "w-16 h-16",
    value: "text-xl",
    unit: "text-[8px]",
    label: "text-[9px]",
    ring: "ring-2",
  },
  md: {
    container: "w-20 h-20",
    value: "text-2xl",
    unit: "text-[9px]",
    label: "text-[10px]",
    ring: "ring-2",
  },
  lg: {
    container: "w-24 h-24",
    value: "text-3xl",
    unit: "text-xs",
    label: "text-xs",
    ring: "ring-[3px]",
  },
}

export function MetricIcon({
  value,
  label,
  unit,
  color,
  size = "md",
  animated = true,
}: MetricIconProps) {
  const [displayValue, setDisplayValue] = useState(0)
  const [isHovered, setIsHovered] = useState(false)
  const colors = colorMap[color]
  const sizes = sizeMap[size]

  // Animate value on mount
  useEffect(() => {
    if (!animated) {
      setDisplayValue(value)
      return
    }

    let start = 0
    const duration = 1000
    const startTime = performance.now()

    function animate(currentTime: number) {
      const elapsed = currentTime - startTime
      const progress = Math.min(elapsed / duration, 1)
      // Ease out cubic
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplayValue(Math.round(start + (value - start) * eased))

      if (progress < 1) {
        requestAnimationFrame(animate)
      }
    }

    requestAnimationFrame(animate)
  }, [value, animated])

  return (
    <div
      className="flex flex-col items-center gap-2 cursor-pointer select-none"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div
        className={cn(
          "relative flex flex-col items-center justify-center rounded-2xl transition-all duration-300",
          sizes.container,
          colors.bg,
          sizes.ring,
          colors.ring,
          isHovered && `shadow-lg ${colors.glow} scale-105`
        )}
      >
        {/* Value */}
        <span className={cn("font-bold leading-none", sizes.value, colors.text)}>
          {displayValue}
        </span>
        {unit && (
          <span className={cn("uppercase tracking-wider mt-0.5", sizes.unit, colors.text)}>
            {unit}
          </span>
        )}

        {/* Animated ring pulse on hover */}
        {isHovered && (
          <div
            className={cn(
              "absolute inset-0 rounded-2xl animate-ping opacity-20",
              colors.bg
            )}
            style={{ animationDuration: "1.5s" }}
          />
        )}
      </div>
      <span className={cn("font-medium text-muted-foreground text-center", sizes.label)}>
        {label}
      </span>
    </div>
  )
}

// Specialized AQI Icon that changes color based on value
export function AQIMetricIcon({ value, size = "md" }: { value: number; size?: "sm" | "md" | "lg" }) {
  const getAQIColor = (aqi: number): "green" | "primary" | "accent" => {
    if (aqi <= 50) return "green"
    if (aqi <= 100) return "primary"
    return "accent"
  }

  const getAQILabel = (aqi: number): string => {
    if (aqi <= 50) return "Good"
    if (aqi <= 100) return "Moderate"
    if (aqi <= 150) return "Unhealthy (SG)"
    return "Unhealthy"
  }

  return (
    <MetricIcon
      value={value}
      label={`AQI - ${getAQILabel(value)}`}
      color={getAQIColor(value)}
      size={size}
    />
  )
}

// Temperature icon with degree unit
export function TempMetricIcon({
  value,
  label,
  color = "blue",
  size = "md",
}: {
  value: number
  label: string
  color?: "primary" | "accent" | "green" | "blue"
  size?: "sm" | "md" | "lg"
}) {
  return <MetricIcon value={value} label={label} unit="F" color={color} size={size} />
}

// Humidity icon with percent unit
export function HumidityMetricIcon({
  value,
  size = "md",
}: {
  value: number
  size?: "sm" | "md" | "lg"
}) {
  return <MetricIcon value={value} label="Humidity" unit="%" color="blue" size={size} />
}
