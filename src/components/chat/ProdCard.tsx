import styles from './ProdCard.module.css'
import type { ListaItem } from '../../types'

const emojiMap: Record<string, string> = {
  leche: '🥛', pan: '🍞', huevo: '🥚', yogur: '🫙', mantequilla: '🧈', queso: '🧀',
  pollo: '🍗', carne: '🥩', pescado: '🐟', atun: '🐟', salmon: '🐟',
  tomate: '🍅', cebolla: '🧅', ajo: '🧄', patata: '🥔', zanahoria: '🥕',
  lechuga: '🥬', pepino: '🥒', pimiento: '🫑', brocoli: '🥦', arroz: '🍚',
  pasta: '🍝', harina: '🌾', azucar: '🍬', aceite: '🫙', sal: '🧂',
  manzana: '🍎', naranja: '🍊', platano: '🍌', fresa: '🍓', limon: '🍋',
  cafe: '☕', agua: '💧', zumo: '🥤', cerveza: '🍺', vino: '🍷',
  galleta: '🍪', chocolate: '🍫', helado: '🍦', pizza: '🍕',
  detergente: '🧴', jabon: '🧼', papel: '🧻',
}

export function getEmoji(name: string): string {
  const k = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  for (const [key, val] of Object.entries(emojiMap)) {
    if (k.includes(key)) return val
  }
  return '🛒'
}

interface ProdCardProps {
  item: ListaItem
  quantity: number
  onQuantityChange: (delta: number) => void
}

export function ProdCard({ item, quantity, onQuantityChange }: ProdCardProps) {
  const m = item.mercadona
  const nombre = m?.nombre || item.nombre
  const precio = m?.precioStr || ''
  const href = m?.url || undefined

  return (
    <div className={styles.card}>
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className={styles.imageLink} tabIndex={-1}>
          {m?.imagen ? (
            <img
              className={styles.img}
              src={m.imagen}
              alt={nombre}
              width={120}
              height={120}
              loading="lazy"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none'
                const next = e.currentTarget.nextElementSibling as HTMLElement | null
                if (next) next.style.display = 'flex'
              }}
            />
          ) : null}
          <div
            className={styles.placeholder}
            style={{ display: m?.imagen ? 'none' : 'flex' }}
            aria-hidden="true"
          >
            {getEmoji(item.nombre)}
          </div>
        </a>
      ) : (
        <>
          {m?.imagen ? (
            <img
              className={styles.img}
              src={m.imagen}
              alt={nombre}
              width={120}
              height={120}
              loading="lazy"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none'
                const next = e.currentTarget.nextElementSibling as HTMLElement | null
                if (next) next.style.display = 'flex'
              }}
            />
          ) : null}
          <div
            className={styles.placeholder}
            style={{ display: m?.imagen ? 'none' : 'flex' }}
            aria-hidden="true"
          >
            {getEmoji(item.nombre)}
          </div>
        </>
      )}

      <div className={styles.info}>
        <div className={styles.name} title={nombre}>{nombre}</div>
        {precio && <div className={styles.price}>{precio}</div>}
        <div className={styles.stepper}>
          <button
            className={styles.stepBtn}
            onClick={() => onQuantityChange(-1)}
            aria-label="Reducir cantidad"
            disabled={quantity <= 1}
          >−</button>
          <span className={styles.stepCount}>{quantity}</span>
          <button
            className={styles.stepBtn}
            onClick={() => onQuantityChange(1)}
            aria-label="Aumentar cantidad"
          >+</button>
          <span className={styles.stepUnit}>{item.unidad || 'ud.'}</span>
        </div>
      </div>
    </div>
  )
}
