import { useState } from 'react'
import styles from './CartFooter.module.css'
import { CredsForm } from './CredsForm'
import { useCartStore } from '../../store/cartStore'
import { useUiStore } from '../../store/uiStore'
import { useApiToken } from '../../hooks/useApiToken'
import { iniciarCheckout, crearSesionMercadona, getCredenciales } from '../../lib/api'

export function CartFooter() {
  const { cartItems, setCheckoutStep, patchCheckoutData } = useCartStore()
  const { showToast } = useUiStore()
  const getToken = useApiToken()
  const [showCreds, setShowCreds] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadingText, setLoadingText] = useState('')

  const conMercadona = cartItems.filter((i) => i.seleccionado && i.mercadona?.id)
  const selCount = conMercadona.length

  async function handleCheckout() {
    if (conMercadona.length === 0) {
      showToast('No hay productos seleccionados con stock en Mercadona')
      return
    }

    setLoading(true)
    setLoadingText('Iniciando checkout…')

    try {
      const token = await getToken()
      const productos = conMercadona.map((i) => ({
        product_id: String(i.mercadona!.id),
        quantity: i.cantidad,
      }))

      try {
        const iniData = await iniciarCheckout(token, productos)
        patchCheckoutData({
          checkoutId: iniData.checkoutId,
          direcciones: iniData.direcciones,
          slots: iniData.slots,
        })
        setCheckoutStep('direccion')
      } catch (err) {
        const msg = err instanceof Error ? err.message : ''
        if (msg === 'sin_sesion') {
          setLoadingText('Iniciando sesión… (15-20s)')
          showToast('Autenticando con Mercadona, por favor espera…', 'info')
          const creds = await getCredenciales(token)
          await crearSesionMercadona(token, creds.email, creds.password)
          const iniData = await iniciarCheckout(token, productos)
          patchCheckoutData({
            checkoutId: iniData.checkoutId,
            direcciones: iniData.direcciones,
            slots: iniData.slots,
          })
          setCheckoutStep('direccion')
        } else if (msg === 'sin_credenciales') {
          setShowCreds(true)
        } else {
          showToast(msg || 'Error al iniciar el pedido', 'error')
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error desconocido'
      showToast(msg, 'error')
    }

    setLoading(false)
    setLoadingText('')
  }

  return (
    <div className={styles.footer}>
      {showCreds && (
        <CredsForm
          onSaved={() => {
            setShowCreds(false)
            handleCheckout()
          }}
        />
      )}
      <button
        className={`${styles.btnCheckout}${loading ? ' ' + styles.loading : ''}`}
        id="btnCheckout"
        onClick={handleCheckout}
        disabled={loading || selCount === 0}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="white" strokeWidth="2" aria-hidden="true">
          <path d="M5 12h14M12 5l7 7-7 7" />
        </svg>
        {loading ? loadingText : `Ir al checkout${selCount > 0 ? ` (${selCount} productos)` : ''}`}
      </button>
    </div>
  )
}
