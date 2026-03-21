import { useState } from 'react'
import styles from './Checkout.module.css'
import { useApiToken } from '../../hooks/useApiToken'
import { establecerTelefono } from '../../lib/api'
import { useUiStore } from '../../store/uiStore'

interface CheckoutTelefonoProps {
  onContinue: () => void
  onBack: () => void
}

export function CheckoutTelefono({ onContinue, onBack }: CheckoutTelefonoProps) {
  const [phone, setPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const getToken = useApiToken()
  const { showToast } = useUiStore()

  async function handleContinue() {
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 9) {
      showToast('Introduce un número de teléfono válido (9 dígitos)', 'error')
      return
    }
    setSaving(true)
    try {
      const token = await getToken()
      await establecerTelefono(token, digits)
      onContinue()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al guardar el teléfono', 'error')
    }
    setSaving(false)
  }

  return (
    <div className={styles.stepWrap}>
      <button className={styles.btnBack} onClick={onBack}>← Volver</button>
      <div className={styles.stepTitle}>Teléfono de contacto</div>
      <p style={{ fontSize: 13, color: 'var(--ink-muted)', margin: '0 0 16px' }}>
        Mercadona necesita un teléfono para la entrega.
      </p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 20 }}>
        <div style={{
          padding: '10px 12px',
          border: '1px solid var(--border)',
          borderRadius: 8,
          fontSize: 14,
          color: 'var(--ink-muted)',
          background: 'var(--surface)',
          flexShrink: 0,
        }}>
          +34
        </div>
        <input
          type="tel"
          placeholder="612 345 678"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleContinue() }}
          style={{
            flex: 1,
            padding: '10px 12px',
            border: '1px solid var(--border)',
            borderRadius: 8,
            fontSize: 14,
            outline: 'none',
          }}
          autoFocus
        />
      </div>
      <button
        className={styles.btnContinue}
        onClick={handleContinue}
        disabled={saving || phone.replace(/\D/g, '').length < 9}
      >
        {saving ? 'Guardando…' : 'Continuar →'}
      </button>
    </div>
  )
}
