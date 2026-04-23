'use client'

import { useEffect, useState } from 'react'
import {
  getLoyaltyData,
  spendCredits,
  getCreditStoreItemsForConsumer,
  redeemCreditStoreItem,
  type CreditStoreItemPublic,
} from '@/app/actions/loyalty'
import { useUserProfile } from '@/lib/user-profile-context'
import { DemoGateDialog, useDemoGate } from '@/components/demo-gate-dialog'
import {
  getTierFromCredits,
  getNextTier,
  getCreditsToNextTier,
} from '@/lib/loyalty-tiers'
import {
  Star,
  Zap,
  TrendingUp,
  Share2,
  ShoppingCart,
  X,
  Check,
  Copy,
  Loader2,
  AlertTriangle,
  Sparkles,
  Gift,
  Filter,
} from 'lucide-react'

interface LoyaltyTransaction {
  id: string
  credits: number
  type: string
  reason: string
  created_at: string
}

interface LoyaltyData {
  credits: number
  transactions: LoyaltyTransaction[]
}

/**
 * Fallback catalog used when credit_store_items is empty or unavailable.
 * Never show dollar values to consumers — only the perk name and credit cost.
 */
const FALLBACK_REDEMPTION_OPTIONS: CreditStoreItemPublic[] = [
  {
    id: 'service-credit',
    title: 'Service Visit Credit',
    subtitle: null,
    description: 'A perk applied to your next scheduled service visit',
    image_url: null,
    credits_cost: 50000,
    category: 'service_perks',
    is_featured: false,
    requires_approval: true,
  },
  {
    id: 'filter-upgrade',
    title: 'Free Filter Upgrade',
    subtitle: null,
    description: 'Upgrade to MERV 13 on your next filter order',
    image_url: null,
    credits_cost: 25000,
    category: 'filters',
    is_featured: false,
    requires_approval: true,
  },
  {
    id: 'priority-service',
    title: 'Priority Dispatch',
    subtitle: null,
    description: 'Move to the front of the queue for one service call',
    image_url: null,
    credits_cost: 50000,
    category: 'service_perks',
    is_featured: false,
    requires_approval: true,
  },
  {
    id: 'tune-up-credit',
    title: 'Annual Tune-Up Perk',
    subtitle: null,
    description: 'A perk applied to your spring or fall maintenance visit',
    image_url: null,
    credits_cost: 100000,
    category: 'service_perks',
    is_featured: false,
    requires_approval: true,
  },
]

const DEMO_LOYALTY_DATA: LoyaltyData = {
  credits: 275000,
  transactions: [
    { id: 'demo-tx-1', credits: 500000, type: 'earn', reason: 'App download bonus', created_at: '2026-02-02T12:00:00Z' },
    { id: 'demo-tx-2', credits: 100000, type: 'earn', reason: 'Preorder confirmed', created_at: '2026-02-09T15:20:00Z' },
    { id: 'demo-tx-3', credits: 100000, type: 'earn', reason: 'Referred a neighbor', created_at: '2026-02-24T09:45:00Z' },
    { id: 'demo-tx-4', credits: -25000, type: 'spend', reason: 'Redeem: Free Filter Upgrade', created_at: '2026-03-04T11:05:00Z' },
  ],
}

const STORE_CATEGORIES = [
  { value: 'all', label: 'All Rewards' },
  { value: 'filters', label: 'Filters' },
  { value: 'iaq', label: 'IAQ' },
  { value: 'thermostats', label: 'Thermostats' },
  { value: 'service_perks', label: 'Service Perks' },
  { value: 'seasonal_giveaway', label: 'Giveaways' },
  { value: 'grand_prize', label: 'Grand Prize' },
]

