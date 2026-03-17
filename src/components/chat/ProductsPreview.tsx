import { useState } from 'react'
import styles from './ProductsPreview.module.css'
import { getEmoji } from './ProdCard'
import { Modal } from '../ui/Modal'
import { ProductGrid } from './ProductGrid'
import { useCartStore } from '../../store/cartStore'
import { useUiStore } from '../../store/uiStore'
import type { ListaItem } from '../../types'

interface Props {
  items: ListaItem[]
  listaNombre?: string
  initialAdded?: boolean
}

function MiniCard({ item }: { item: ListaItem }) {
  const m = item.mercadona
  const nombre = m?.nombre || item.nombre
  const precio = m?.precioStr

  return (
    <div className={styles.card}>
      <div className={styles.cardImgWrap}>
        {m?.imagen ? (
          <img
            src={m.imagen}
            alt={nombre}
            className={styles.cardImg}
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
              const sib = e.currentTarget.nextElementSibling as HTMLElement | null
              if (sib) sib.style.display = 'flex'
            }}
          />
        ) : null}
        <div
          className={styles.cardEmoji}
          style={{ display: m?.imagen ? 'none' : 'flex' }}
          aria-hidden="true"
        >
          {getEmoji(item.nombre)}
        </div>
      </div>
      <div className={styles.cardInfo}>
        <div className={styles.cardName}>{nombre}</div>
        {precio && <div className={styles.cardPrice}>{precio}</div>}
      </div>
    </div>
  )
}

export function ProductsPreview({ items, listaNombre, initialAdded = false }: Props) {
  const [modalOpen, setModalOpen] = useState(false)
  const [quickAdded, setQuickAdded] = useState(initialAdded)
  const { addItems } = useCartStore()
  const { showToast } = useUiStore()

  function handleQuickAdd() {
    addItems(items)
    setQuickAdded(true)
    showToast(`✓ ${items.length} productos añadidos al carrito`)
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.label}>
        {listaNombre ? (
          <><span className={styles.listaNombre}>{listaNombre}</span> · </>
        ) : null}
        {items.length} {items.length === 1 ? 'artículo' : 'artículos'} encontrados
      </div>

      {/* Horizontal scroll of mini cards */}
      <div className={styles.scroll}>
        {items.map((item, i) => (
          <MiniCard key={i} item={item} />
        ))}
      </div>

      {/* Action row */}
      <div className={styles.actions}>
        <button className={styles.btnVerTodos} onClick={() => setModalOpen(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" />
          </svg>
          Ver todos los productos
        </button>
        <button
          className={`${styles.btnAdd}${quickAdded ? ' ' + styles.added : ''}`}
          onClick={handleQuickAdd}
          disabled={quickAdded}
        >
          {quickAdded ? (
            <>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6L9 17l-5-5" /></svg>
              Añadido
            </>
          ) : (
            <>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4zM3 6h18M16 10a4 4 0 01-8 0" />
              </svg>
              Añadir al carrito
            </>
          )}
        </button>
      </div>

      {/* Full product modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={listaNombre || 'Productos encontrados'}
      >
        <ProductGrid.Provider items={items}>
          <ProductGrid.Cards items={items} />
          <div className={styles.modalFooterInner}>
            <ProductGrid.ConfirmButton items={items} listaNombre={listaNombre} />
          </div>
        </ProductGrid.Provider>
      </Modal>
    </div>
  )
}
