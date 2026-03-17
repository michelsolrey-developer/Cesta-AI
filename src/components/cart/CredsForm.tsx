import { useState } from 'react'
import styles from './CredsForm.module.css'
import { useApiToken } from '../../hooks/useApiToken'
import { saveCredenciales } from '../../lib/api'
import { useUiStore } from '../../store/uiStore'

interface CredsFormProps {
  onSaved: () => void
}

export function CredsForm({ onSaved }: CredsFormProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const { showToast } = useUiStore()
  const getToken = useApiToken()

  async function handleSave() {
    if (!email || !password) {
      showToast('Rellena email y contraseña')
      return
    }
    setSaving(true)
    try {
      const token = await getToken()
      await saveCredenciales(token, email, password)
      showToast('✓ Credenciales guardadas')
      onSaved()
    } catch {
      showToast('Error al guardar credenciales')
    }
    setSaving(false)
  }

  return (
    <div className={styles.form}>
      <div className={styles.title}>Credenciales de Mercadona</div>
      <div className={styles.inputs}>
        <label className={styles.label}>
          <span className={styles.labelText}>Email</span>
          <input
            className={styles.input}
            id="credsEmail"
            type="email"
            placeholder="tu@email.com"
            autoComplete="email"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className={styles.label}>
          <span className={styles.labelText}>Contraseña</span>
          <input
            className={styles.input}
            id="credsPass"
            type="password"
            placeholder="••••••••"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button className={styles.btnSave} onClick={handleSave} disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </div>
  )
}
