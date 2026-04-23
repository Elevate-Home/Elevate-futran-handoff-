import type { LucideIcon } from "lucide-react"
import {
  LayoutDashboard,
  Users,
  ClipboardList,
  UserSearch,
  ShoppingBag,
  Ticket,
  FileText,
  Briefcase,
  Settings2,
  ScrollText,
  Cog,
  Trophy,
} from "lucide-react"

/**
 * Single source of truth for the admin sidebar.
 *
 * Imported by <AdminSidebar> to render the nav and by <AdminHeader> to
 * derive the page title from the current pathname. Keeping this in one
 * place avoids sidebar / title drift and makes adding a new section a
 * one-line change.
 *
 * `implemented: false` entries render visibly in the sidebar (so the
 * admin sees the full Phase 2+ roadmap) but are disabled — no href, no
 * click handler, a subtle "Phase 2" chip. This matches the user's
 * explicit choice to show the full 11-section menu from day one.
 */
export type AdminNavItem = {
  /** Path the item navigates to when implemented. */
  href: string
  /** Display label in the sidebar. */
  label: string
  /** Subtitle shown in the page header for this section. */
  subtitle: string
  /** lucide-react icon component. */
  icon: LucideIcon
  /** True once this section is live; false renders the item disabled. */
  implemented: boolean
}

export const ADMIN_NAV: AdminNavItem[] = [
  {
    href: "/admin",
    label: "Dashboard",
    subtitle: "Operations overview",
    icon: LayoutDashboard,
    implemented: true,
  },
  {
    href: "/admin/users",
    label: "User Management",
    subtitle: "All accounts across every tier",
    icon: Users,
    implemented: true,
  },
  {
    href: "/admin/preorders",
    label: "Preorders",
    subtitle: "$49 VIP reservations & fulfillment",
    icon: ClipboardList,
    implemented: true,
  },
  {
    href: "/admin/customers",
    label: "Customer Lookup",
    subtitle: "Fast office support console",
    icon: UserSearch,
    implemented: true,
  },
  {
    href: "/admin/store",
    label: "IAQ Store Manager",
    subtitle: "Products, inventory & merchandising",
    icon: ShoppingBag,
    implemented: true,
  },
  {
    href: "/admin/coupons",
    label: "Coupons & Promotions",
    subtitle: "Offers, codes & redemption rules",
    icon: Ticket,
    implemented: true,
  },
  {
    href: "/admin/content",
    label: "Content Manager",
    subtitle: "Banners, FAQs & announcements",
    icon: FileText,
    implemented: true,
  },
  {
    href: "/admin/employees",
    label: "Employee Access",
    subtitle: "Roles, territories & permissions",
    icon: Briefcase,
    implemented: true,
  },
  {
    href: "/admin/controls",
    label: "Admin Controls",
    subtitle: "Feature flags & system policies",
    icon: Settings2,
    implemented: true,
  },
  {
    href: "/admin/audit",
    label: "Audit Logs",
    subtitle: "User & admin action history",
    icon: ScrollText,
    implemented: true,
  },
  {
    href: "/admin/settings",
    label: "Settings",
    subtitle: "Branding, legal & support",
    icon: Cog,
    implemented: true,
  },
  {
    href: "/admin/rewards",
    label: "Rewards Manager",
    subtitle: "Credits economy, achievements & loyalty",
    icon: Trophy,
    implemented: true,
  },
]

/**
 * Look up nav metadata for the current pathname. Supports deep paths
 * (e.g. /admin/users/abc-123 resolves back to the User Management item
 * via longest-prefix match) so header titles stay accurate on nested
 * routes we may add later.
 */
export function getActiveNavItem(pathname: string): AdminNavItem | null {
  // Longest-prefix wins so /admin/users/abc beats /admin when both match.
  let best: AdminNavItem | null = null
  for (const item of ADMIN_NAV) {
    if (pathname === item.href || pathname.startsWith(item.href + "/")) {
      if (!best || item.href.length > best.href.length) {
        best = item
      }
    }
  }
  return best
}
