/**
 * ProductGrid — compound component
 *
 * Composition pattern (rule 1.2): shared state lives in ProductGridContext;
 * ProdCard reads quantity/changeQty from context instead of receiving props.
 *
 * Usage:
 *   <ProductGrid.Provider items={items}>
 *     <ProductGrid.Header label="Productos en Mercadona" count={items.length} />
 *     <ProductGrid.Cards items={items} />
 *     <ProductGrid.ConfirmButton listaNombre={listaNombre} />
 *   </ProductGrid.Provider>
 */

import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import styles from './ProductGrid.module.css'
import { ProdCard } from './ProdCard'
import type { ListaItem } from '../../types'
import { useCartStore } from '../../store/cartStore'
import { useUiStore } from '../../store/uiStore'

// ── Context (state + actions only — rule 2.2) ────────────────────────────────

interface ProductGridState {
  quantities: number[]
}
interface ProductGridActions {
  changeQty: (idx: number, delta: number) => void
}
interface ProductGridContextValue {
  state: ProductGridState
  actions: ProductGridActions
}

const ProductGridContext = createContext<ProductGridContextValue | null>(null)

function useProductGrid() {
  const ctx = useContext(ProductGridContext)
  if (!ctx) throw new Error('Must be used inside ProductGrid.Provider')
  return ctx
}

// ── Provider (rule 2.1: only place that knows how state is managed) ───────────

const WEIGHT_UNITS = new Set(['gramos', 'g', 'kg', 'litros', 'l', 'ml', 'mililitros', 'cl'])

function Provider({ items, children }: { items: ListaItem[]; children: ReactNode }) {
  const [quantities, setQuantities] = useState<number[]>(() =>
    items.map((i) => {
      // Weight-based amounts (e.g. 600g of rice) → always 1 unit to buy in Mercadona
      if (WEIGHT_UNITS.has((i.unidad || '').toLowerCase())) return 1
      return Math.max(1, Number(i.cantidad) || 1)
    })
  )

  function changeQty(idx: number, delta: number) {
    setQuantities((prev) =>
      prev.map((q, i) => (i === idx ? Math.max(1, q + delta) : q))
    )
  }

  return (
    <ProductGridContext.Provider value={{ state: { quantities }, actions: { changeQty } }}>
      {children}
    </ProductGridContext.Provider>
  )
}

// ── Sub-components ────────────────────────────────────────────────────────────

function Header({ label, count }: { label: string; count: number }) {
  return (
    <div className={styles.header}>
      <span className={styles.label}>{label}</span>
      <span className={styles.count}>{count}</span>
    </div>
  )
}

function Cards({ items }: { items: ListaItem[] }) {
  const { state: { quantities }, actions: { changeQty } } = useProductGrid()
  return (
    <div className={styles.grid}>
      {items.map((item, i) => (
        <ProdCard
          key={i}
          item={item}
          quantity={quantities[i]}
          onQuantityChange={(delta) => changeQty(i, delta)}
        />
      ))}
    </div>
  )
}

function ConfirmButton({ items, listaNombre }: { items: ListaItem[]; listaNombre?: string }) {
  const { state: { quantities } } = useProductGrid()
  const { addItems } = useCartStore()
  const { showToast } = useUiStore()
  const [confirmed, setConfirmed] = useState(false)

  function handleConfirm() {
    const withQty = items.map((item, i) => ({ ...item, cantidad: quantities[i] }))
    addItems(withQty)
    setConfirmed(true)
    showToast(`✓ ${items.length} productos añadidos al carrito`)
  }

  return (
    <button
      className={`${styles.btnConfirm}${confirmed ? ' ' + styles.confirmed : ''}`}
      onClick={handleConfirm}
      disabled={confirmed}
    >
      {confirmed ? (
        <>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6L9 17l-5-5" /></svg>
          Lista añadida al carrito
        </>
      ) : (
        <>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4zM3 6h18M16 10a4 4 0 01-8 0" /></svg>
          Añadir al carrito{listaNombre ? ` — ${listaNombre}` : ''}
        </>
      )}
    </button>
  )
}

// ── Public API ────────────────────────────────────────────────────────────────

export const ProductGrid = { Provider, Header, Cards, ConfirmButton }

// ── Convenience wrapper (keeps existing <ProductGrid items={…} /> usage) ──────

interface ProductGridProps {
  items: ListaItem[]
  listaNombre?: string
}

export function ProductGridView({ items, listaNombre }: ProductGridProps) {
  return (
    <ProductGrid.Provider items={items}>
      <div className={styles.wrap}>
        <ProductGrid.Header label="Productos en Mercadona" count={items.length} />
        <ProductGrid.Cards items={items} />
        <ProductGrid.ConfirmButton items={items} listaNombre={listaNombre} />
      </div>
    </ProductGrid.Provider>
  )
}
