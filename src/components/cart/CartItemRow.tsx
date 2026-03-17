import styles from './CartItemRow.module.css'
import { useCartStore } from '../../store/cartStore'
import type { CartItem } from '../../types'
import { getEmoji } from '../chat/ProdCard'

interface CartItemRowProps {
  item: CartItem
}

export function CartItemRow({ item }: CartItemRowProps) {
  const { removeItem, updateQuantity, setQuantity, toggleSelection } = useCartStore()
  const nombre = item.mercadona?.nombre || item.nombre
  const img = item.mercadona?.imagen
  const sinStock = !item.mercadona?.id
  const precio = item.mercadona?.precioStr

  return (
    <div
      className={`${styles.row}${!item.seleccionado ? ' ' + styles.deselected : ''}`}
      id={`cart-row-${item.id}`}
    >
      <input
        type="checkbox"
        className={styles.check}
        checked={item.seleccionado}
        aria-label={`Seleccionar ${nombre}`}
        onChange={(e) => toggleSelection(item.id, e.target.checked)}
      />
      <div className={styles.emoji}>
        {img ? (
          <img src={img} width={28} height={28} style={{ objectFit: 'contain', borderRadius: 4 }} alt={nombre} />
        ) : (
          getEmoji(item.nombre)
        )}
      </div>
      <div className={styles.name}>
        {nombre}
        {sinStock && <span style={{ color: 'var(--ink-muted)', fontSize: 11 }}> (sin stock)</span>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
        <button
          className={styles.qtyBtn}
          aria-label={`Reducir cantidad de ${nombre}`}
          onClick={() => updateQuantity(item.id, -1)}
        >
          −
        </button>
        <input
          className={styles.qtyVal}
          id={`qty-${item.id}`}
          type="number"
          min={1}
          value={item.cantidad}
          aria-label={`Cantidad de ${nombre}`}
          onChange={(e) => {
            const v = parseInt(e.target.value, 10)
            if (!isNaN(v)) setQuantity(item.id, v)
          }}
        />
        <button
          className={styles.qtyBtn}
          aria-label={`Aumentar cantidad de ${nombre}`}
          onClick={() => updateQuantity(item.id, 1)}
        >
          +
        </button>
      </div>
      {precio && (
        <span style={{ fontSize: 11, color: 'var(--ink-muted)', minWidth: 36, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
          {precio}
        </span>
      )}
      <button
        className={styles.delBtn}
        aria-label={`Eliminar ${nombre}`}
        onClick={() => removeItem(item.id)}
      >
        ✕
      </button>
    </div>
  )
}
