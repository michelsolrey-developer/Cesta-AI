import { useState } from 'react'
import styles from './Checkout.module.css'
import type { Tarjeta } from '../../types'
import { useApiToken } from '../../hooks/useApiToken'
import { confirmarPedido } from '../../lib/api'
import { useCartStore } from '../../store/cartStore'
import { useUiStore } from '../../store/uiStore'

interface CheckoutPagoProps {
  tarjetas: Tarjeta[]
  onBack: () => void
}

export function CheckoutPago({ tarjetas, onBack }: CheckoutPagoProps) {
  const defaultCard = tarjetas.find((t) => t.isDefault)
  const [selectedCardId, setSelectedCardId] = useState<string>(defaultCard?.id ?? tarjetas[0]?.id ?? '')
  const [confirming, setConfirming] = useState(false)
  const getToken = useApiToken()
  const { setCheckoutStep } = useCartStore()
  const { showToast } = useUiStore()

  async function handleConfirm() {
    setConfirming(true)
    try {
      const token = await getToken()
      const data = await confirmarPedido(token, selectedCardId || null)
      if (data.confirmed) {
        const cartItems = useCartStore.getState().cartItems
        const total = cartItems
          .filter((i) => i.seleccionado && i.mercadona?.precio != null)
          .reduce((sum, i) => sum + (i.mercadona!.precio! * (Number(i.cantidad) || 1)), 0)
        useCartStore.getState().patchCheckoutData({
          checkoutId: data.orderId,
          selectedTarjetaId: selectedCardId || undefined,
          totalPagado: total > 0 ? total : undefined,
        })
        setCheckoutStep('confirmado')
      } else if (data.authRequired && data.authParams) {
        const params = data.authParams
        const form = document.createElement('form')
        form.method = 'POST'
        form.action = params.URL_Base
        form.style.display = 'none'
        for (const [key, val] of Object.entries(params)) {
          if (key === 'URL_Base') continue
          const input = document.createElement('input')
          input.type = 'hidden'
          input.name = key
          input.value = String(val)
          form.appendChild(input)
        }
        document.body.appendChild(form)
        form.submit()
      } else {
        showToast('Respuesta inesperada del servidor')
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error desconocido'
      showToast(`Error: ${msg}`)
    }
    setConfirming(false)
  }

  return (
    <div className={styles.stepWrap}>
      <button className={styles.btnBack} onClick={onBack}>← Volver</button>
      <div className={styles.stepTitle}>Método de pago</div>
      {tarjetas.length === 0 ? (
        <p style={{ color: 'var(--ink-muted)', fontSize: 13 }}>No hay tarjetas disponibles.</p>
      ) : (
        tarjetas.map((t) => (
          <label key={t.id} className={styles.radioCard} style={{ alignItems: 'center' }}>
            <input
              type="radio"
              name="ckCard"
              value={t.id}
              checked={selectedCardId === t.id}
              onChange={() => setSelectedCardId(t.id)}
              style={{ accentColor: '#00a650', width: 16, height: 16, flexShrink: 0 }}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
              <div style={{ fontSize: 22 }}>💳</div>
              <div>
                <div style={{ fontWeight: 600, color: 'var(--ink)' }}>{t.brand} **** {t.last4}</div>
                {t.isDefault && (
                  <div style={{ fontSize: 11, color: '#00a650', fontWeight: 600 }}>Predeterminada</div>
                )}
              </div>
            </div>
          </label>
        ))
      )}
      <p style={{ fontSize: 12, color: 'var(--ink-muted)', margin: '12px 0 16px' }}>
        Se realizará una verificación 3D Secure al confirmar. Serás redirigido brevemente.
      </p>
      <button
        className={styles.btnContinue}
        onClick={handleConfirm}
        disabled={confirming}
      >
        {confirming ? 'Confirmando pedido…' : 'Confirmar pedido →'}
      </button>
    </div>
  )
}
