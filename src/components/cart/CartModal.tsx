/**
 * CartModal
 *
 * Composition patterns applied:
 *  - rule 3.1 (explicit variants): CheckoutStepView is a dedicated component
 *    for each step — no switch/renderFn buried inside the modal
 *  - rule 3.2 (children over render props): children compose the layout;
 *    no renderCheckoutStep() internal function
 *  - rule 2.1 (decouple state): CartModal owns all step-transition logic;
 *    individual step components receive only what they need via props
 */

import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import styles from './CartModal.module.css'
import { CartBody } from './CartBody'
import { CartFooter } from './CartFooter'
import { CheckoutDireccion } from '../checkout/CheckoutDireccion'
import { CheckoutSlot } from '../checkout/CheckoutSlot'
import { CheckoutTelefono } from '../checkout/CheckoutTelefono'
import { CheckoutPago } from '../checkout/CheckoutPago'
import { CheckoutConfirmado } from '../checkout/CheckoutConfirmado'
import { Spinner } from '../ui/Spinner'
import { useCartStore } from '../../store/cartStore'
import { useUiStore } from '../../store/uiStore'
import { useApiToken } from '../../hooks/useApiToken'
import { elegirDireccion, elegirSlot } from '../../lib/api'
import type { CheckoutStep, Direccion, Slot } from '../../types'

// ── Explicit step variants (rule 3.1) ─────────────────────────────────────────

interface StepViewProps {
  step: CheckoutStep
  stepLoading: boolean
  checkoutData: ReturnType<typeof useCartStore.getState>['checkoutData']
  onDireccionContinue: (address: Direccion) => void
  onSlotContinue: (slot: Slot) => void
  onTelefonoContinue: () => void
  setCheckoutStep: (step: CheckoutStep) => void
  resetCheckout: () => void
}

function CheckoutStepView({
  step,
  stepLoading,
  checkoutData,
  onDireccionContinue,
  onSlotContinue,
  onTelefonoContinue,
  setCheckoutStep,
  resetCheckout,
}: StepViewProps) {
  if (step === 'polling') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, padding: '48px 24px', color: 'var(--ink-muted)', fontSize: 14 }}>
        <Spinner dark />
        <span>Verificando confirmación del pedido…</span>
      </div>
    )
  }
  if (step === 'direccion') {
    return (
      <CheckoutDireccion
        direcciones={checkoutData.direcciones ?? []}
        onContinue={onDireccionContinue}
        onBack={resetCheckout}
        loading={stepLoading}
      />
    )
  }
  if (step === 'slot') {
    return (
      <CheckoutSlot
        slots={checkoutData.slots ?? []}
        onContinue={onSlotContinue}
        onBack={() => setCheckoutStep('direccion')}
        loading={stepLoading}
      />
    )
  }
  if (step === 'telefono') {
    return (
      <CheckoutTelefono
        onContinue={onTelefonoContinue}
        onBack={() => setCheckoutStep('slot')}
      />
    )
  }
  if (step === 'pago') {
    return (
      <CheckoutPago
        tarjetas={checkoutData.tarjetas ?? []}
        onBack={() => setCheckoutStep('slot')}
      />
    )
  }
  if (step === 'confirmado') {
    const addr = checkoutData.direcciones?.find((d) => d.id === checkoutData.selectedAddressId)
    const addressStr = addr ? `${addr.street}, ${addr.city}` : undefined

    const slotObj = checkoutData.slots?.find((s) => s.id === checkoutData.selectedSlotId)
    const slotStr = slotObj
      ? `${slotObj.date} · ${slotObj.timeFrom}–${slotObj.timeTo}`
      : checkoutData.selectedSlotDate ?? undefined

    const card = checkoutData.tarjetas?.find((t) => t.id === checkoutData.selectedTarjetaId)
    const paymentStr = card ? `${card.brand} **** ${card.last4}` : undefined

    return (
      <CheckoutConfirmado
        orderId={checkoutData.checkoutId}
        address={addressStr}
        slot={slotStr}
        total={checkoutData.totalPagado}
        paymentMethod={paymentStr}
      />
    )
  }
  return null
}

// ── Layout primitives (rule 3.2: children over render props) ─────────────────

function ModalOverlay({ open, onClickOutside, children }: { open: boolean; onClickOutside: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div
      ref={ref}
      className={`${styles.overlay}${open ? ' ' + styles.show : ''}`}
      id="cartOverlay"
      onClick={(e) => { if (e.target === ref.current) onClickOutside() }}
      role="dialog"
      aria-modal="true"
      aria-label="Mi carrito"
    >
      {children}
    </div>
  )
}

// ── CartModal ─────────────────────────────────────────────────────────────────

export function CartModal() {
  const {
    cartOpen,
    closeCart,
    checkoutStep,
    checkoutData,
    setCheckoutStep,
    patchCheckoutData,
    resetCheckout,
  } = useCartStore()
  const { showToast } = useUiStore()
  const getToken = useApiToken()
  const [stepLoading, setStepLoading] = useState(false)

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && cartOpen) closeCart()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [cartOpen, closeCart])

  async function handleDireccionContinue(address: Direccion) {
    setStepLoading(true)
    patchCheckoutData({ selectedAddressId: address.id })
    try {
      const token = await getToken()
      const data = await elegirDireccion(token, address)
      patchCheckoutData({ slots: data.slots })
      setCheckoutStep('slot')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al elegir dirección', 'error')
    }
    setStepLoading(false)
  }

  async function handleSlotContinue(slot: Slot) {
    setStepLoading(true)
    patchCheckoutData({ selectedSlotId: slot.id, selectedSlotDate: slot.date })
    try {
      const token = await getToken()
      const data = await elegirSlot(token, slot)
      patchCheckoutData({ tarjetas: data.tarjetas })
      // If phone wasn't set (new account), collect it before payment
      const phoneSet = useCartStore.getState().checkoutData.phoneSet
      setCheckoutStep(phoneSet === false ? 'telefono' : 'pago')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al elegir horario', 'error')
    }
    setStepLoading(false)
  }

  function handleTelefonoContinue() {
    setCheckoutStep('pago')
  }

  return (
    <ModalOverlay open={cartOpen} onClickOutside={closeCart}>
      <div className={styles.modal}>
        <div className={styles.header}>
          <div className={styles.title}><span aria-hidden="true">🧺</span> Mi carrito</div>
          <button className={styles.closeBtn} aria-label="Cerrar carrito" onClick={closeCart}>✕</button>
        </div>

        {checkoutStep ? (
          <div className={styles.checkoutBody}>
            <CheckoutStepView
              step={checkoutStep}
              stepLoading={stepLoading}
              checkoutData={checkoutData}
              onDireccionContinue={handleDireccionContinue}
              onSlotContinue={handleSlotContinue}
              onTelefonoContinue={handleTelefonoContinue}
              setCheckoutStep={setCheckoutStep}
              resetCheckout={resetCheckout}
            />
          </div>
        ) : (
          <>
            <div className={styles.body}><CartBody /></div>
            <CartFooter />
          </>
        )}
      </div>
    </ModalOverlay>
  )
}
