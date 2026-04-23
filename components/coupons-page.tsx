"use client"

import { useEffect, useState } from "react"
import { mockCoupons } from "@/lib/mock-data"
import type { Coupon } from "@/lib/types"
import { createClient } from "@/lib/supabase/client"
import { useUserProfile } from "@/lib/user-profile-context"
import { isPaidTier } from "@/lib/tier-label"
import { cn, parseDate } from "@/lib/utils"
import { Tag, Copy, Lock, CheckCircle2, ArrowRight } from "lucide-react"
import { VipInfoDialog } from "@/components/vip-info-dialog"

type SupabaseCouponRow = {
  id: string
  code: string
  title: string
  description: string | null
  discount_display_text: string | null
  expires_at: string | null
  is_exclusive: boolean
}

/**
 * Map a DB row into the client `Coupon` shape the card UI expects. The
 * existing `parseDate` helper in lib/utils parses `YYYY-MM-DD`, so we
 * strip the time portion off the ISO timestamp before handing it over.
 */
function rowToCoupon(r: SupabaseCouponRow): Coupon {
  const expiryYmd = r.expires_at ? r.expires_at.slice(0, 10) : "2099-12-31"
  return {
    id: r.id,
    title: r.title,
    description: r.description ?? "",
    discount: r.discount_display_text ?? "",
    code: r.code,
    expiresAt: expiryYmd,
    isExclusive: r.is_exclusive,
  }
}

export function CouponsPage() {
  const { tier } = useUserProfile()
  const [copiedId, setCopiedId] = useState<string | null>(null)
  // Drives the VIP info + reservation chain from the Exclusive Member Deals
  // upgrade card at the bottom of the page. Only free-tier users ever see it.
  const [vipOpen, setVipOpen] = useState(false)

  const [coupons, setCoupons] = useState<Coupon[]>(mockCoupons)

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const supabase = createClient()
        const nowIso = new Date().toISOString()
        // RLS restricts SELECTs to is_active AND non-expired; we also
        // mirror that predicate here so a preview DB without RLS still
        // behaves right. Cheap belt-and-suspenders.
        const { data, error } = await supabase
          .from("coupons")
          .select(
            "id, code, title, description, discount_display_text, expires_at, is_exclusive",
          )
          .eq("is_active", true)
          .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
          .order("created_at", { ascending: false })

        if (cancelled) return
        if (error || !data || data.length === 0) return
        setCoupons(data.map((r) => rowToCoupon(r as SupabaseCouponRow)))
      } catch {
        // Stay on mocks if env/network is unavailable.
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [])

  // Tier filter runs client-side over whatever source is loaded. This
  // intentionally shows free users *that* VIP coupons exist (via the
  // separate upsell card below) without exposing the codes. Exclusive
  // coupons that arrive from Supabase for free users are filtered out
  // here before render.
  const availableCoupons = coupons.filter(
    (c) => !c.isExclusive || isPaidTier(tier)
  )

  function handleCopy(code: string, id: string) {
    navigator.clipboard.writeText(code).catch(() => {})
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Coupons & Deals</h2>
        <p className="text-sm text-muted-foreground mt-1">Current promotions for Elevate Heating & Cooling customers.</p>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        {availableCoupons.map((coupon) => (
          <div
            key={coupon.id}
            className={cn(
              "rounded-2xl border p-5 transition-colors",
              coupon.isExclusive
                ? "border-elevate-green/20 bg-elevate-green/5"
                : "border-border bg-card"
            )}
          >
            {coupon.isExclusive && (
              <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-elevate-green/20 text-elevate-green uppercase mb-3">
                Member Exclusive
              </span>
            )}
            <div className="flex items-start gap-3">
              <div className={cn(
                "w-10 h-10 rounded-xl flex items-center justify-center shrink-0",
                coupon.isExclusive ? "bg-elevate-green/20" : "bg-accent/10"
              )}>
                <Tag size={18} className={coupon.isExclusive ? "text-elevate-green" : "text-accent"} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-semibold text-foreground">{coupon.title}</h3>
                <p className="text-xs text-muted-foreground mt-0.5">{coupon.description}</p>
                <p className="text-lg font-bold text-primary mt-2">{coupon.discount}</p>
              </div>
            </div>
            <div className="flex items-center justify-between mt-4 pt-3 border-t border-border">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-secondary font-mono text-xs text-muted-foreground">
                {coupon.code}
              </div>
              <button
                onClick={() => handleCopy(coupon.code, coupon.id)}
                className="flex items-center gap-1.5 text-xs text-primary hover:underline"
              >
                {copiedId === coupon.id ? (
                  <>
                    <CheckCircle2 size={12} />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy size={12} />
                    Copy Code
                  </>
                )}
              </button>
            </div>
            <p className="text-[10px] text-muted-foreground mt-2">
              Expires {parseDate(coupon.expiresAt).monthLong} {parseDate(coupon.expiresAt).day}, {parseDate(coupon.expiresAt).year}
            </p>
          </div>
        ))}
      </div>

      {/* Locked coupons for free users */}
      {tier === "free" && (
        <div className="rounded-2xl border border-border bg-card p-6">
          <div className="flex items-center gap-3 mb-3">
            <Lock size={16} className="text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">Exclusive Member Deals</h3>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed">
            VIP subscribers get access to exclusive local deals, deeper discounts, and priority promotions. Upgrade your account to unlock these perks.
          </p>
          <button
            onClick={() => setVipOpen(true)}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Upgrade to VIP
            <ArrowRight size={14} />
          </button>
        </div>
      )}

      {/* VIP info + reservation flow. Auto-chains into VipReservationDialog
          which prefills the user's email/name and generates a password
          before handing off to the same preorder funnel success state. */}
      <VipInfoDialog open={vipOpen} onOpenChange={setVipOpen} />
    </div>
  )
}
