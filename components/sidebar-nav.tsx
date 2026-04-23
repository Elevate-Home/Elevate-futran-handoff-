"use client"

import { useUserProfile } from "@/lib/user-profile-context"
import { formatTierLabelShort, isPaidTier } from "@/lib/tier-label"
import { cn } from "@/lib/utils"
import {
  LayoutDashboard,
  CalendarDays,
  CloudSun,
  Tag,
  ShoppingBag,
  Activity,
  Zap,
  PiggyBank,
  Star,
  ChevronLeft,
  ChevronRight,
  Settings,
  HeartPulse,
  MessageCircleQuestion,
  Lock,
} from "lucide-react"
import Image from "next/image"

interface NavItem {
  label: string
  icon: React.ReactNode
  page: string
  tiers: ('free' | 'paid')[]
  /**
   * When true, the tab shows with a small lock indicator for free-tier
   * users. Clicking still navigates — the destination renders the
   * LockedPreviewOverlay so users can preview what VIP unlocks.
   */
  lockedForFree?: boolean
}

const navItems: NavItem[] = [
  { label: "Dashboard", icon: <LayoutDashboard size={20} />, page: "dashboard", tiers: ["free", "paid"] },
  { label: "My System", icon: <Settings size={20} />, page: "my-system", tiers: ["free", "paid"] },
  { label: "Schedule", icon: <CalendarDays size={20} />, page: "schedule", tiers: ["free", "paid"] },
  { label: "Weather & AQI", icon: <CloudSun size={20} />, page: "weather", tiers: ["free", "paid"] },
  { label: "Coupons", icon: <Tag size={20} />, page: "coupons", tiers: ["free"] },
  // System Insights + Indoor Health are visible to free users so they
  // can navigate into the locked preview. They render with sample data
  // behind a blurred unlock CTA instead of being gated out entirely.
  { label: "System Insights", icon: <Activity size={20} />, page: "system-insights", tiers: ["free", "paid"], lockedForFree: true },
  { label: "Indoor Health", icon: <HeartPulse size={20} />, page: "indoor-health", tiers: ["free", "paid"], lockedForFree: true },
  { label: "Elevate Credits", icon: <Star size={20} />, page: "loyalty", tiers: ["free", "paid"] },
  { label: "Rewards", icon: <Star size={20} />, page: "rewards", tiers: ["paid"] },
  { label: "IAQ Store", icon: <ShoppingBag size={20} />, page: "iaq-store", tiers: ["free", "paid"] },
  { label: "Utility Tools", icon: <Zap size={20} />, page: "utility-tools", tiers: ["free", "paid"] },
  { label: "Savings Vault", icon: <PiggyBank size={20} />, page: "savings-vault", tiers: ["free", "paid"] },
  { label: "Ask a Tech", icon: <MessageCircleQuestion size={20} />, page: "ask-a-tech", tiers: ["free", "paid"] },
  { label: "Settings", icon: <Settings size={20} />, page: "settings", tiers: ["free", "paid"] },
]

interface SidebarNavProps {
  currentPage: string
  onNavigate: (page: string) => void
  collapsed: boolean
  onToggleCollapse: () => void
}

export function SidebarNav({ currentPage, onNavigate, collapsed, onToggleCollapse }: SidebarNavProps) {
  const { tier, userEmail, userName } = useUserProfile()
  const filteredItems = navItems.filter((item) => item.tiers.includes(tier))

  return (
    <aside
      className={cn(
        "flex flex-col h-full border-r border-border/60 bg-[var(--elevate-surface)]/80 backdrop-blur-xl transition-all duration-300",
        collapsed ? "w-16" : "w-60"
      )}
    >
      {/* Logo */}
      <div className="flex items-center gap-3 px-4 py-5 border-b border-border/40">
        <Image
          src="/images/elevate-home-logo.png"
          alt="Elevate Home"
          width={collapsed ? 36 : 88}
          height={collapsed ? 36 : 88}
          className="object-contain"
          style={{ width: collapsed ? 36 : 88, height: "auto" }}
          priority
        />
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-3 px-2">
        <div className="flex flex-col gap-0.5">
          {filteredItems.map((item) => {
            const isActive = currentPage === item.page
            // Show a VIP lock chip next to any nav item the free user
            // can preview but not fully unlock. Paid users never see it.
            const showLock = item.lockedForFree && tier === "free"
            return (
              <button
                key={item.page}
                onClick={() => onNavigate(item.page)}
                className={cn(
                  "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
                  "hover:bg-secondary/80 hover:text-foreground",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground"
                )}
              >
                {isActive && (
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-primary" />
                )}
                <span className="shrink-0">{item.icon}</span>
                {!collapsed && <span className="truncate flex-1 text-left">{item.label}</span>}
                {!collapsed && showLock && (
                  <Lock size={12} className="shrink-0 text-muted-foreground/70" aria-label="VIP feature" />
                )}
              </button>
            )
          })}
        </div>
      </nav>

      {/* User & Collapse */}
      <div className="border-t border-border/40 px-3 py-3">
        {!collapsed && (
          <div className="flex items-center gap-3 mb-3 px-1">
            <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-primary text-xs font-bold">
              {userName?.split(" ").map((n) => n[0]).join("") || "U"}
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-medium text-foreground truncate">{userName || "User"}</span>
              <span className="text-[10px] text-muted-foreground truncate">{userEmail || "user@elevate.ks"}</span>
            </div>
            <span
              className={cn(
                "ml-auto text-[9px] font-bold px-1.5 py-0.5 rounded-full uppercase",
                isPaidTier(tier) ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground"
              )}
            >
              {formatTierLabelShort(tier)}
            </span>
          </div>
        )}
        <button
          onClick={onToggleCollapse}
          className="flex items-center justify-center w-full rounded-lg py-2 text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>
    </aside>
  )
}
