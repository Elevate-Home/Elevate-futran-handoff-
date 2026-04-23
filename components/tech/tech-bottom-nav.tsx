"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { getActiveTechNavItem, TECH_NAV } from "@/lib/tech/nav"

/**
 * Fixed bottom nav for the tech app.
 *
 * Field-ergonomic choices:
 *   - Two destinations means large tap targets (each ≥ 44×44 per
 *     WCAG 2.5.5 + Apple HIG). With only two, we let them span
 *     50/50.
 *   - Icon above label so the intent reads at a glance even when
 *     the screen glares or hands are gloved.
 *   - Active state uses the gold --primary accent so it stands out
 *     against the dark chrome without relying on hue alone.
 *   - env(safe-area-inset-bottom) keeps the tab row above iOS's
 *     home indicator.
 */
export function TechBottomNav() {
  const pathname = usePathname() ?? ""
  const activeHref = getActiveTechNavItem(pathname)?.href ?? null

  return (
    <nav
      aria-label="Tech app primary navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <ul className="mx-auto flex max-w-2xl items-stretch">
        {TECH_NAV.map((item) => {
          const Icon = item.icon
          const isActive = activeHref === item.href
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-2 py-2 text-[11px] font-medium transition-colors ${
                  isActive
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon
                  size={22}
                  strokeWidth={isActive ? 2.25 : 1.75}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
