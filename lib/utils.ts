import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const MONTH_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"] as const
const MONTH_LONG = ["January","February","March","April","May","June","July","August","September","October","November","December"] as const

/**
 * Parse a date string like "2026-03-10" or an ISO timestamp and return
 * deterministic day / month strings that won't differ between server and client.
 */
export function parseDate(raw: string) {
  // Handles both "2026-03-10" and "2026-03-02T14:30:00Z"
  const [datePart, timePart] = raw.split("T")
  const [y, m, d] = datePart.split("-").map(Number)
  return {
    day: d,
    month: m,
    year: y,
    monthShort: MONTH_SHORT[m - 1],
    monthLong: MONTH_LONG[m - 1],
    formatted: `${MONTH_SHORT[m - 1]} ${d}, ${y}`,
    time: timePart
      ? (() => {
          const [hh, mm] = timePart.replace("Z", "").split(":")
          const h = Number(hh)
          const ampm = h >= 12 ? "PM" : "AM"
          const h12 = h % 12 || 12
          return `${MONTH_SHORT[m - 1]} ${d}, ${h12}:${mm} ${ampm}`
        })()
      : undefined,
  }
}
