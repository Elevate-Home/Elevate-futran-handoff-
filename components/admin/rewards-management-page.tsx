"use client"

import { useState } from "react"
import { Trophy, Zap, Award, Star, Store, BookOpen } from "lucide-react"
import { RewardsProgramRulesTab } from "./rewards-program-rules-tab"
import { RewardsAchievementsTab } from "./rewards-achievements-tab"
import { RewardsTiersTab } from "./rewards-tiers-tab"
import { RewardsStoreTab } from "./rewards-store-tab"
import { RewardsLedgerTab } from "./rewards-ledger-tab"

const TABS = [
  { id: "rules",        label: "Program Rules",   icon: Zap,      description: "Credit-earning campaigns & triggers" },
  { id: "achievements", label: "Achievements",    icon: Award,    description: "Milestone badges & loyalty progress" },
  { id: "tiers",        label: "Loyalty Tiers",   icon: Star,     description: "Bronze → Platinum rank configuration" },
  { id: "store",        label: "Credits Store",   icon: Store,    description: "Credits-only redemption catalog" },
  { id: "ledger",       label: "Ledger",          icon: BookOpen, description: "Manual adjustments & redemption queue" },
] as const

type TabId = typeof TABS[number]["id"]

export function RewardsManagementPage() {
  const [activeTab, setActiveTab] = useState<TabId>("rules")

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/10 border border-amber-500/20">
            <Trophy className="h-5 w-5 text-amber-400" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-foreground">Rewards Manager</h1>
            <p className="text-xs text-muted-foreground">Credits economy, achievements &amp; loyalty ranks</p>
          </div>
        </div>

        {/* Architecture note */}
        <div className="hidden md:flex items-center gap-2 rounded-md border border-amber-500/20 bg-amber-500/5 px-3 py-2">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0" />
          <p className="text-xs text-amber-300/80">
            Loyalty Rank is separate from Free/VIP access tier — editing here does not affect app access.
          </p>
        </div>
      </div>

      {/* Tab nav */}
      <div className="border-b border-border">
        <nav className="flex gap-1 overflow-x-auto" role="tablist">
          {TABS.map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={[
                  "flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors",
                  isActive
                    ? "border-amber-400 text-amber-400"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:border-border",
                ].join(" ")}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {tab.label}
              </button>
            )
          })}
        </nav>
      </div>

      {/* Tab content */}
      <div role="tabpanel">
        {activeTab === "rules"        && <RewardsProgramRulesTab />}
        {activeTab === "achievements" && <RewardsAchievementsTab />}
        {activeTab === "tiers"        && <RewardsTiersTab />}
        {activeTab === "store"        && <RewardsStoreTab />}
        {activeTab === "ledger"       && <RewardsLedgerTab />}
      </div>
    </div>
  )
}
