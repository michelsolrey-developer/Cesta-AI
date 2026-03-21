import { useState } from 'react'
import styles from './CredsForm.module.css'
import { useApiToken } from '../../hooks/useApiToken'
import { saveCredenciales } from '../../lib/api'
import { useUiStore } from '../../store/uiStore'

interface CredsFormProps {
  /** Called when credentials are saved. In name-fields mode, passes name + lastName. */
  onSaved: (name?: string, lastName?: string) => void
  /**
   * When true, shows only name + last-name fields.
   * Used when the email has no Mercadona account yet and credentials
   * are already saved — we just need the user's full name to register.
   */
  showNameFields?: boolean
}

export function CredsForm({ onSaved, showNameFields = false }: CredsFormProps) {
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [name, setName]         = useState('')
  const [lastName, setLastName] = useState('')
  const [saving, setSaving]     = useState(false)
  const { showToast } = useUiStore()
  const getToken = useApiToken()

  async function handleSave() {
    if (showNameFields) {
      if (!name.trim() || !lastName.trim()) {
        showToast('Rellena nombre y apellido')
        return
      }
      onSaved(name.trim(), lastName.trim())
      return
    }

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

  if (showNameFields) {
    return (
      <div className={styles.form}>
        <div className={styles.title}>Crear cuenta en Mercadona</div>
        <div className={styles.inputs}>
          <label className={styles.label}>
            <span className={styles.labelText}>Nombre</span>
            <input
              className={styles.input}
              type="text"
              placeholder="Tu nombre"
              autoComplete="given-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className={styles.label}>
            <span className={styles.labelText}>Apellido</span>
            <input
              className={styles.input}
              type="text"
              placeholder="Tu apellido"
              autoComplete="family-name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </label>
          <button className={styles.btnSave} onClick={handleSave}>
            Crear cuenta →
          </button>
        </div>
      </div>
    )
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
