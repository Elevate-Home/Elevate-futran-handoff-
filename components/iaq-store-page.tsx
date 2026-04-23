"use client"

import { useEffect, useState } from "react"
import { mockProducts } from "@/lib/mock-data"
import type { IAQProduct } from "@/lib/types"
import { createClient } from "@/lib/supabase/client"
import { useUserProfile } from "@/lib/user-profile-context"
import { isPaidTier } from "@/lib/tier-label"
import { useCart } from "@/lib/cart-context"
import { cn } from "@/lib/utils"
import { ShoppingBag, Lock, Filter, ShoppingCart, Check, Plus, Minus } from "lucide-react"

const categories = [
  { value: "all", label: "All Products" },
  { value: "filter", label: "Filters" },
  { value: "purifier", label: "Purifiers" },
  { value: "humidifier", label: "Humidifiers" },
  { value: "monitor", label: "Monitors" },
  { value: "uv-light", label: "UV Systems" },
]

/** sessionStorage key used by cross-links (e.g. "Order New Filter" button on
 *  My System) to preselect a category. Read + cleared on mount. */
const PREFILL_CATEGORY_KEY = "elevate-prefill-iaq-category"

/**
 * Shape of a `products` row as it comes back from Supabase. Deliberately
 * kept loose here (instead of importing the admin `ProductRow` type) so
 * the customer page doesn't take a direct dependency on admin-layer
 * types — if admins rename an internal-only column, the customer read
 * path shouldn't suddenly need a type update.
 */
type SupabaseProductRow = {
  id: string
  name: string
  short_description: string | null
  price_cents: number
  category: string
  image_url: string | null
  is_premium: boolean
  display_order: number
}

function rowToProduct(r: SupabaseProductRow): IAQProduct {
  return {
    id: r.id,
    name: r.name,
    description: r.short_description ?? "",
    price: r.price_cents / 100,
    // Cast to the client-side enum. If the DB ever adds a value that
    // isn't in our enum ("other"), it passes through as a string and
    // the category filter simply won't match — preferable to a hard
    // crash in the customer UI.
    category: r.category as IAQProduct["category"],
    image: r.image_url ?? "",
    isPremium: r.is_premium,
  }
}

