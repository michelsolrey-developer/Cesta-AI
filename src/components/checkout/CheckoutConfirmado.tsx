import styles from './Checkout.module.css'
import { useCartStore } from '../../store/cartStore'

interface CheckoutConfirmadoProps {
  orderId?: string
  total?: string | number
  estimatedDelivery?: string
}

export function CheckoutConfirmado({ orderId, total, estimatedDelivery }: CheckoutConfirmadoProps) {
  const { clearCart, closeCart, resetCheckout } = useCartStore()

  function handleClose() {
    clearCart()
    resetCheckout()
    closeCart()
  }

  const totalStr = typeof total === 'number' ? total.toFixed(2) : (total || '')

  return (
    <div className={styles.confirmado}>
      <div style={{ fontSize: 48, marginBottom: 16 }}>✅</div>
      <div className={styles.confirmTitle}>Pedido confirmado</div>
      <div className={styles.confirmSub}>Todo listo. Mercadona se encargará del resto.</div>
      {(orderId || totalStr || estimatedDelivery) && (
        <div className={styles.confirmCard}>
          {orderId && (
            <div className={styles.confirmRow}>
              <span style={{ color: 'var(--ink-muted)', fontSize: 13 }}>Número de pedido</span>
              <span style={{ fontWeight: 700, color: 'var(--ink)' }}>#{orderId}</span>
            </div>
          )}
          {totalStr && (
            <div className={styles.confirmRow}>
              <span style={{ color: 'var(--ink-muted)', fontSize: 13 }}>Total</span>
              <span style={{ fontWeight: 700, color: 'var(--ink)' }}>{totalStr}€</span>
            </div>
          )}
          {estimatedDelivery && (
            <div className={styles.confirmRow}>
              <span style={{ color: 'var(--ink-muted)', fontSize: 13 }}>Entrega estimada</span>
              <span style={{ fontWeight: 700, color: 'var(--ink)' }}>{estimatedDelivery}</span>
            </div>
          )}
        </div>
      )}
      <button className={styles.btnContinue} onClick={handleClose}>
        Cerrar
      </button>
    </div>
  )
}
