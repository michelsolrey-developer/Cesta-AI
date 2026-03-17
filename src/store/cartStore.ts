import { create } from 'zustand'
import type { CartItem, CheckoutStep, CheckoutData, ListaItem } from '../types'

interface CartStore {
  cartItems: CartItem[]
  cartOpen: boolean
  checkoutStep: CheckoutStep
  checkoutData: CheckoutData
  addItems(items: ListaItem[]): void
  removeItem(id: string): void
  updateQuantity(id: string, delta: number): void
  setQuantity(id: string, value: number): void
  toggleSelection(id: string, checked: boolean): void
  toggleAll(selected: boolean): void
  clearCart(): void
  openCart(): void
  closeCart(): void
  setCheckoutStep(step: CheckoutStep): void
  patchCheckoutData(data: Partial<CheckoutData>): void
  resetCheckout(): void
}

export const useCartStore = create<CartStore>((set) => ({
  cartItems: [],
  cartOpen: false,
  checkoutStep: null,
  checkoutData: {},

  addItems(items) {
    const base = Date.now().toString()
    const newItems: CartItem[] = items.map((item, idx) => ({
      ...item,
      id: `item-${base}-${idx}`,
      seleccionado: true,
    }))
    set((state) => ({ cartItems: [...state.cartItems, ...newItems] }))
  },

  removeItem(id) {
    set((state) => ({ cartItems: state.cartItems.filter((i) => i.id !== id) }))
  },

  updateQuantity(id, delta) {
    set((state) => ({
      cartItems: state.cartItems.map((i) =>
        i.id === id ? { ...i, cantidad: Math.max(1, (Number(i.cantidad) || 1) + delta) } : i
      ),
    }))
  },

  setQuantity(id, value) {
    set((state) => ({
      cartItems: state.cartItems.map((i) =>
        i.id === id ? { ...i, cantidad: Math.max(1, value) } : i
      ),
    }))
  },

  toggleSelection(id, checked) {
    set((state) => ({
      cartItems: state.cartItems.map((i) =>
        i.id === id ? { ...i, seleccionado: checked } : i
      ),
    }))
  },

  toggleAll(selected) {
    set((state) => ({
      cartItems: state.cartItems.map((i) => ({ ...i, seleccionado: selected })),
    }))
  },

  clearCart() {
    set({ cartItems: [], checkoutStep: null, checkoutData: {} })
  },

  openCart() {
    set({ cartOpen: true })
  },

  closeCart() {
    set({ cartOpen: false })
  },

  setCheckoutStep(step) {
    set({ checkoutStep: step })
  },

  patchCheckoutData(data) {
    set((state) => ({ checkoutData: { ...state.checkoutData, ...data } }))
  },

  resetCheckout() {
    set({ checkoutStep: null, checkoutData: {} })
  },
}))
