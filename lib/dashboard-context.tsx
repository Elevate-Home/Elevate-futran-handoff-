"use client"

import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from "react"

export type WidgetId =
  | "metrics"
  | "weather"
  | "appointment"
  | "coupons"
  | "quick-actions"
  | "happy-number"
  | "temperature-chart"
  | "alerts"
  | "rewards"

export interface WidgetConfig {
  id: WidgetId
  label: string
  visible: boolean
  order: number
}

const defaultFreeWidgets: WidgetConfig[] = [
  { id: "quick-actions", label: "Quick Actions", visible: true, order: 0 },
  { id: "appointment", label: "Upcoming Service", visible: true, order: 1 },
  { id: "weather", label: "Weather & AQI", visible: true, order: 2 },
  { id: "coupons", label: "Current Deals", visible: true, order: 3 },
]

const defaultPaidWidgets: WidgetConfig[] = [
  { id: "metrics", label: "System Metrics", visible: true, order: 0 },
  { id: "happy-number", label: "Happy Number", visible: true, order: 1 },
  { id: "temperature-chart", label: "Temperature Chart", visible: true, order: 2 },
  { id: "alerts", label: "System Alerts", visible: true, order: 3 },
  { id: "appointment", label: "Upcoming Service", visible: true, order: 4 },
  { id: "rewards", label: "Rewards Balance", visible: true, order: 5 },
]

interface DashboardContextType {
  freeWidgets: WidgetConfig[]
  paidWidgets: WidgetConfig[]
  reorderWidgets: (isPaid: boolean, widgets: WidgetConfig[]) => void
  toggleWidget: (isPaid: boolean, widgetId: WidgetId) => void
  isEditMode: boolean
  setEditMode: (value: boolean) => void
}

const DashboardContext = createContext<DashboardContextType | undefined>(undefined)

export function DashboardProvider({ children }: { children: ReactNode }) {
  const [freeWidgets, setFreeWidgets] = useState<WidgetConfig[]>(defaultFreeWidgets)
  const [paidWidgets, setPaidWidgets] = useState<WidgetConfig[]>(defaultPaidWidgets)
  const [isEditMode, setEditMode] = useState(false)

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const savedFree = localStorage.getItem("elevate-dashboard-free")
      const savedPaid = localStorage.getItem("elevate-dashboard-paid")
      if (savedFree) setFreeWidgets(JSON.parse(savedFree))
      if (savedPaid) setPaidWidgets(JSON.parse(savedPaid))
    } catch {
      // localStorage not available
    }
  }, [])

  const reorderWidgets = useCallback((isPaid: boolean, widgets: WidgetConfig[]) => {
    const reordered = widgets.map((w, i) => ({ ...w, order: i }))
    if (isPaid) {
      setPaidWidgets(reordered)
      try { localStorage.setItem("elevate-dashboard-paid", JSON.stringify(reordered)) } catch {}
    } else {
      setFreeWidgets(reordered)
      try { localStorage.setItem("elevate-dashboard-free", JSON.stringify(reordered)) } catch {}
    }
  }, [])

  const toggleWidget = useCallback((isPaid: boolean, widgetId: WidgetId) => {
    if (isPaid) {
      setPaidWidgets((prev) => {
        const updated = prev.map((w) =>
          w.id === widgetId ? { ...w, visible: !w.visible } : w
        )
        try { localStorage.setItem("elevate-dashboard-paid", JSON.stringify(updated)) } catch {}
        return updated
      })
    } else {
      setFreeWidgets((prev) => {
        const updated = prev.map((w) =>
          w.id === widgetId ? { ...w, visible: !w.visible } : w
        )
        try { localStorage.setItem("elevate-dashboard-free", JSON.stringify(updated)) } catch {}
        return updated
      })
    }
  }, [])

  return (
    <DashboardContext.Provider
      value={{
        freeWidgets,
        paidWidgets,
        reorderWidgets,
        toggleWidget,
        isEditMode,
        setEditMode,
      }}
    >
      {children}
    </DashboardContext.Provider>
  )
}

export function useDashboard() {
  const context = useContext(DashboardContext)
  if (!context) throw new Error("useDashboard must be used within DashboardProvider")
  return context
}
