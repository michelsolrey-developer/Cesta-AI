import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { CheckoutDireccion } from '../../src/components/checkout/CheckoutDireccion'
import type { Direccion } from '../../src/types'

const direcciones: Direccion[] = [
  { id: 'addr-1', alias: 'Casa', street: 'Calle Mayor 1', city: 'Madrid', postalCode: '28001' },
  { id: 'addr-2', alias: 'Trabajo', street: 'Av. Diagonal 10', city: 'Barcelona', postalCode: '08001' },
]

describe('CheckoutDireccion', () => {
  it('renders N radio inputs for N addresses', () => {
    render(
      <CheckoutDireccion
        direcciones={direcciones}
        onContinue={vi.fn()}
        onBack={vi.fn()}
      />
    )
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(2)
  })

  it('first address is pre-selected by default', () => {
    render(
      <CheckoutDireccion
        direcciones={direcciones}
        onContinue={vi.fn()}
        onBack={vi.fn()}
      />
    )
    const radios = screen.getAllByRole('radio') as HTMLInputElement[]
    expect(radios[0].checked).toBe(true)
    expect(radios[1].checked).toBe(false)
  })

  it('clicking a radio selects it', () => {
    render(
      <CheckoutDireccion
        direcciones={direcciones}
        onContinue={vi.fn()}
        onBack={vi.fn()}
      />
    )
    const radios = screen.getAllByRole('radio') as HTMLInputElement[]
    fireEvent.click(radios[1])
    expect(radios[1].checked).toBe(true)
  })

  it('clicking "Continuar" calls onContinue with selected address id', () => {
    const onContinue = vi.fn()
    render(
      <CheckoutDireccion
        direcciones={direcciones}
        onContinue={onContinue}
        onBack={vi.fn()}
      />
    )
    const continueBtn = screen.getByText(/Continuar/)
    fireEvent.click(continueBtn)
    expect(onContinue).toHaveBeenCalledWith('addr-1')
  })

  it('clicking "Volver" calls onBack', () => {
    const onBack = vi.fn()
    render(
      <CheckoutDireccion
        direcciones={direcciones}
        onContinue={vi.fn()}
        onBack={onBack}
      />
    )
    const backBtn = screen.getByText(/Volver/)
    fireEvent.click(backBtn)
    expect(onBack).toHaveBeenCalled()
  })
})
