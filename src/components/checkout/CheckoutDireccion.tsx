import { useState } from 'react'
import styles from './Checkout.module.css'
import type { Direccion } from '../../types'

interface CheckoutDireccionProps {
  direcciones: Direccion[]
  onContinue: (address: Direccion) => void
  onBack: () => void
  loading?: boolean
}

export function CheckoutDireccion({ direcciones, onContinue, onBack, loading }: CheckoutDireccionProps) {
  const [selectedId, setSelectedId] = useState<string>(direcciones[0]?.id ?? '')

  return (
    <div className={styles.stepWrap}>
      <button className={styles.btnBack} onClick={onBack}>← Volver</button>
      <div className={styles.stepTitle}>Enviar a...</div>
      {direcciones.length === 0 ? (
        <p style={{ color: 'var(--ink-muted)', fontSize: 13 }}>No hay direcciones disponibles.</p>
      ) : (
        direcciones.map((d) => (
          <label key={d.id} className={styles.radioCard}>
            <input
              type="radio"
              name="ckDir"
              value={d.id}
              checked={selectedId === d.id}
              onChange={() => setSelectedId(d.id)}
              style={{ marginTop: 3, accentColor: '#00a650' }}
            />
            <div>
              <div style={{ fontWeight: 600, color: 'var(--ink)' }}>{d.alias || 'Dirección'}</div>
              <div style={{ fontSize: 13, color: 'var(--ink-soft)' }}>{d.street}</div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{d.city} {d.postalCode}</div>
            </div>
          </label>
        ))
      )}
      <button
        className={styles.btnContinue}
        onClick={() => {
          const addr = direcciones.find((d) => d.id === selectedId)
          if (addr) onContinue(addr)
        }}
        disabled={loading || !selectedId}
      >
        {loading ? 'Cargando franjas…' : 'Continuar →'}
      </button>
    </div>
  )
}