export function LoyaltyPage() {
  const { userId, isDemo } = useUserProfile()
  const gate = useDemoGate()
  const [data, setData] = useState<LoyaltyData | null>(null)
  const [loading, setLoading] = useState(true)
  const [storeItems, setStoreItems] = useState<CreditStoreItemPublic[]>([])
  const [storeLoading, setStoreLoading] = useState(true)
  const [activeCategory, setActiveCategory] = useState('all')

  // Per-item redeem state
  const [redeemingId, setRedeemingId] = useState<string | null>(null)
  const [redeemError, setRedeemError] = useState<string | null>(null)
  const [redeemSuccess, setRedeemSuccess] = useState<string | null>(null)

  // Confirm modal
  const [confirmItem, setConfirmItem] = useState<CreditStoreItemPublic | null>(null)

  // Referral
  const [copied, setCopied] = useState(false)

  const reload = async () => {
    if (isDemo) {
      setData(DEMO_LOYALTY_DATA)
      setLoading(false)
      setStoreItems(FALLBACK_REDEMPTION_OPTIONS)
      setStoreLoading(false)
      return
    }
    const result = await getLoyaltyData()
    if (result.success) {
      setData({ credits: result.credits, transactions: result.transactions || [] })
    }
    setLoading(false)
  }

  const loadStoreItems = async () => {
    if (isDemo) return
    setStoreLoading(true)
    const res = await getCreditStoreItemsForConsumer()
    if (res.success && res.items.length > 0) {
      setStoreItems(res.items)
    } else {
      setStoreItems(FALLBACK_REDEMPTION_OPTIONS)
    }
    setStoreLoading(false)
  }

  useEffect(() => {
    reload()
    loadStoreItems()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemo])

  const credits = data?.credits ?? 0
  const currentTier = getTierFromCredits(credits)
  const nextTier = getNextTier(credits)
  const creditsToNext = getCreditsToNextTier(credits)
  const tierNextLabel = nextTier
    ? `${creditsToNext.toLocaleString()} to ${nextTier.name}`
    : 'Top tier reached'

  const referralCode = userId ? userId.slice(0, 8) : 'preview'
  const referralLink = `https://elevateks.com/join?ref=${referralCode}`

  const filteredItems = storeItems.filter(
    (item) => activeCategory === 'all' || item.category === activeCategory,
  )

  // Sort: featured first, then by sort_order (which isn't on the consumer
  // type but we can approximate by original array order)
  const sortedItems = [...filteredItems].sort(
    (a, b) => Number(b.is_featured) - Number(a.is_featured),
  )

  async function confirmRedeem(item: CreditStoreItemPublic) {
    if (gate.intercept()) return
    setRedeemError(null)
    setRedeemSuccess(null)
    if (credits < item.credits_cost) {
      setRedeemError(
        `You need ${(item.credits_cost - credits).toLocaleString()} more credits for this reward.`,
      )
      return
    }
    setConfirmItem(item)
  }

  async function handleRedeem() {
    if (!confirmItem) return
    const item = confirmItem
    setConfirmItem(null)
    setRedeemingId(item.id)
    const isStaticFallback = FALLBACK_REDEMPTION_OPTIONS.some((f) => f.id === item.id)
    const res = isStaticFallback
      ? await spendCredits(item.credits_cost, `Redeem: ${item.title}`)
      : await redeemCreditStoreItem(item.id, item.title, item.credits_cost)
    setRedeemingId(null)
    if (!res.success) {
      setRedeemError(res.error ?? 'Redemption failed. Please try again.')
      return
    }
    setRedeemSuccess(`${item.title} redemption submitted. We will reach out within one business day.`)
    reload()
  }

  function handleCopyReferral() {
    try {
      navigator.clipboard.writeText(referralLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center gap-2 text-muted-foreground">
        <Loader2 size={16} className="animate-spin" />
        <span className="text-sm">Loading...</span>
      </div>
    )
  }

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
          <Star size={18} className="text-primary" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-foreground">Elevate Credits</h2>
          <p className="text-xs text-muted-foreground">Earn credits. Redeem rewards.</p>
        </div>
      </div>

      {/* Balance + Tier row */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5">
          <p className="text-xs text-muted-foreground mb-1">Your Credits</p>
          <p className="text-3xl font-bold text-primary">{credits.toLocaleString()}</p>
          <p className="text-[11px] text-muted-foreground mt-1">Available to redeem</p>
        </div>
        <div className="rounded-2xl border border-border/60 bg-card/60 p-5">
          <p className="text-xs text-muted-foreground mb-1">Loyalty Tier</p>
          <div className="flex items-center gap-2 mb-1">
            <div className={`w-5 h-5 rounded-full ${currentTier.color} shrink-0`} />
            <p className="text-xl font-bold text-foreground">{currentTier.name}</p>
          </div>
          <p className="text-[11px] text-muted-foreground">{tierNextLabel}</p>
        </div>
      </div>

      {/* Refer + copy row */}
      <div className="rounded-xl bg-secondary/40 border border-border/40 px-4 py-3 flex items-center gap-3">
        <Share2 size={14} className="text-muted-foreground shrink-0" />
        <span className="text-[11px] text-muted-foreground shrink-0">Referral link:</span>
        <code className="flex-1 text-[11px] text-foreground truncate">{referralLink}</code>
        <button
          onClick={handleCopyReferral}
          className="shrink-0 flex items-center gap-1.5 text-[11px] font-medium text-primary hover:opacity-70 transition-opacity"
          aria-label="Copy referral link"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      {/* Inline feedback banners */}
      {redeemError && (
        <div className="flex items-start gap-2 p-3 rounded-xl border border-destructive/40 bg-destructive/10 text-xs text-destructive">
          <AlertTriangle size={12} className="mt-0.5 shrink-0" />
          <span>{redeemError}</span>
          <button onClick={() => setRedeemError(null)} className="ml-auto shrink-0" aria-label="Dismiss"><X size={12} /></button>
        </div>
      )}
      {redeemSuccess && (
        <div className="flex items-start gap-2 p-3 rounded-xl border border-elevate-green/40 bg-elevate-green/10 text-xs text-elevate-green">
          <Check size={12} className="mt-0.5 shrink-0" />
          <span>{redeemSuccess}</span>
          <button onClick={() => setRedeemSuccess(null)} className="ml-auto shrink-0" aria-label="Dismiss"><X size={12} /></button>
        </div>
      )}

      {/* ── Credits Store ─────────────────────────────────────────── */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <Gift size={14} className="text-primary" />
          </div>
          <h3 className="text-sm font-semibold text-foreground">Credits Store</h3>
        </div>

        {/* Category filter chips */}
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4">
          {STORE_CATEGORIES.map((cat) => (
            <button
              key={cat.value}
              onClick={() => setActiveCategory(cat.value)}
              className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                activeCategory === cat.value
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border bg-secondary text-muted-foreground hover:text-foreground'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Store grid */}
        {storeLoading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 size={16} className="animate-spin text-muted-foreground" />
          </div>
        ) : sortedItems.length === 0 ? (
          <div className="rounded-2xl border border-border/60 bg-card/50 p-8 text-center">
            <Filter size={18} className="mx-auto text-muted-foreground mb-2" />
            <p className="text-sm text-muted-foreground">No items in this category yet.</p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {sortedItems.map((item) => {
              const canAfford = credits >= item.credits_cost
              const isWorking = redeemingId === item.id
              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border overflow-hidden transition-colors ${
                    canAfford
                      ? 'border-border bg-card hover:border-primary/30'
                      : 'border-border/40 bg-card/50 opacity-70'
                  }`}
                >
                  {/* Image area */}
                  <div className="relative h-36 bg-secondary overflow-hidden">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.title}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Zap size={28} className="text-muted-foreground/30" />
                      </div>
                    )}
                    {item.is_featured && (
                      <span className="absolute top-2 right-2 flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/90 text-primary-foreground uppercase">
                        <Sparkles size={9} />
                        Featured
                      </span>
                    )}
                  </div>

                  {/* Card body */}
                  <div className="p-4">
                    {item.category && (
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-1">
                        {item.category.replace(/_/g, ' ')}
                      </p>
                    )}
                    <h4 className="text-sm font-semibold text-foreground leading-snug">{item.title}</h4>
                    {(item.subtitle || item.description) && (
                      <p className="text-xs text-muted-foreground mt-1 line-clamp-2 leading-relaxed">
                        {item.description ?? item.subtitle}
                      </p>
                    )}
                    <div className="flex items-center justify-between mt-4 gap-2">
                      <div>
                        <p className="text-base font-bold text-primary">
                          {item.credits_cost.toLocaleString()}
                        </p>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider -mt-0.5">credits</p>
                      </div>
                      <button
                        onClick={() => confirmRedeem(item)}
                        disabled={!canAfford || !!redeemingId}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold transition-opacity flex items-center gap-1.5 ${
                          canAfford
                            ? 'bg-primary text-primary-foreground hover:opacity-90'
                            : 'bg-muted text-muted-foreground cursor-not-allowed'
                        }`}
                      >
                        {isWorking ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <ShoppingCart size={12} />
                        )}
                        {canAfford ? 'Redeem' : 'Need more'}
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <p className="text-[11px] text-muted-foreground leading-relaxed">
          Redemptions are reviewed by our team. Credits are deducted immediately and restored if a request is not fulfilled.
        </p>
      </div>

      {/* Recent Activity */}
      <div>
        <h3 className="text-sm font-semibold text-foreground mb-3">Recent Activity</h3>
        <div className="space-y-2">
          {data?.transactions && data.transactions.length > 0 ? (
            data.transactions.slice(0, 5).map((tx) => {
              const isSpend = tx.type === 'spend' || tx.credits < 0
              const magnitude = Math.abs(tx.credits)
              return (
                <div key={tx.id} className="flex items-center justify-between p-3 rounded-xl border border-border/30 bg-card/30">
                  <div className="flex items-center gap-3">
                    {!isSpend ? (
                      <TrendingUp size={14} className="text-elevate-green shrink-0" />
                    ) : (
                      <ShoppingCart size={14} className="text-primary shrink-0" />
                    )}
                    <div>
                      <p className="text-sm font-medium text-foreground">{tx.reason}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(tx.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <span className={`text-sm font-semibold shrink-0 ${!isSpend ? 'text-elevate-green' : 'text-primary'}`}>
                    {!isSpend ? '+' : '−'}{magnitude.toLocaleString()}
                  </span>
                </div>
              )
            })
          ) : (
            <p className="text-sm text-muted-foreground text-center py-6">No transactions yet</p>
          )}
        </div>
      </div>

      <DemoGateDialog
        open={gate.open}
        onOpenChange={gate.setOpen}
        title="Real rewards need a real account"
        description="Redeeming Elevate Credits is reserved for Elevate customers. Sign up free to keep exploring, or preorder VIP now to start earning credits for real."
      />

      {/* Confirm Redemption Modal */}
      {confirmItem && (
        <div
          className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm redemption"
        >
          <button
            aria-label="Cancel"
            onClick={() => setConfirmItem(null)}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-sm bg-card border border-border rounded-2xl shadow-2xl p-6 flex flex-col gap-4 animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-150">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-foreground">Confirm Redemption</h3>
                <p className="text-xs text-muted-foreground mt-1">{confirmItem.title}</p>
              </div>
              <button
                onClick={() => setConfirmItem(null)}
                className="p-1.5 rounded-lg hover:bg-secondary transition-colors"
                aria-label="Close"
              >
                <X size={16} className="text-muted-foreground" />
              </button>
            </div>

            <div className="rounded-xl bg-secondary/50 border border-border/40 p-4 flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Credits deducted</span>
              <span className="text-lg font-bold text-primary">{confirmItem.credits_cost.toLocaleString()}</span>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Our team will reach out within one business day to fulfill your reward. Credits are restored if the request cannot be completed.
            </p>

            <div className="flex gap-3">
              <button
                onClick={() => setConfirmItem(null)}
                className="flex-1 py-2.5 rounded-xl border border-border text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleRedeem}
                className="flex-1 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
