"use client"

import { useState, type ReactNode } from "react"
import { Lock, ArrowRight, Sparkles } from "lucide-react"
import { cn } from "@/lib/utils"
import { VipInfoDialog } from "@/components/vip-info-dialog"

interface LockedPreviewOverlayProps {
  /**
   * The real (or mock) page content to render behind the blur. The content
   * is rendered live and kept interactive-looking on purpose — the whole
   * point of this overlay is to let free-tier users SEE what VIP unlocks.
   * We blur it but never hide it.
   */
  children: ReactNode
  /**
   * Friendly product/section name shown inside the floating CTA card
   * (e.g. "System Insights", "Indoor Health").
   */
  featureName: string
  /**
   * Short pitch — one sentence describing what the user unlocks when
   * they upgrade. Shown directly under the title in the CTA card.
   */
  pitch: string
  /**
   * Bullet list of sample features the user will unlock. Each is
   * rendered with a check icon inside the CTA.
   */
  highlights: string[]
}

/**
 * LockedPreviewOverlay is the "tease the value" wrapper used by free-tier
 * versions of the System Insights and Indoor Health pages. Instead of a
 * blank "complete setup" wall, we render the full UI with representative
 * sample data and blur it under a sticky unlock CTA. Users instantly see
 * what VIP buys them, which is the entire point.
 *
 * Implementation notes:
 *   - The children tree is wrapped in `pointer-events: none` and a blur
 *     filter so nothing behind the overlay can be interacted with. Keeping
 *     the DOM intact (instead of conditionally rendering a stub) means any
 *     visual polish we add to the real page flows straight into the preview.
 *   - The CTA card is positioned `sticky` near the top viewport so it's
 *     always visible on scroll. A fade-to-background gradient below it
 *     blends the blurred content into a dimmer hero illusion.
 */
export function LockedPreviewOverlay({
  children,
  featureName,
  pitch,
  highlights,
}: LockedPreviewOverlayProps) {
  const [vipOpen, setVipOpen] = useState(false)

  return (
    <div className="relative min-h-full">
      {/* ---- Blurred page content ---- */}
      {/*
       * We keep the real DOM mounted so the preview is honest about what
       * VIP delivers. `pointer-events: none` blocks clicks / focus so keyboard
       * users can't tab into stale buttons. `aria-hidden` mirrors that for
       * screen readers — we'll re-expose the same affordances via the CTA.
       */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none opacity-90 blur-[3px]"
        style={{ filter: "blur(3px) saturate(0.9)" }}
      >
        {children}
      </div>

      {/* ---- Floating CTA card ---- */}
      {/*
       * Positioned absolutely over the blurred content. Uses a vertical
       * layout: lock badge → title → pitch → highlight list → primary CTA.
       * Stays anchored near the top of the scroll area with a tall vertical
       * translate so it's the first thing you see but the blurred content
       * is still peeking underneath to tease.
       */}
      <div
        className={cn(
          "absolute inset-x-0 top-0 z-10 flex justify-center",
          "pointer-events-none", // wrapper is passthrough; the card re-enables pointer events
        )}
      >
        <div className="pointer-events-auto w-full max-w-lg mx-4 mt-12 lg:mt-16">
          <div
            className={cn(
              "rounded-2xl border border-border/80 bg-card/95 backdrop-blur-xl",
              "shadow-2xl shadow-primary/10 p-6",
            )}
          >
            {/* Lock badge */}
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-primary/15 flex items-center justify-center">
                <Lock size={18} className="text-primary" />
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-primary">
                  VIP Feature
                </div>
                <h2 className="text-lg font-bold text-foreground leading-tight">
                  {featureName}
                </h2>
              </div>
            </div>

            <p className="text-sm text-muted-foreground leading-relaxed mb-4">{pitch}</p>

            {/* Highlights — what the user actually gets */}
            {highlights.length > 0 && (
              <ul className="flex flex-col gap-2 mb-5">
                {highlights.map((h, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2 text-xs text-foreground"
                  >
                    <Sparkles size={12} className="text-[var(--elevate-green)] mt-0.5 shrink-0" />
                    <span className="leading-relaxed">{h}</span>
                  </li>
                ))}
              </ul>
            )}

            {/* Primary CTA: opens the existing VIP info dialog */}
            <button
              onClick={() => setVipOpen(true)}
              className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 transition-opacity"
            >
              Unlock with Elevate VIP
              <ArrowRight size={14} />
            </button>
            <p className="text-[10px] text-center text-muted-foreground mt-3">
              Preview data shown below is illustrative. Your real dashboard
              populates from your home&apos;s sensors and service history.
            </p>
          </div>
        </div>
      </div>

      {/* No onReserve prop — VipInfoDialog chains into its built-in
          VipReservationDialog so every preview upgrade path runs through
          the same preorder funnel copy and validation. */}
      <VipInfoDialog open={vipOpen} onOpenChange={setVipOpen} />
    </div>
  )
}
