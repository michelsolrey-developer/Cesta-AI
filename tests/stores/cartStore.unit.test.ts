import { describe, it, expect, beforeEach } from 'vitest'
import { useCartStore } from '../../src/store/cartStore'
import type { ListaItem } from '../../src/types'

const sampleItem: ListaItem = {
  nombre: 'Leche',
  cantidad: 2,
  unidad: 'L',
  mercadona: { id: '1', nombre: 'Leche entera', precioStr: '1.20€' },
}

const sampleItem2: ListaItem = {
  nombre: 'Pan',
  cantidad: 1,
  unidad: 'ud.',
  mercadona: { id: '2', nombre: 'Pan de molde' },
}

beforeEach(() => {
  useCartStore.setState({
    cartItems: [],
    cartOpen: false,
    checkoutStep: null,
    checkoutData: {},
  })
})

describe('cartStore', () => {
  it('addItems([item]) → cartItems has 1 item with seleccionado: true and a generated id', () => {
    useCartStore.getState().addItems([sampleItem])
    const { cartItems } = useCartStore.getState()
    expect(cartItems).toHaveLength(1)
    expect(cartItems[0].seleccionado).toBe(true)
    expect(cartItems[0].id).toBeTruthy()
    expect(cartItems[0].nombre).toBe('Leche')
  })

  it('addItems([a, b]) → 2 items with unique ids', () => {
    useCartStore.getState().addItems([sampleItem, sampleItem2])
    const { cartItems } = useCartStore.getState()
    expect(cartItems).toHaveLength(2)
    expect(cartItems[0].id).not.toBe(cartItems[1].id)
  })

  it('removeItem(id) → item removed from array', () => {
    useCartStore.getState().addItems([sampleItem, sampleItem2])
    const id = useCartStore.getState().cartItems[0].id
    useCartStore.getState().removeItem(id)
    const { cartItems } = useCartStore.getState()
    expect(cartItems).toHaveLength(1)
    expect(cartItems.find((i) => i.id === id)).toBeUndefined()
  })

  it('updateQuantity(id, 1) → quantity increases', () => {
    useCartStore.getState().addItems([sampleItem])
    const id = useCartStore.getState().cartItems[0].id
    useCartStore.getState().updateQuantity(id, 1)
    expect(useCartStore.getState().cartItems[0].cantidad).toBe(3)
  })

  it('updateQuantity(id, -1) with quantity=1 → stays at 1 (min clamp)', () => {
    const item: ListaItem = { ...sampleItem, cantidad: 1 }
    useCartStore.getState().addItems([item])
    const id = useCartStore.getState().cartItems[0].id
    useCartStore.getState().updateQuantity(id, -1)
    expect(useCartStore.getState().cartItems[0].cantidad).toBe(1)
  })

  it('toggleSelection(id, false) → item.seleccionado is false', () => {
    useCartStore.getState().addItems([sampleItem])
    const id = useCartStore.getState().cartItems[0].id
    useCartStore.getState().toggleSelection(id, false)
    expect(useCartStore.getState().cartItems[0].seleccionado).toBe(false)
  })

  it('toggleAll(false) → all items have seleccionado: false', () => {
    useCartStore.getState().addItems([sampleItem, sampleItem2])
    useCartStore.getState().toggleAll(false)
    const { cartItems } = useCartStore.getState()
    expect(cartItems.every((i) => i.seleccionado === false)).toBe(true)
  })

  it('toggleAll(true) → all items have seleccionado: true', () => {
    useCartStore.getState().addItems([sampleItem, sampleItem2])
    useCartStore.getState().toggleAll(false)
    useCartStore.getState().toggleAll(true)
    const { cartItems } = useCartStore.getState()
    expect(cartItems.every((i) => i.seleccionado === true)).toBe(true)
  })

  it('clearCart() → empty array, step null', () => {
    useCartStore.getState().addItems([sampleItem])
    useCartStore.getState().setCheckoutStep('direccion')
    useCartStore.getState().clearCart()
    const { cartItems, checkoutStep } = useCartStore.getState()
    expect(cartItems).toHaveLength(0)
    expect(checkoutStep).toBeNull()
  })

  it('openCart() → cartOpen: true', () => {
    useCartStore.getState().openCart()
    expect(useCartStore.getState().cartOpen).toBe(true)
  })

  it('closeCart() → cartOpen: false', () => {
    useCartStore.getState().openCart()
    useCartStore.getState().closeCart()
    expect(useCartStore.getState().cartOpen).toBe(false)
  })

  it('setCheckoutStep("direccion") → checkoutStep === "direccion"', () => {
    useCartStore.getState().setCheckoutStep('direccion')
    expect(useCartStore.getState().checkoutStep).toBe('direccion')
  })

  it('resetCheckout() → checkoutStep === null, checkoutData === {}', () => {
    useCartStore.getState().setCheckoutStep('pago')
    useCartStore.getState().patchCheckoutData({ checkoutId: 'abc' })
    useCartStore.getState().resetCheckout()
    const { checkoutStep, checkoutData } = useCartStore.getState()
    expect(checkoutStep).toBeNull()
    expect(checkoutData).toEqual({})
  })

  it('patchCheckoutData({ checkoutId: "x" }) → merges without clearing other keys', () => {
    useCartStore.getState().patchCheckoutData({ checkoutId: 'x' })
    useCartStore.getState().patchCheckoutData({ selectedAddressId: 'addr-1' })
    const { checkoutData } = useCartStore.getState()
    expect(checkoutData.checkoutId).toBe('x')
    expect(checkoutData.selectedAddressId).toBe('addr-1')
  })
})
