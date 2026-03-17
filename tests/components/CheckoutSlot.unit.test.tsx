import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { CheckoutSlot } from '../../src/components/checkout/CheckoutSlot'
import type { Slot } from '../../src/types'

const slots: Slot[] = [
  { id: 'slot-1', date: '2025-06-10', timeFrom: '09:00', timeTo: '11:00', price: 0 },
  { id: 'slot-2', date: '2025-06-10', timeFrom: '11:00', timeTo: '13:00', price: 1.99 },
  { id: 'slot-3', date: '2025-06-11', timeFrom: '10:00', timeTo: '12:00', price: 0 },
]

describe('CheckoutSlot', () => {
  it('groups slots by date — 2 dates → 2 date headers', () => {
    render(
      <CheckoutSlot slots={slots} onContinue={vi.fn()} onBack={vi.fn()} />
    )
    // 2025-06-10 and 2025-06-11 should appear as headers
    const dateHeaders = document.querySelectorAll('[class*="dateHeader"]')
    expect(dateHeaders).toHaveLength(2)
  })

  it('each slot renders as a button chip', () => {
    render(
      <CheckoutSlot slots={slots} onContinue={vi.fn()} onBack={vi.fn()} />
    )
    const chips = document.querySelectorAll('[data-slot]')
    expect(chips).toHaveLength(3)
  })

  it('clicking a chip marks it as active', () => {
    render(
      <CheckoutSlot slots={slots} onContinue={vi.fn()} onBack={vi.fn()} />
    )
    const chips = document.querySelectorAll('[data-slot]')
    fireEvent.click(chips[0])
    expect(chips[0].className).toContain('slotActive')
  })

  it('"Continuar" is NOT disabled when slots are present (auto selects first)', () => {
    render(
      <CheckoutSlot slots={slots} onContinue={vi.fn()} onBack={vi.fn()} />
    )
    const continueBtn = screen.getByText(/Continuar/) as HTMLButtonElement
    // Button is not disabled when slots exist (auto selects first if none chosen)
    expect(continueBtn.disabled).toBe(false)
  })

  it('"Continuar" calls onContinue(slotId, date) when clicked', () => {
    const onContinue = vi.fn()
    render(
      <CheckoutSlot slots={slots} onContinue={onContinue} onBack={vi.fn()} />
    )
    // Click first chip to select it
    const chips = document.querySelectorAll('[data-slot]')
    fireEvent.click(chips[0])
    const continueBtn = screen.getByText(/Continuar/)
    fireEvent.click(continueBtn)
    expect(onContinue).toHaveBeenCalledWith('slot-1', '2025-06-10')
  })

  it('"Volver" calls onBack', () => {
    const onBack = vi.fn()
    render(
      <CheckoutSlot slots={slots} onContinue={vi.fn()} onBack={onBack} />
    )
    const backBtn = screen.getByText(/Volver/)
    fireEvent.click(backBtn)
    expect(onBack).toHaveBeenCalled()
  })
})
