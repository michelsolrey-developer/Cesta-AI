import styles from './ListaItem.module.css'
import type { Lista } from '../../types'

interface ListaItemProps {
  lista: Lista
  isActive: boolean
  isSelected: boolean
  modoSeleccion: boolean
  onClick: () => void
}

export function ListaItem({ lista, isActive, isSelected, modoSeleccion, onClick }: ListaItemProps) {
  const items = Array.isArray(lista.items) ? lista.items : []
  const date = new Date(lista.createdAt).toLocaleDateString('es', {
    day: 'numeric',
    month: 'short',
  })

  const classNames = [
    styles.listaItem,
    isActive && !modoSeleccion ? styles.active : '',
    isSelected ? styles.selected : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={classNames}
      data-id={lista.id}
      tabIndex={0}
      role="button"
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick()
        }
      }}
    >
      <div className={styles.chk} aria-hidden="true">
        ✓
      </div>
      <div className={styles.icon} aria-hidden="true">
        🧺
      </div>
      <div className={styles.info}>
        <div className={styles.name}>{lista.nombre}</div>
        <div className={styles.meta}>{date}</div>
      </div>
      {items.length > 0 && (
        <div className={styles.count} aria-label={`${items.length} productos`}>
          {items.length}
        </div>
      )}
    </div>
  )
}
