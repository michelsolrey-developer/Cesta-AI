import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { CartItemRow } from '../../src/components/cart/CartItemRow'
import { useCartStore } from '../../src/store/cartStore'
import type { CartItem } from '../../src/types'

const sampleItem: CartItem = {
  id: 'item-test-1',
  nombre: 'Leche',
  cantidad: 2,
  unidad: 'L',
  seleccionado: true,
  mercadona: { id: '123', nombre: 'Leche Entera Pascual', precioStr: '1.20€' },
}

beforeEach(() => {
  useCartStore.setState({
    cartItems: [sampleItem],
    cartOpen: false,
    checkoutStep: null,
    checkoutData: {},
  })
})

describe('CartItemRow', () => {
  it('renders product name', () => {
    render(<CartItemRow item={sampleItem} />)
    expect(screen.getByText('Leche Entera Pascual')).toBeTruthy()
  })

  it('checkbox is checked when seleccionado: true', () => {
    render(<CartItemRow item={sampleItem} />)
    const checkbox = screen.getByRole('checkbox')
    expect((checkbox as HTMLInputElement).checked).toBe(true)
  })

  it('clicking − button calls updateQuantity(id, -1)', () => {
    const updateSpy = vi.spyOn(useCartStore.getState(), 'updateQuantity')
    render(<CartItemRow item={sampleItem} />)
    const minusBtn = screen.getByLabelText(/Reducir cantidad/)
    fireEvent.click(minusBtn)
    expect(updateSpy).toHaveBeenCalledWith('item-test-1', -1)
  })

  it('clicking + button calls updateQuantity(id, +1)', () => {
    const updateSpy = vi.spyOn(useCartStore.getState(), 'updateQuantity')
    render(<CartItemRow item={sampleItem} />)
    const plusBtn = screen.getByLabelText(/Aumentar cantidad/)
    fireEvent.click(plusBtn)
    expect(updateSpy).toHaveBeenCalledWith('item-test-1', 1)
  })

  it('clicking delete icon calls removeItem(id)', () => {
    const removeSpy = vi.spyOn(useCartStore.getState(), 'removeItem')
    render(<CartItemRow item={sampleItem} />)
    const delBtn = screen.getByLabelText(/Eliminar Leche/)
    fireEvent.click(delBtn)
    expect(removeSpy).toHaveBeenCalledWith('item-test-1')
  })
})
