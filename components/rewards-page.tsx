'use client'

import { useEffect, useState } from 'react'
import { Star, Gift, TrendingUp, Copy, Check, Zap, Loader2, Lock } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { parseDate } from '@/lib/utils'
import {
  getTierFromCredits,
  getNextTier,
  getTierProgress,
  getCreditsToNextTier,
} from '@/lib/loyalty-tiers'
import {
  getLoyaltyData,
  getUserAchievements,
  type LoyaltyBadge,
  type LoyaltyTransaction,
  type AchievementBadge,
  type UpcomingMilestone,
} from '@/app/actions/loyalty'
import { useUserProfile } from '@/lib/user-profile-context'

// Demo Mode fixture so visitors see a fully populated Rewards page.
// Mirrors the shape of getLoyaltyData() so we can drop it straight in.
//
// NOTE (Endphase 4, Credits never-$): the Rewards surface no longer
// converts credits to a dollar amount anywhere in the UI. Credits
// redeem against Elevate service perks (tier benefits, priority
// scheduling, bonus coverage) — not cash, not gift cards. Showing a
// per-credit USD rate before a real redemption pipeline exists creates
// a legal/expectation liability we don't want to carry. When the real
// redemption flow ships, it will surface perk-specific pricing at the
// point of redemption, not a blanket conversion rate on the dashboard.
const DEMO_REWARDS_TRANSACTIONS: LoyaltyTransaction[] = [
  {
    id: 'demo-rw-1',
    credits: 100,
    type: 'earn',
    reason: 'Welcome bonus',
    created_at: '2026-02-02T12:00:00Z',
  },
  {
    id: 'demo-rw-2',
    credits: 150,
    type: 'earn',
    reason: 'Completed comfort profile',
    created_at: '2026-02-09T15:20:00Z',
  },
  {
    id: 'demo-rw-3',
    credits: 75,
    type: 'earn',
    reason: 'Referred a neighbor',
    created_at: '2026-02-24T09:45:00Z',
  },
  {
    id: 'demo-rw-4',
    credits: -50,
    type: 'spend',
    reason: 'Redeemed for priority scheduling',
    created_at: '2026-03-04T11:05:00Z',
  },
]

const DEMO_REWARDS_BADGES: LoyaltyBadge[] = [
  { id: 'early', name: 'Early Adopter', description: 'Preordered before public launch', icon: '🚀', unlocked: true },
  { id: 'profile', name: 'Profile Pro', description: 'Completed a full comfort profile', icon: '🎯', unlocked: true },
  { id: 'referrer', name: 'Neighborhood Hero', description: 'Referred at least one neighbor', icon: '🤝', unlocked: true },
  { id: 'vip-sensors', name: 'Live System', description: 'Installed VIP monitoring sensors', icon: '📡', unlocked: false },
]

