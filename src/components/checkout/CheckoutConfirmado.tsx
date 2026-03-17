import styles from './Checkout.module.css'
import { useCartStore } from '../../store/cartStore'

interface CheckoutConfirmadoProps {
  orderId?: string
  total?: number
  address?: string
  slot?: string
  paymentMethod?: string
}

export function CheckoutConfirmado({ orderId, total, address, slot, paymentMethod }: CheckoutConfirmadoProps) {
  const { clearCart, closeCart, resetCheckout } = useCartStore()

  function handleClose() {
    clearCart()
    resetCheckout()
    closeCart()
  }

  const rows: { label: string; value: string }[] = []
  if (orderId) rows.push({ label: 'Número de pedido', value: `#${orderId}` })
  if (address) rows.push({ label: 'Dirección', value: address })
  if (slot) rows.push({ label: 'Franja de entrega', value: slot })
  if (total != null) rows.push({ label: 'Total', value: `${total.toFixed(2)}€` })
  if (paymentMethod) rows.push({ label: 'Método de pago', value: paymentMethod })

  return (
    <div className={styles.confirmado}>
      <div style={{ fontSize: 48, marginBottom: 16 }}>✅</div>
      <div className={styles.confirmTitle}>Pedido confirmado</div>
      <div className={styles.confirmSub}>Todo listo. Mercadona se encargará del resto.</div>
      {rows.length > 0 && (
        <div className={styles.confirmCard}>
          {rows.map(({ label, value }) => (
            <div key={label} className={styles.confirmRow}>
              <span style={{ color: 'var(--ink-muted)', fontSize: 13 }}>{label}</span>
              <span style={{ fontWeight: 700, color: 'var(--ink)' }}>{value}</span>
            </div>
          ))}
        </div>
      )}
      <button className={styles.btnContinue} onClick={handleClose}>
        Cerrar
      </button>
    </div>
  )
}
