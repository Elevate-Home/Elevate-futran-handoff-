"use client"

import { useUserProfile } from "@/lib/user-profile-context"
import { formatTierLabel, isPaidTier } from "@/lib/tier-label"
import { cn } from "@/lib/utils"
import { Menu } from "lucide-react"
import Image from "next/image"
import { useState, useRef, useEffect } from "react"

interface AppHeaderProps {
  onToggleSidebar: () => void
  pageTitle: string
}

export function AppHeader({ onToggleSidebar, pageTitle }: AppHeaderProps) {
  const { tier } = useUserProfile()

  // Consumer-facing label comes from the single `formatTierLabel` helper so
  // "Free Beta" / "VIP" is the same string in header, sidebar, and settings.
  // The "Beta" suffix for paid members used to live here as "VIP Beta" but
  // that was inconsistent with sidebar + settings which both said "VIP".
  // Settled on just "VIP" everywhere.
  const tierLabel = formatTierLabel(tier)
  const tierColor = isPaidTier(tier) ? "text-primary" : "text-muted-foreground"

  return (
    <header className="flex items-center justify-between px-4 py-3 border-b border-border bg-[var(--elevate-surface)] lg:px-6">
      <div className="flex items-center gap-3">
        <button
          onClick={onToggleSidebar}
          className="lg:hidden p-2 rounded-lg hover:bg-secondary text-muted-foreground transition-colors"
          aria-label="Toggle navigation menu"
        >
          <Menu size={20} />
        </button>
        <div className="flex items-center gap-2 lg:hidden">
          <Image
            src="/images/elevate-home-logo.png"
            alt="Elevate Home"
            width={44}
            height={44}
            className="object-contain"
            style={{ width: 44, height: "auto" }}
            priority
          />
        </div>
        <h1 className="text-sm font-semibold text-foreground hidden sm:block">{pageTitle}</h1>
      </div>

      {/* Tier Display (Read-Only) */}
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border bg-secondary">
        <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider">Tier:</span>
        <span className={cn("text-xs font-semibold", tierColor)}>
          {tierLabel}
        </span>
      </div>
    </header>
  )
}