export function IAQStorePage() {
  const { tier } = useUserProfile()
  const { items, itemCount, addToCart, updateQty, openCart } = useCart()
  const [activeCategory, setActiveCategory] = useState("all")

  // Products source: mockProducts until the Supabase fetch below either
  // resolves with real rows or errors out (in which case we stay on
  // mocks so the preview branch without migrations still renders).
  const [products, setProducts] = useState<IAQProduct[]>(mockProducts)

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const supabase = createClient()
        const { data, error } = await supabase
          .from("products")
          .select(
            "id, name, short_description, price_cents, category, image_url, is_premium, display_order",
          )
          .eq("is_active", true)
          .order("display_order", { ascending: true })

        if (cancelled) return
        if (error || !data || data.length === 0) {
          // Either the table doesn't exist yet (preview without
          // migrations) or it's empty. Leave mockProducts in place.
          return
        }
        setProducts(data.map((r) => rowToProduct(r as SupabaseProductRow)))
      } catch {
        // Env var missing or network error — silently stay on mocks.
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [])

  // Read one-shot prefill hint from session storage (set by the
  // "Order New Filter" cross-link on My System). Clear it immediately so
  // subsequent visits don't keep forcing the filter view.
  useEffect(() => {
    try {
      const prefill = sessionStorage.getItem(PREFILL_CATEGORY_KEY)
      if (prefill && categories.some((c) => c.value === prefill)) {
        setActiveCategory(prefill)
        sessionStorage.removeItem(PREFILL_CATEGORY_KEY)
      }
    } catch {
      // sessionStorage unavailable — no-op
    }
  }, [])

  const filtered = products.filter((p) => {
    if (activeCategory !== "all" && p.category !== activeCategory) return false
    return true
  })

  /** Look up whether a product is already in the cart so we can swap the
   *  "Add to Cart" button for a quantity stepper. */
  function cartLineFor(productId: string) {
    return items.find((i) => i.productId === productId)
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">IAQ Store</h2>
          <p className="text-sm text-muted-foreground mt-1">
            {isPaidTier(tier)
              ? "Premium IAQ products tailored to your system."
              : "Wholesale air filters and indoor air quality products."}
          </p>
        </div>
        <button
          onClick={openCart}
          className={cn(
            "flex items-center gap-2 px-4 py-2 rounded-xl border text-sm transition-colors shrink-0",
            itemCount > 0
              ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15"
              : "border-border bg-secondary text-muted-foreground hover:text-foreground",
          )}
          aria-label={`Open cart with ${itemCount} items`}
        >
          <ShoppingCart size={16} />
          <span className="font-medium">Cart ({itemCount})</span>
        </button>
      </div>

      {/* Category Filter */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {categories.map((cat) => (
          <button
            key={cat.value}
            onClick={() => setActiveCategory(cat.value)}
            className={cn(
              "shrink-0 px-4 py-2 rounded-xl text-xs font-medium border transition-colors",
              activeCategory === cat.value
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-secondary text-muted-foreground hover:text-foreground"
            )}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Products Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((product) => {
          const isLocked = product.isPremium && tier === "free"
          const line = cartLineFor(product.id)

          return (
            <div
              key={product.id}
              className={cn(
                "rounded-2xl border overflow-hidden transition-colors",
                isLocked ? "border-border bg-card opacity-75" : "border-border bg-card hover:border-primary/30"
              )}
            >
              {/* Real product imagery — file path ships from mock-data.ts
                  under /public/products. When a product is locked behind
                  VIP we keep the image visible but drape a lock affordance
                  over it so the user sees what they'd be unlocking. */}
              <div className="relative h-40 bg-secondary overflow-hidden">
                {product.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={product.image}
                    alt={product.name}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <ShoppingBag size={32} className="text-muted-foreground/30" />
                  </div>
                )}
                {product.isPremium && (
                  <span className="absolute top-3 right-3 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--elevate-green)]/90 text-background uppercase backdrop-blur-sm">
                    Premium
                  </span>
                )}
                {isLocked && (
                  <div className="absolute inset-0 bg-background/70 backdrop-blur-[2px] flex items-center justify-center">
                    <div className="flex flex-col items-center gap-1.5">
                      <Lock size={20} className="text-foreground" />
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        VIP only
                      </span>
                    </div>
                  </div>
                )}
              </div>
              <div className="p-4">
                <p className="text-xs text-muted-foreground capitalize">{product.category}</p>
                <h3 className="text-sm font-semibold text-foreground mt-1 line-clamp-2">{product.name}</h3>
                <p className="text-xs text-muted-foreground mt-1 line-clamp-2 leading-relaxed">{product.description}</p>
                <div className="flex items-center justify-between mt-4 gap-2">
                  <span className="text-lg font-bold text-primary">${product.price.toFixed(2)}</span>
                  {isLocked ? (
                    <span className="text-[10px] text-muted-foreground">Subscribers Only</span>
                  ) : line ? (
                    // Already in cart — show qty stepper so the user can
                    // adjust without reopening the drawer.
                    <div className="flex items-center gap-1 rounded-xl border border-primary/40 bg-primary/10 p-1">
                      <button
                        onClick={() => updateQty(product.id, line.qty - 1)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-primary/10 text-primary"
                        aria-label={`Decrease quantity of ${product.name}`}
                      >
                        <Minus size={12} />
                      </button>
                      <span className="text-xs font-semibold text-primary min-w-[1.25rem] text-center">
                        {line.qty}
                      </span>
                      <button
                        onClick={() => updateQty(product.id, line.qty + 1)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-primary/10 text-primary"
                        aria-label={`Increase quantity of ${product.name}`}
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() =>
                        addToCart({
                          productId: product.id,
                          name: product.name,
                          category: product.category,
                          price: product.price,
                        })
                      }
                      className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity flex items-center gap-1.5"
                    >
                      <Check size={12} className="-ml-0.5 opacity-0" aria-hidden />
                      Add to Cart
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Empty-category message */}
      {filtered.length === 0 && (
        <div className="rounded-2xl border border-border/60 bg-card/50 p-8 text-center">
          <Filter size={20} className="mx-auto text-muted-foreground mb-2" />
          <p className="text-sm text-muted-foreground">No products in this category yet.</p>
        </div>
      )}

    </div>
  )
}