export function RewardsPage() {
  const { userId, isDemo } = useUserProfile()
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [credits, setCredits] = useState(0)
  const [transactions, setTransactions] = useState<LoyaltyTransaction[]>([])
  const [badges, setBadges] = useState<LoyaltyBadge[]>([])
  // DB-backed achievements (Phase 3). Falls back to demo badges if table is empty.
  const [earnedAchievements, setEarnedAchievements] = useState<AchievementBadge[]>([])
  const [upcomingMilestones, setUpcomingMilestones] = useState<UpcomingMilestone[]>([])
  const [achievementsLoaded, setAchievementsLoaded] = useState(false)

  useEffect(() => {
    // Demo Mode bypasses the server action (which would redirect to /login)
    // and renders the fixture above so the UI feels fully alive.
    if (isDemo) {
      setCredits(275)
      setTransactions(DEMO_REWARDS_TRANSACTIONS)
      setBadges(DEMO_REWARDS_BADGES)
      setLoading(false)
      setAchievementsLoaded(true)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    getLoyaltyData()
      .then((result) => {
        if (cancelled) return
        if (!result.success) {
          setError(result.error ?? 'Could not load rewards data')
        }
        setCredits(result.credits)
        setTransactions(result.transactions ?? [])
        setBadges(result.badges ?? [])
      })
      .catch((e) => {
        if (cancelled) return
        setError(e?.message ?? 'Could not load rewards data')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isDemo])

  // Load DB achievements separately so they don't block the main render
  useEffect(() => {
    if (isDemo || !userId) {
      setAchievementsLoaded(true)
      return
    }
    getUserAchievements(userId)
      .then(({ earned, upcoming }) => {
        setEarnedAchievements(earned)
        setUpcomingMilestones(upcoming)
        setAchievementsLoaded(true)
      })
      .catch(() => {
        // Silently fall back to legacy badges
        setAchievementsLoaded(true)
      })
  }, [isDemo, userId])

  const currentTier = getTierFromCredits(credits)
  const nextTier = getNextTier(credits)
  const creditsToNext = getCreditsToNextTier(credits)
  const tierProgress = getTierProgress(credits)

  // Credits earned this calendar month (real math from the ledger).
  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const earnedThisMonth = transactions
    .filter((tx) => {
      const d = new Date(tx.created_at)
      return d >= monthStart && tx.credits > 0
    })
    .reduce((sum, tx) => sum + tx.credits, 0)
  const activitiesThisMonth = transactions.filter((tx) => {
    const d = new Date(tx.created_at)
    return d >= monthStart
  }).length

  // Deterministic referral link derived from the user's id so it's
  // stable across reloads (not the random one the old UI generated).
  const referralCode = userId ? userId.slice(0, 8) : 'preview'
  const referralLink = `https://elevateks.com/join?ref=${referralCode}`

  const handleCopyReferral = () => {
    navigator.clipboard.writeText(referralLink)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (loading) {
    return (
      <div className="p-4 lg:p-6 flex items-center justify-center gap-3 text-muted-foreground">
        <Loader2 size={16} className="animate-spin" />
        <span className="text-sm">Loading rewards…</span>
      </div>
    )
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          {error}
        </div>
      )}

      {/* Credits Balance */}
      <Card className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-transparent to-accent/5 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Star size={16} className="text-primary" />
            <span className="text-xs font-bold uppercase tracking-wider text-primary">Elevate Credits</span>
          </div>
          <Badge className={`${currentTier.color} text-white`}>{currentTier.name}</Badge>
        </div>
        <div className="flex items-end gap-2 mb-6">
          <span className="text-5xl font-bold text-foreground leading-none">{credits}</span>
          <span className="text-sm text-muted-foreground mb-1">credits</span>
        </div>
        {nextTier ? (
          <div className="bg-black/20 rounded-xl p-3 mb-4">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-medium text-foreground">Progress to {nextTier.name}</span>
              <span className="text-xs text-muted-foreground">{creditsToNext} more</span>
            </div>
            <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-primary to-accent transition-all duration-500"
                style={{ width: `${tierProgress * 100}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="bg-black/20 rounded-xl p-3 mb-4">
            <p className="text-xs font-medium text-foreground">Top tier unlocked</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">You&apos;ve reached Platinum — maximum perks active.</p>
          </div>
        )}
        <p className="text-xs text-muted-foreground">Earn through referrals, service visits, and loyalty milestones.</p>
      </Card>

      {/* Stats Grid */}
      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-emerald-500/10 flex items-center justify-center shrink-0">
            <Gift size={20} className="text-emerald-400" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">Referral Bonus</p>
            <p className="text-lg font-bold text-foreground">50 credits</p>
            <p className="text-[10px] text-muted-foreground">Per successful referral</p>
          </div>
        </Card>

        <Card className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
            <TrendingUp size={20} className="text-primary" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">This Month</p>
            <p className="text-lg font-bold text-foreground">
              {earnedThisMonth > 0 ? `+${earnedThisMonth} earned` : 'No activity yet'}
            </p>
            <p className="text-[10px] text-muted-foreground">
              {activitiesThisMonth > 0
                ? `From ${activitiesThisMonth} ${activitiesThisMonth === 1 ? 'activity' : 'activities'}`
                : 'Earn credits to see activity'}
            </p>
          </div>
        </Card>

        {/*
          Tier perks card. Replaces the old "Redemption Value" card,
          which displayed credits as a dollar amount using a fixed
          10¢/credit rate. That framing was dropped in Endphase 4:
            - No real redemption endpoint existed, so the USD figure
              was aspirational, not a commitment we could honor.
            - Credits aren't a stored-value product; they redeem
              against service perks (priority scheduling, bonus
              coverage, bonus service visits), and those perks are
              priced at the redemption point — not in advance.
            - Labeling credits as "$X.XX" invited gift-card-style
              expectations we'd rather not set.
          The replacement card names the user's current tier and
          points them at the Loyalty page for the perks detail.
        */}
        <Card className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
            <Zap size={20} className="text-accent" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">Credits Unlock</p>
            <p className="text-lg font-bold text-foreground">
              {currentTier.name} perks
            </p>
            <p className="text-[10px] text-muted-foreground">
              {nextTier
                ? `${creditsToNext} more until ${nextTier.name}`
                : "Top-tier benefits active"}
            </p>
          </div>
        </Card>
      </div>

      {/* Referral Card */}
      <Card className="rounded-2xl border border-accent/30 bg-accent/5 backdrop-blur-sm p-6">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-1">Share with Neighbors</h3>
            <p className="text-xs text-muted-foreground">Earn 50 credits for each friend who joins Elevate</p>
          </div>
        </div>
        <div className="bg-black/20 rounded-xl p-3 mb-4 flex items-center gap-2">
          <input
            type="text"
            value={referralLink}
            readOnly
            className="flex-1 bg-transparent text-xs text-foreground outline-none truncate"
          />
          <button
            onClick={handleCopyReferral}
            className="flex items-center gap-1 px-3 py-1 rounded-lg bg-primary/20 hover:bg-primary/30 transition-colors text-primary"
          >
            {copied ? (
              <>
                <Check size={14} />
                <span className="text-xs font-medium">Copied</span>
              </>
            ) : (
              <>
                <Copy size={14} />
                <span className="text-xs font-medium">Copy</span>
              </>
            )}
          </button>
        </div>
        <p className="text-[10px] text-muted-foreground">Each referral gives you both 50 credits</p>
      </Card>

      {/* Badges & Achievements */}
      <div className="flex flex-col gap-4">
        <h3 className="text-sm font-semibold text-foreground">Badges &amp; Achievements</h3>

        {/* DB-backed earned achievements, falls back to legacy badges if none */}
        {achievementsLoaded && earnedAchievements.length > 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {earnedAchievements.map((a) => (
              <Card key={a.id} className="rounded-xl border border-primary/40 bg-primary/10 p-4 text-center transition-all">
                {a.badge_image_url ? (
                  <img src={a.badge_image_url} alt={a.title} className="h-12 w-12 rounded-xl object-cover mx-auto mb-2 border border-border" />
                ) : (
                  <div className="h-12 w-12 rounded-xl bg-primary/20 flex items-center justify-center mx-auto mb-2">
                    <Star size={20} className="text-primary" />
                  </div>
                )}
                <p className="text-xs font-semibold text-foreground mb-1">{a.title}</p>
                <p className="text-[10px] text-muted-foreground">{a.description ?? ''}</p>
                <div className="mt-2 text-primary text-xs font-bold">Unlocked</div>
              </Card>
            ))}
          </div>
        ) : achievementsLoaded ? (
          // Fallback to legacy hardcoded badges
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {badges.map((badge) => (
              <Card
                key={badge.id}
                className={`rounded-xl border p-4 text-center transition-all ${
                  badge.unlocked
                    ? 'border-primary/40 bg-primary/10'
                    : 'border-border/40 bg-secondary/40 opacity-60'
                }`}
              >
                <div className="text-2xl mb-2">{badge.icon}</div>
                <p className="text-xs font-semibold text-foreground mb-1">{badge.name}</p>
                <p className="text-[10px] text-muted-foreground">{badge.description}</p>
                {badge.unlocked ? (
                  <div className="mt-2 text-primary text-xs font-bold">Unlocked</div>
                ) : (
                  <div className="mt-2 text-muted-foreground text-xs">Locked</div>
                )}
              </Card>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
            <Loader2 size={12} className="animate-spin" />Loading achievements...
          </div>
        )}

        {/* Upcoming milestones strip (DB only, hidden when empty) */}
        {achievementsLoaded && upcomingMilestones.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground">Upcoming Milestones</p>
            <div className="flex flex-col gap-2">
              {upcomingMilestones.map((m) => (
                <div key={m.id} className="flex items-center gap-3 rounded-xl border border-border/40 bg-secondary/30 px-4 py-3 opacity-70">
                  <Lock size={14} className="text-muted-foreground shrink-0" />
                  {m.badge_image_url ? (
                    <img src={m.badge_image_url} alt={m.title} className="h-7 w-7 rounded-md object-cover border border-border grayscale" />
                  ) : (
                    <div className="h-7 w-7 rounded-md bg-muted border border-border flex items-center justify-center">
                      <Star size={12} className="text-muted-foreground" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-foreground">{m.title}</p>
                    {m.description && <p className="text-[10px] text-muted-foreground truncate">{m.description}</p>}
                  </div>
                  <div className="text-right shrink-0">
                    {m.credits_reward > 0 && (
                      <p className="text-[10px] text-primary font-mono">+{m.credits_reward}</p>
                    )}
                    <p className="text-[10px] text-muted-foreground">Score: {m.tier_score_value}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Credit History */}
      <div>
        <h3 className="text-sm font-semibold text-foreground mb-4">Credit History</h3>
        <Card className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-4">
          {transactions.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-muted-foreground">No credits earned yet.</p>
              <p className="text-xs text-muted-foreground mt-1">
                Your Welcome Bonus and any future activity will show up here.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {transactions.map((entry) => {
                const isSpend = entry.type === 'spend' || entry.credits < 0
                const magnitude = Math.abs(entry.credits)
                return (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-secondary/40 hover:bg-secondary/60 transition-colors"
                  >
                    <div>
                      <p className="text-sm font-medium text-foreground capitalize">
                        {entry.reason || entry.type}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {parseDate(entry.created_at).formatted}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-bold ${
                        isSpend ? 'text-primary' : 'text-emerald-400'
                      }`}
                    >
                      {isSpend ? '−' : '+'}
                      {magnitude}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
