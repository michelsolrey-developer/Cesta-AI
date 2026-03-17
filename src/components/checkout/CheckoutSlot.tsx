import { useState } from 'react'
import styles from './Checkout.module.css'
import type { Slot } from '../../types'

interface CheckoutSlotProps {
  slots: Slot[]
  onContinue: (slotId: string, date: string) => void
  onBack: () => void
  loading?: boolean
}

export function CheckoutSlot({ slots, onContinue, onBack, loading }: CheckoutSlotProps) {
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null)
  const [selectedDate, setSelectedDate] = useState<string | null>(null)

  // Group by date
  const byDate: Record<string, Slot[]> = {}
  for (const s of slots) {
    if (!byDate[s.date]) byDate[s.date] = []
    byDate[s.date].push(s)
  }

  function handleContinue() {
    let slotId = selectedSlotId
    let date = selectedDate
    if (!slotId && slots.length > 0) {
      slotId = slots[0].id
      date = slots[0].date
    }
    if (slotId && date) {
      onContinue(slotId, date)
    }
  }

  return (
    <div className={styles.stepWrap}>
      <button className={styles.btnBack} onClick={onBack}>← Volver</button>
      <div className={styles.stepTitle}>Elegir horario de entrega</div>
      {Object.keys(byDate).length === 0 ? (
        <p style={{ color: 'var(--ink-muted)', fontSize: 13 }}>No hay franjas disponibles.</p>
      ) : (
        Object.entries(byDate).map(([date, daySlots]) => {
          const d = new Date(date + 'T00:00:00')
          const label = d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })
          return (
            <div key={date} style={{ marginBottom: 16 }}>
              <div className={styles.dateHeader}>{label}</div>
              <div className={styles.slotGrid}>
                {daySlots.map((s) => (
                  <button
                    key={s.id}
                    data-slot={s.id}
                    data-date={s.date}
                    className={`${styles.slotChip}${selectedSlotId === s.id ? ' ' + styles.slotActive : ''}`}
                    aria-pressed={selectedSlotId === s.id}
                    onClick={() => {
                      setSelectedSlotId(s.id)
                      setSelectedDate(s.date)
                    }}
                  >
                    {s.timeFrom}–{s.timeTo}{s.price > 0 ? ` (${s.price.toFixed(2)}€)` : ''}
                  </button>
                ))}
              </div>
            </div>
          )
        })
      )}
      <button
        className={styles.btnContinue}
        onClick={handleContinue}
        disabled={loading || slots.length === 0}
      >
        {loading ? 'Cargando métodos de pago…' : 'Continuar →'}
      </button>
    </div>
  )
}
