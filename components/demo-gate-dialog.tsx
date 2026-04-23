"use client"

import { useCallback, useState } from "react"
import { Sparkles, X, ArrowRight } from "lucide-react"
import { useUserProfile } from "@/lib/user-profile-context"

/**
 * Demo Gate
 * --------------------------------------
 * Consumer-facing conversion funnel used when a demo-mode visitor tries
 * to take an action with real-world consequences (booking a service
 * call, redeeming a coupon, paying money). Client-only interactions
 * (cart add/remove, filters, tier toggle, Ask-a-Tech chat) are left
 * alone and produce their normal UI response ("illusion mode"), so the
 * demo still feels alive.
 *
 * Usage:
 *   const gate = useDemoGate()
 *   function handleBookService() {
 *     if (gate.intercept()) return   // demo visitor -> open dialog
 *     ...actually book the service...
 *   }
 *   return (
 *     <>
 *       ...page body...
 *       <DemoGateDialog
 *         open={gate.open}
 *         onOpenChange={gate.setOpen}
 *         title="Ready for the real thing?"
 *         description="Booking a service visit is a VIP-tier action. Sign up free to preview the app or preorder VIP for full access."
 *       />
 *     </>
 *   )
 */
export function useDemoGate() {
  const { isDemo, exitDemoOrTestMode } = useUserProfile()
  const [open, setOpen] = useState(false)

  const intercept = useCallback(() => {
    if (isDemo) {
      setOpen(true)
      return true
    }
    return false
  }, [isDemo])

  return { open, setOpen, intercept, isDemo, exitDemoOrTestMode }
}

interface DemoGateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  description?: string
}

export function DemoGateDialog({
  open,
  onOpenChange,
  title = "Unlock the full Elevate experience",
  description = "This action is reserved for real Elevate customers. Sign up free to preview the app, or preorder VIP now for full access to live system insights, priority service, and Elevate Credits.",
}: DemoGateDialogProps) {
  const { exitDemoOrTestMode } = useUserProfile()

  if (!open) return null

  const handleGoSignup = () => {
    // Drop out of demo mode; the AppRouter will swap in AuthLanding which
    // is where the Sign Up / Preorder CTAs live.
    onOpenChange(false)
    exitDemoOrTestMode()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-gate-title"
      className="fixed inset-0 z-[200] flex items-center justify-center p-4"
    >
      {/* Scrim */}
      <button
        type="button"
        aria-label="Close"
        onClick={() => onOpenChange(false)}
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
      />

      {/* Card */}
      <div className="relative w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl">
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          aria-label="Close"
        >
          <X size={16} />
        </button>

        <div className="flex items-center gap-2 mb-4">
          <div className="w-9 h-9 rounded-xl bg-primary/15 flex items-center justify-center">
            <Sparkles size={18} className="text-primary" />
          </div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
            Demo Mode
          </span>
        </div>

        <h2 id="demo-gate-title" className="text-lg font-semibold text-foreground mb-2 text-balance">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground leading-relaxed mb-6 text-pretty">{description}</p>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={handleGoSignup}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Sign up free or preorder VIP
            <ArrowRight size={14} />
          </button>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="w-full py-2.5 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            Keep exploring the demo
          </button>
        </div>
      </div>
    </div>
  )
}
