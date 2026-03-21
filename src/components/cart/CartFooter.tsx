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
  const [showCreds, setShowCreds]       = useState(false)
  const [needsNameFields, setNeedsNameFields] = useState(false)
  const [loading, setLoading]           = useState(false)
  const [loadingText, setLoadingText]   = useState('')

  const conMercadona = cartItems.filter((i) => i.seleccionado && i.mercadona?.id)
  const selCount = conMercadona.length

  // name/lastName are only needed when registering a new Mercadona account.
  // They are passed into this function by CredsForm.onSaved when showNameFields=true.
  async function handleCheckout(regName?: string, regLastName?: string) {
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
          phoneSet: iniData.phoneSet,
        })
        setCheckoutStep('direccion')
      } catch (err) {
        const msg = err instanceof Error ? err.message : ''

        if (msg === 'sin_sesion') {
          setLoadingText('Iniciando sesión… (puede aparecer una ventana — resuelve el CAPTCHA si aparece)')
          showToast('Autenticando con Mercadona, por favor espera…', 'info')
          try {
            const creds = await getCredenciales(token)
            await crearSesionMercadona(token, creds.email, creds.password, regName, regLastName)
            const iniData = await iniciarCheckout(token, productos)
            patchCheckoutData({
              checkoutId: iniData.checkoutId,
              direcciones: iniData.direcciones,
              slots: iniData.slots,
              phoneSet: iniData.phoneSet,
            })
            setCheckoutStep('direccion')
          } catch (sessionErr) {
            const sessionMsg = sessionErr instanceof Error ? sessionErr.message : ''
            if (sessionMsg.includes('cuenta no existe')) {
              // New account — ask for name/lastName to register
              setNeedsNameFields(true)
              setShowCreds(true)
            } else if (sessionMsg.toLowerCase().includes('recaptcha')) {
              // reCAPTCHA hard block — credentials won't help
              showToast(sessionMsg || 'Error al autenticar con Mercadona', 'error')
            } else if (sessionMsg.toLowerCase().includes('executable') || sessionMsg.toLowerCase().includes('browsertype') || sessionMsg.toLowerCase().includes('playwright')) {
              // Infrastructure error (browser not available on server) — not a credentials problem
              showToast('El servicio de automatización no está disponible en este momento. Inténtalo de nuevo en unos minutos.', 'error')
            } else if (sessionMsg.includes('credenciales_invalidas')) {
              // Wrong password — show form so user can correct it
              showToast('Credenciales de Mercadona incorrectas. Actualízalas.', 'error')
              setShowCreds(true)
            } else if (sessionMsg.includes('sin_credenciales') || sessionMsg.includes('404')) {
              // No credentials saved yet — show form so user can enter them
              setShowCreds(true)
            } else {
              // Unknown session error — show form as fallback so user can retry with credentials
              showToast(sessionMsg || 'Error al autenticar con Mercadona', 'error')
              setShowCreds(true)
            }
          }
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
          showNameFields={needsNameFields}
          onSaved={(name, lastName) => {
            setShowCreds(false)
            setNeedsNameFields(false)
            handleCheckout(name, lastName)
          }}
        />
      )}
      <button
        className={`${styles.btnCheckout}${loading ? ' ' + styles.loading : ''}`}
        id="btnCheckout"
        onClick={() => handleCheckout()}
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
