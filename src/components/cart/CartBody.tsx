import styles from './CartBody.module.css'
import { CartItemRow } from './CartItemRow'
import { useCartStore } from '../../store/cartStore'

export function CartBody() {
  const { cartItems, toggleAll } = useCartStore()

  if (cartItems.length === 0) {
    return (
      <div className={styles.empty}>
        <div className={styles.emptyIcon}>🧺</div>
        <p>Tu carrito está vacío.<br />Confirma una lista para añadir productos.</p>
      </div>
    )
  }

  return (
    <div className={styles.bodyPad}>
      <div className={styles.topBar}>
        <span className={styles.count}>
          {cartItems.length} producto{cartItems.length !== 1 ? 's' : ''}
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className={styles.bulkBtn} onClick={() => toggleAll(true)}>Seleccionar todo</button>
          <button className={styles.bulkBtn} onClick={() => toggleAll(false)}>Ninguno</button>
        </div>
      </div>
      {cartItems.map((item) => (
        <CartItemRow key={item.id} item={item} />
      ))}
    </div>
  )
}
