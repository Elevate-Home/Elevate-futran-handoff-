"use client"

/**
 * Lightweight client-side shopping cart for the IAQ Store.
 *
 * This is intentionally NOT a DB-backed cart. The IAQ Store today is a
 * browsing + interest-capture surface — there's no fulfillment pipeline
 * behind it yet. Once Elevate actually processes IAQ product orders the
 * cart will graduate to a Supabase `carts` / `cart_items` schema + real
 * checkout. Until then, localStorage keeps the Add-to-Cart UX honest
 * (items really do persist across refresh) without pretending the
 * checkout itself is live.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"

export interface CartItem {
  productId: string
  name: string
  category: string
  price: number
  qty: number
}

interface CartContextValue {
  items: CartItem[]
  itemCount: number
  subtotal: number
  isOpen: boolean
  addToCart: (p: Omit<CartItem, "qty">, qty?: number) => void
  removeFromCart: (productId: string) => void
  updateQty: (productId: string, qty: number) => void
  clearCart: () => void
  openCart: () => void
  closeCart: () => void
}

const CartContext = createContext<CartContextValue | null>(null)
const STORAGE_KEY = "elevate-cart-v1"

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [hydrated, setHydrated] = useState(false)

  // Hydrate from localStorage on mount. We defer this to an effect so we
  // don't cause SSR hydration mismatches.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as CartItem[]
        if (Array.isArray(parsed)) setItems(parsed)
      }
    } catch {
      // corrupt or unavailable — start empty
    }
    setHydrated(true)
  }, [])

  // Persist any changes after hydration.
  useEffect(() => {
    if (!hydrated) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
    } catch {
      // quota or privacy mode — the cart simply won't survive reload
    }
  }, [items, hydrated])

  const addToCart = useCallback(
    (p: Omit<CartItem, "qty">, qty: number = 1) => {
      setItems((prev) => {
        const existing = prev.find((i) => i.productId === p.productId)
        if (existing) {
          return prev.map((i) =>
            i.productId === p.productId ? { ...i, qty: i.qty + qty } : i,
          )
        }
        return [...prev, { ...p, qty }]
      })
    },
    [],
  )

  const removeFromCart = useCallback((productId: string) => {
    setItems((prev) => prev.filter((i) => i.productId !== productId))
  }, [])

  const updateQty = useCallback((productId: string, qty: number) => {
    setItems((prev) => {
      if (qty <= 0) return prev.filter((i) => i.productId !== productId)
      return prev.map((i) => (i.productId === productId ? { ...i, qty } : i))
    })
  }, [])

  const clearCart = useCallback(() => setItems([]), [])
  const openCart = useCallback(() => setIsOpen(true), [])
  const closeCart = useCallback(() => setIsOpen(false), [])

  const itemCount = useMemo(
    () => items.reduce((sum, i) => sum + i.qty, 0),
    [items],
  )
  const subtotal = useMemo(
    () => items.reduce((sum, i) => sum + i.qty * i.price, 0),
    [items],
  )

  const value: CartContextValue = {
    items,
    itemCount,
    subtotal,
    isOpen,
    addToCart,
    removeFromCart,
    updateQty,
    clearCart,
    openCart,
    closeCart,
  }

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext)
  if (!ctx) {
    throw new Error("useCart must be used inside <CartProvider>")
  }
  return ctx
}
