import type { LucideIcon } from "lucide-react"
import { LayoutGrid, Briefcase } from "lucide-react"

/**
 * Single source of truth for the tech app navigation.
 *
 * Kept deliberately short: this is a mobile-first field tool and the
 * bottom nav works best at 2–3 destinations with large tap targets.
 * "Schedule" lives in the deferred 7.5 scope; when it ships it becomes
 * a third tab here without touching the shell.
 *
 * Mirror of lib/admin/nav.ts for the admin surface. Shape is identical
 * so helpers / active-item lookups read the same.
 */
export type TechNavItem = {
  /** Path the item navigates to. */
  href: string
  /** Display label (used in header + bottom nav). */
  label: string
  /** Subtitle shown in the app header for this destination. */
  subtitle: string
  /** lucide-react icon component. */
  icon: LucideIcon
}

export const TECH_NAV: TechNavItem[] = [
  {
    href: "/tech/console",
    label: "Console",
    subtitle: "Today's customers & active job",
    icon: LayoutGrid,
  },
  {
    href: "/tech/my-jobs",
    label: "My Jobs",
    subtitle: "Assigned jobs across the schedule window",
    icon: Briefcase,
  },
]

/**
 * Resolve nav metadata for the current pathname. Mirrors
 * getActiveNavItem() in lib/admin/nav.ts — longest-prefix wins so
 * deep routes like /tech/jobs/:id resolve back to "My Jobs" for
 * header display.
 */
export function getActiveTechNavItem(pathname: string): TechNavItem | null {
  // Job detail routes live under /tech/jobs/:id but belong to the
  // "My Jobs" tab conceptually.
  if (pathname.startsWith("/tech/jobs/")) {
    return TECH_NAV.find((i) => i.href === "/tech/my-jobs") ?? null
  }

  let best: TechNavItem | null = null
  for (const item of TECH_NAV) {
    if (pathname === item.href || pathname.startsWith(item.href + "/")) {
      if (!best || item.href.length > best.href.length) {
        best = item
      }
    }
  }
  return best
}
