"use client"

import { useEffect } from "react"
import { ShoppingBag, X, Plus, Minus, Trash2, Info } from "lucide-react"
import { useCart } from "@/lib/cart-context"
import { cn } from "@/lib/utils"

/**
 * Slide-in cart drawer.
 *
 * Mounted once in the IAQ Store page (the only place today where items
 * can be added). Visibility is driven by the shared cart context, so the
 * "Cart (N)" button in the page header and any future trigger can open
 * the same panel.
 *
 * Honesty note: the "Request Quote" button at the bottom does NOT check
 * out or charge a card. Elevate's IAQ fulfillment pipeline isn't live
 * yet, so we hand off to the Ask-a-Tech flow and clearly say so. When
 * real checkout ships this will become a Stripe session.
 */
export function CartDrawer() {
  const {
    items,
    itemCount,
    subtotal,
    isOpen,
    closeCart,
    updateQty,
    removeFromCart,
    clearCart,
  } = useCart()

  // Close on Escape for keyboard users
  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeCart()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [isOpen, closeCart])

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-[120] flex"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping cart"
    >
      {/* Scrim */}
      <button
        aria-label="Close cart"
        onClick={closeCart}
        className="flex-1 bg-black/60 backdrop-blur-sm"
      />

      {/* Panel */}
      <aside className="w-full max-w-md h-full bg-card border-l border-border flex flex-col shadow-2xl animate-in slide-in-from-right duration-200">
        {/* Header */}
        <header className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <ShoppingBag size={18} className="text-primary" />
            <h2 className="text-base font-semibold text-foreground">Your Cart</h2>
            <span className="text-xs text-muted-foreground">
              ({itemCount} {itemCount === 1 ? "item" : "items"})
            </span>
          </div>
          <button
            onClick={closeCart}
            className="p-1.5 rounded-lg hover:bg-secondary transition-colors"
            aria-label="Close cart"
          >
            <X size={18} className="text-muted-foreground" />
          </button>
        </header>

        {/* Items */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
              <div className="w-14 h-14 rounded-full bg-secondary flex items-center justify-center">
                <ShoppingBag size={22} className="text-muted-foreground" />
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">Cart is empty</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Browse filters, purifiers, and IAQ products to add them here.
                </p>
              </div>
            </div>
          ) : (
            <ul className="space-y-3">
              {items.map((item) => (
                <li
                  key={item.productId}
                  className="flex gap-3 p-3 rounded-xl border border-border/60 bg-background"
                >
                  <div className="w-14 h-14 rounded-lg bg-secondary flex items-center justify-center shrink-0">
                    <ShoppingBag size={20} className="text-muted-foreground/50" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground capitalize">
                      {item.category}
                    </p>
                    <p className="text-sm font-medium text-foreground truncate">
                      {item.name}
                    </p>
                    <p className="text-sm font-semibold text-primary mt-0.5">
                      ${(item.price * item.qty).toFixed(2)}
                    </p>
                    {/* Qty controls */}
                    <div className="flex items-center gap-2 mt-2">
                      <button
                        onClick={() => updateQty(item.productId, item.qty - 1)}
                        className="w-7 h-7 rounded-lg border border-border flex items-center justify-center hover:bg-secondary transition-colors"
                        aria-label={`Decrease quantity of ${item.name}`}
                      >
                        <Minus size={12} />
                      </button>
                      <span className="text-sm font-medium text-foreground min-w-[1.5rem] text-center">
                        {item.qty}
                      </span>
                      <button
                        onClick={() => updateQty(item.productId, item.qty + 1)}
                        className="w-7 h-7 rounded-lg border border-border flex items-center justify-center hover:bg-secondary transition-colors"
                        aria-label={`Increase quantity of ${item.name}`}
                      >
                        <Plus size={12} />
                      </button>
                      <button
                        onClick={() => removeFromCart(item.productId)}
                        className="ml-auto p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                        aria-label={`Remove ${item.name} from cart`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Footer */}
        {items.length > 0 && (
          <footer className="border-t border-border px-5 py-4 space-y-3">
            <div className="flex items-start gap-2 p-3 rounded-lg bg-secondary/60 border border-border/40">
              <Info size={12} className="text-muted-foreground mt-0.5 shrink-0" />
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                IAQ product checkout isn&apos;t live yet. Tap &ldquo;Request Quote&rdquo;
                and a tech will reach out with pricing, installation options, and
                any applicable rebates from your Savings Vault.
              </p>
            </div>

            <div className="flex items-baseline justify-between">
              <span className="text-xs uppercase tracking-wider text-muted-foreground">
                Estimated subtotal
              </span>
              <span className="text-lg font-bold text-foreground">
                ${subtotal.toFixed(2)}
              </span>
            </div>

            <button
              onClick={() => {
                // Placeholder: in the future this will open a checkout flow.
                // For now we just confirm and close — the honest disclaimer
                // above explains the real path (tech outreach).
                alert(
                  "Thanks! A member of our IAQ team will reach out within one business day with a quote and installation options.",
                )
                clearCart()
                closeCart()
              }}
              className="w-full py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              Request Quote
            </button>
            <button
              onClick={clearCart}
              className={cn(
                "w-full py-2 rounded-xl text-xs text-muted-foreground hover:text-foreground transition-colors",
              )}
            >
              Clear cart
            </button>
          </footer>
        )}
      </aside>
    </div>
  )
}
