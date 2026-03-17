import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import styles from './ProfilePage.module.css'
import { useAuth } from '../hooks/useAuth'
import { usePerfil, useUpdatePerfil, useSaveCredenciales } from '../hooks/usePerfil'
import { useListas } from '../hooks/useListas'
import { useCompras } from '../hooks/useCompras'
import { supabase } from '../lib/supabase'
import { Toast } from '../components/ui/Toast'
import { useUiStore } from '../store/uiStore'
import type { Compra } from '../types'

const ALERGIAS_ITEMS = [
  { id: 'gluten', label: 'Gluten' },
  { id: 'lactosa', label: 'Lactosa' },
  { id: 'huevos', label: 'Huevos' },
  { id: 'frutos_secos', label: 'Frutos secos' },
  { id: 'cacahuetes', label: 'Cacahuetes' },
  { id: 'pescado', label: 'Pescado' },
  { id: 'marisco', label: 'Marisco' },
  { id: 'soja', label: 'Soja' },
  { id: 'mostaza', label: 'Mostaza' },
  { id: 'sesamo', label: 'Sésamo' },
  { id: 'sulfitos', label: 'Sulfitos' },
  { id: 'apio', label: 'Apio' },
  { id: 'moluscos', label: 'Moluscos' },
  { id: 'altramuces', label: 'Altramuces' },
]

const PREFERENCIAS_ITEMS = [
  { id: 'vegetariano', label: 'Vegetariano' },
  { id: 'vegano', label: 'Vegano' },
  { id: 'sin_azucar', label: 'Sin azúcar / Diabético' },
  { id: 'bajo_sodio', label: 'Bajo en sodio' },
  { id: 'keto', label: 'Keto / Low carb' },
  { id: 'sin_cerdo', label: 'Sin cerdo' },
  { id: 'halal', label: 'Halal' },
  { id: 'sin_fructosa', label: 'Intolerancia fructosa' },
]

type FeedbackState = { msg: string; ok: boolean; show: boolean }

function useFeedback(): [FeedbackState, (msg: string, ok: boolean) => void] {
  const [fb, setFb] = useState<FeedbackState>({ msg: '', ok: true, show: false })
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  function showFeedback(msg: string, ok: boolean) {
    if (timerRef.current) clearTimeout(timerRef.current)
    setFb({ msg, ok, show: true })
    timerRef.current = setTimeout(() => setFb((f) => ({ ...f, show: false })), 4000)
  }

  return [fb, showFeedback]
}

function estadoClass(estado: string): string {
  const map: Record<string, string> = {
    completada: styles.statusCompletada,
    pendiente: styles.statusPendiente,
    ejecutando: styles.statusEjecutando,
    error: styles.statusError,
  }
  return map[estado] || styles.statusPendiente
}

function estadoLabel(estado: string): string {
  const map: Record<string, string> = {
    completada: 'Completada',
    pendiente: 'Pendiente',
    ejecutando: 'En curso',
    error: 'Error',
  }
  return map[estado] || estado
}

export function ProfilePage() {
  const navigate = useNavigate()
  const { session, loading } = useAuth()
  const { data: perfil } = usePerfil()
  const updatePerfilMutation = useUpdatePerfil()
  const saveCredencialesMutation = useSaveCredenciales()
  const { listas } = useListas()
  const { data: compras } = useCompras()
  const { showToast } = useUiStore()

  // Form state — datos personales
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [postal, setPostal] = useState('')
  const [superPref, setSuperPref] = useState('mercadona')
  const [showEmailHint, setShowEmailHint] = useState(false)
  const [fbDatos, showFbDatos] = useFeedback()

  // Form state — credentials
  const [mercaEmail, setMercaEmail] = useState('')
  const [mercaPass, setMercaPass] = useState('')
  const [mercaConfigured, setMercaConfigured] = useState(false)
  const [fbMerca, showFbMerca] = useFeedback()

  // Form state — alergias
  const [alergias, setAlergias] = useState<string[]>([])
  const [fbAlergias, showFbAlergias] = useFeedback()

  // Form state — password
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [fbPass, showFbPass] = useFeedback()

  useEffect(() => {
    if (!loading && !session) navigate('/login', { replace: true })
  }, [loading, session, navigate])

  useEffect(() => {
    if (session) {
      const meta = session.user.user_metadata || {}
      setNombre(meta.nombre || meta.full_name || '')
      setEmail(session.user.email || '')
    }
  }, [session])

  useEffect(() => {
    if (perfil) {
      setPostal(perfil.codigo_postal || '')
      if (perfil.supermercado_pref) setSuperPref(perfil.supermercado_pref)
      setMercaConfigured(!!perfil.tieneCredenciales)
      setAlergias(perfil.alergias || [])
    }
  }, [perfil])

  function toggleAlergia(id: string) {
    setAlergias((prev) => prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id])
  }

  async function handleSaveAlergias() {
    try {
      await updatePerfilMutation.mutateAsync({ alergias })
      showFbAlergias('Guardado', true)
    } catch (err) {
      showFbAlergias(err instanceof Error ? err.message : 'Error', false)
    }
  }

  if (loading || !session) return null

  const user = session.user
  const meta = user.user_metadata || {}
  const displayName = meta.nombre || meta.full_name || user.email?.split('@')[0] || '?'
  const initial = displayName[0]?.toUpperCase() ?? '?'
  const memberSince = new Date(user.created_at).toLocaleDateString('es', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  async function handleSaveDatos() {
    try {
      const supaUpdates: { data: { nombre: string }; email?: string } = {
        data: { nombre },
      }
      if (email !== user.email) supaUpdates.email = email
      const { error: supaErr } = await supabase.auth.updateUser(supaUpdates)
      if (supaErr) throw new Error(supaErr.message)

      await updatePerfilMutation.mutateAsync({
        codigo_postal: postal,
        supermercado_pref: superPref,
      })
      showFbDatos('Guardado', true)
      if (email !== user.email) showToast('Revisa tu email para confirmar el cambio de dirección')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error'
      showFbDatos(msg, false)
    }
  }

  async function handleSaveMerca() {
    if (!mercaEmail || !mercaPass) {
      showToast('Rellena email y contraseña de Mercadona')
      return
    }
    try {
      await saveCredencialesMutation.mutateAsync({ email: mercaEmail, password: mercaPass })
      setMercaConfigured(true)
      setMercaPass('')
      showFbMerca('Credenciales guardadas', true)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error'
      showFbMerca(msg, false)
    }
  }

  async function handleSavePass() {
    if (!newPass) { showFbPass('Escribe la nueva contraseña', false); return }
    if (newPass.length < 6) { showFbPass('Mínimo 6 caracteres', false); return }
    if (newPass !== confirmPass) { showFbPass('Las contraseñas no coinciden', false); return }

    const { error } = await supabase.auth.updateUser({ password: newPass })
    if (error) {
      showFbPass(error.message, false)
    } else {
      setNewPass('')
      setConfirmPass('')
      showFbPass('Contraseña actualizada', true)
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      <div className={styles.page}>
        {/* HEADER */}
        <header className={styles.header}>
          <Link to="/app" className={styles.btnBack} aria-label="Volver a la app">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <path d="M19 12H5M12 5l-7 7 7 7" />
            </svg>
            Volver
          </Link>
          <h1 className={styles.headerTitle}>Mi Perfil</h1>
        </header>

        {/* HERO */}
        <div className={styles.hero} id="profileHero">
          <div className={styles.heroAvatar} id="heroAvatar" aria-hidden="true">{initial}</div>
          <div className={styles.heroInfo}>
            <div className={styles.heroName} id="heroName">{displayName}</div>
            <div className={styles.heroEmail} id="heroEmail">{user.email}</div>
            <div className={styles.heroSince} id="heroSince">Miembro desde {memberSince}</div>
            <div className={styles.heroBadge}>✦ Plan Pro</div>
          </div>
        </div>

        {/* SECTION 1: Datos personales */}
        <section className={styles.section} aria-labelledby="title-datos">
          <div className={styles.sectionHeader}>
            <div>
              <h2 className={styles.sectionTitle} id="title-datos">Datos personales</h2>
              <p className={styles.sectionSubtitle}>Nombre, email y localización</p>
            </div>
          </div>
          <div className={styles.fieldGroup}>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="fieldNombre">Nombre</label>
              <input
                className={styles.fieldInput}
                id="fieldNombre"
                type="text"
                placeholder="Tu nombre"
                autoComplete="name"
                spellCheck={false}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="fieldEmail">Email</label>
              <input
                className={styles.fieldInput}
                id="fieldEmail"
                type="email"
                placeholder="tu@email.com"
                autoComplete="email"
                spellCheck={false}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setShowEmailHint(e.target.value !== user.email)
                }}
              />
              {showEmailHint && (
                <span className={`${styles.fieldHint} ${styles.fieldHintWarn}`} id="emailHint">
                  ⚠ Recibirás un enlace de confirmación en tu email actual y el nuevo.
                </span>
              )}
            </div>
            <div className={styles.fieldRow}>
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="fieldPostal">Código postal</label>
                <input
                  className={styles.fieldInput}
                  id="fieldPostal"
                  type="text"
                  placeholder="28001"
                  maxLength={5}
                  autoComplete="postal-code"
                  inputMode="numeric"
                  value={postal}
                  onChange={(e) => setPostal(e.target.value)}
                />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="fieldSuper">Supermercado preferido</label>
                <select
                  className={styles.fieldSelect}
                  id="fieldSuper"
                  aria-label="Supermercado de preferencia"
                  value={superPref}
                  onChange={(e) => setSuperPref(e.target.value)}
                >
                  <option value="mercadona">Mercadona</option>
                  <option value="carrefour" disabled>Carrefour (próximamente)</option>
                  <option value="lidl" disabled>Lidl (próximamente)</option>
                  <option value="dia" disabled>Dia (próximamente)</option>
                  <option value="alcampo" disabled>Alcampo (próximamente)</option>
                </select>
              </div>
            </div>
          </div>
          <div className={styles.sectionSave}>
            <button
              className={styles.btnPrimary}
              id="btnSaveDatos"
              onClick={handleSaveDatos}
              disabled={updatePerfilMutation.isPending}
            >
              {updatePerfilMutation.isPending ? 'Guardando…' : 'Guardar cambios'}
            </button>
            <span
              id="feedbackDatos"
              className={`${styles.saveFeedback}${fbDatos.show ? ' ' + styles.show : ''}${fbDatos.ok ? ' ' + styles.ok : ' ' + styles.err}`}
              aria-live="polite"
            >
              {fbDatos.show ? (fbDatos.ok ? '✓ ' : '✗ ') + fbDatos.msg : ''}
            </span>
          </div>
        </section>

        {/* SECTION 2: Alergias y preferencias */}
        <section className={styles.section} aria-labelledby="title-alergias">
          <div className={styles.sectionHeader}>
            <div>
              <h2 className={styles.sectionTitle} id="title-alergias">Alergias y preferencias</h2>
              <p className={styles.sectionSubtitle}>El asistente las tendrá en cuenta en tus compras</p>
            </div>
          </div>
          <div className={styles.chipGroup}>
            <div className={styles.chipGroupLabel}>Alergias e intolerancias</div>
            <div className={styles.chipList}>
              {ALERGIAS_ITEMS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`${styles.chip}${alergias.includes(a.id) ? ' ' + styles.chipSelected : ''}`}
                  onClick={() => toggleAlergia(a.id)}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.chipGroup} style={{ marginTop: 16 }}>
            <div className={styles.chipGroupLabel}>Preferencias dietéticas</div>
            <div className={styles.chipList}>
              {PREFERENCIAS_ITEMS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`${styles.chip}${alergias.includes(p.id) ? ' ' + styles.chipSelected : ''}`}
                  onClick={() => toggleAlergia(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.sectionSave}>
            <button
              className={styles.btnPrimary}
              onClick={handleSaveAlergias}
              disabled={updatePerfilMutation.isPending}
            >
              {updatePerfilMutation.isPending ? 'Guardando…' : 'Guardar preferencias'}
            </button>
            <span
              className={`${styles.saveFeedback}${fbAlergias.show ? ' ' + styles.show : ''}${fbAlergias.ok ? ' ' + styles.ok : ' ' + styles.err}`}
              aria-live="polite"
            >
              {fbAlergias.show ? (fbAlergias.ok ? '✓ ' : '✗ ') + fbAlergias.msg : ''}
            </span>
          </div>
        </section>

        {/* SECTION 3: Credenciales del supermercado */}
        <section className={styles.section} aria-labelledby="title-creds">
          <div className={styles.sectionHeader}>
            <div>
              <h2 className={styles.sectionTitle} id="title-creds">Credenciales del supermercado</h2>
              <p className={styles.sectionSubtitle}>Para añadir productos a tu carrito automáticamente</p>
            </div>
          </div>
          <div className={styles.superGrid}>
            {/* Mercadona */}
            <div className={`${styles.superCard} ${styles.active}`} id="superMercadona">
              <div className={`${styles.superCardBg} ${styles.bgMercadona}`}>
                <div className={styles.superCardTop}>
                  <div className={styles.superLogoEmoji} aria-hidden="true">🛒</div>
                  <span
                    className={`${styles.superStatus} ${mercaConfigured ? styles.superStatusConfigured : styles.superStatusEmpty}`}
                    id="mercaStatus"
                  >
                    {mercaConfigured ? '✓ Configurado' : 'Sin configurar'}
                  </span>
                </div>
                <div className={styles.superCardInfo}>
                  <div className={styles.superName}>Mercadona</div>
                  <div className={styles.superDesc}>tienda.mercadona.es</div>
                </div>
              </div>
              <div className={styles.superCardBody}>
                <div className={styles.fieldGroup}>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel} htmlFor="mercaEmail">Email de Mercadona</label>
                    <input
                      className={styles.fieldInput}
                      id="mercaEmail"
                      type="email"
                      placeholder="tu@email.com"
                      autoComplete="off"
                      spellCheck={false}
                      value={mercaEmail}
                      onChange={(e) => setMercaEmail(e.target.value)}
                    />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel} htmlFor="mercaPass">Contraseña de Mercadona</label>
                    <input
                      className={styles.fieldInput}
                      id="mercaPass"
                      type="password"
                      placeholder="••••••••"
                      autoComplete="new-password"
                      value={mercaPass}
                      onChange={(e) => setMercaPass(e.target.value)}
                    />
                  </div>
                  <div className={styles.sectionSave}>
                    <button
                      className={styles.btnPrimary}
                      id="btnSaveMerca"
                      onClick={handleSaveMerca}
                      disabled={saveCredencialesMutation.isPending}
                    >
                      {saveCredencialesMutation.isPending ? 'Guardando…' : 'Guardar credenciales'}
                    </button>
                    <span
                      id="feedbackMerca"
                      className={`${styles.saveFeedback}${fbMerca.show ? ' ' + styles.show : ''}${fbMerca.ok ? ' ' + styles.ok : ' ' + styles.err}`}
                      aria-live="polite"
                    >
                      {fbMerca.show ? (fbMerca.ok ? '✓ ' : '✗ ') + fbMerca.msg : ''}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Coming soon row */}
            <div className={styles.superGridSoon}>
              {/* Carrefour */}
              <div className={`${styles.superCard} ${styles.comingSoon}`}>
                <div className={`${styles.superCardBg} ${styles.bgCarrefour}`}>
                  <div className={styles.superCardTop}>
                    <div className={styles.superLogoEmoji} aria-hidden="true">🏪</div>
                    <span className={`${styles.superStatus} ${styles.superStatusSoon}`}>Próximamente</span>
                  </div>
                  <div className={styles.superCardInfo}>
                    <div className={styles.superName}>Carrefour</div>
                    <div className={styles.superDesc}>carrefour.es</div>
                  </div>
                </div>
              </div>

              {/* Lidl */}
              <div className={`${styles.superCard} ${styles.comingSoon}`}>
                <div className={`${styles.superCardBg} ${styles.bgLidl}`}>
                  <div className={styles.superCardTop}>
                    <div className={styles.superLogoEmoji} aria-hidden="true">🟡</div>
                    <span className={`${styles.superStatus} ${styles.superStatusSoon}`}>Próximamente</span>
                  </div>
                  <div className={styles.superCardInfo}>
                    <div className={styles.superName}>Lidl</div>
                    <div className={styles.superDesc}>lidl.es</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: Seguridad */}
        <section className={styles.section} aria-labelledby="title-seguridad">
          <div className={styles.sectionHeader}>
            <div>
              <h2 className={styles.sectionTitle} id="title-seguridad">Seguridad</h2>
              <p className={styles.sectionSubtitle}>Cambia tu contraseña de acceso</p>
            </div>
          </div>
          <div className={styles.fieldGroup}>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="fieldNewPass">Nueva contraseña</label>
              <input
                className={styles.fieldInput}
                id="fieldNewPass"
                type="password"
                placeholder="Mínimo 6 caracteres"
                autoComplete="new-password"
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="fieldConfirmPass">Confirmar contraseña</label>
              <input
                className={styles.fieldInput}
                id="fieldConfirmPass"
                type="password"
                placeholder="Repite la contraseña"
                autoComplete="new-password"
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
              />
            </div>
          </div>
          <div className={styles.sectionSave}>
            <button className={styles.btnPrimary} id="btnSavePass" onClick={handleSavePass}>
              Cambiar contraseña
            </button>
            <span
              id="feedbackPass"
              className={`${styles.saveFeedback}${fbPass.show ? ' ' + styles.show : ''}${fbPass.ok ? ' ' + styles.ok : ' ' + styles.err}`}
              aria-live="polite"
            >
              {fbPass.show ? (fbPass.ok ? '✓ ' : '✗ ') + fbPass.msg : ''}
            </span>
          </div>
        </section>

        {/* SECTION 4: Listas guardadas */}
        <section className={styles.section} aria-labelledby="title-listas">
          <div className={styles.sectionHeader}>
            <div>
              <h2 className={styles.sectionTitle} id="title-listas">Listas guardadas</h2>
              <p className={styles.sectionSubtitle} id="listasSubtitle">
                {listas.length === 0
                  ? 'Sin listas aún'
                  : `${listas.length} lista${listas.length !== 1 ? 's' : ''} guardada${listas.length !== 1 ? 's' : ''}`}
              </p>
            </div>
            <Link to="/app" className={styles.btnSecondary} style={{ fontSize: 12, padding: '7px 14px' }}>
              + Nueva lista
            </Link>
          </div>
          <div id="listasContainer">
            {listas.length === 0 ? (
              <div className={styles.emptyBlock}>
                <div className={styles.emptyBlockIcon}>📋</div>
                Aún no tienes listas guardadas.<br />¡Crea una desde la app!
              </div>
            ) : (
              <div className={styles.listasGrid}>
                {listas.map((l) => {
                  const items = Array.isArray(l.items) ? l.items : []
                  const fecha = new Date(l.createdAt).toLocaleDateString('es', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })
                  return (
                    <div key={l.id} className={styles.listaCard}>
                      <div className={styles.listaCardIcon}>🧺</div>
                      <div className={styles.listaCardName}>{l.nombre}</div>
                      <div className={styles.listaCardMeta}>{fecha}</div>
                      <div className={styles.listaCardBadges}>
                        {items.length > 0 && (
                          <span className={`${styles.badge} ${styles.badgeCount}`}>
                            {items.length} producto{items.length !== 1 ? 's' : ''}
                          </span>
                        )}
                        {l.esRecurrente && (
                          <span className={`${styles.badge} ${styles.badgeRecurrent}`}>🔁 Recurrente</span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </section>

        {/* SECTION 5: Historial de compras */}
        <section className={styles.section} aria-labelledby="title-compras">
          <div className={styles.sectionHeader}>
            <div>
              <h2 className={styles.sectionTitle} id="title-compras">Historial de compras</h2>
              <p className={styles.sectionSubtitle} id="comprasSubtitle">
                {!compras
                  ? 'Cargando…'
                  : compras.length === 0
                  ? 'Sin compras aún'
                  : `${compras.length} compra${compras.length !== 1 ? 's' : ''} registrada${compras.length !== 1 ? 's' : ''}`}
              </p>
            </div>
          </div>
          <div id="comprasContainer">
            {!compras ? (
              <div className={styles.emptyBlock}>
                <div className={styles.emptyBlockIcon}>⏳</div>
                Cargando historial…
              </div>
            ) : compras.length === 0 ? (
              <div className={styles.emptyBlock}>
                <div className={styles.emptyBlockIcon}>🛒</div>
                Aún no has realizado ninguna compra.
              </div>
            ) : (
              <div className={styles.comprasList}>
                {(compras as Compra[]).map((c) => (
                  <div key={c.id} className={styles.compraRow}>
                    <div className={styles.compraIcon}>🛒</div>
                    <div className={styles.compraInfo}>
                      <div className={styles.compraName}>{c.nombre || `Compra #${c.id.slice(0, 8)}`}</div>
                      <div className={styles.compraDate}>
                        {new Date(c.createdAt).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })}
                      </div>
                    </div>
                    <span className={`${styles.compraStatus} ${estadoClass(c.estado)}`}>
                      {estadoLabel(c.estado)}
                    </span>
                    {c.total != null && (
                      <div className={styles.compraTotal}>{c.total.toFixed(2)}€</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* SECTION 6: Sesión / Danger zone */}
        <section className={styles.section} aria-labelledby="title-sesion" style={{ borderColor: '#FEE2E2' }}>
          <div className={styles.sectionHeader} style={{ marginBottom: 0 }}>
            <div>
              <h2 className={styles.sectionTitle} id="title-sesion" style={{ color: 'var(--error)' }}>Sesión</h2>
              <p className={styles.sectionSubtitle}>Cierra tu sesión en este dispositivo</p>
            </div>
            <button className={styles.btnDanger} onClick={handleLogout}>Cerrar sesión</button>
          </div>
        </section>
      </div>

      <Toast />
    </div>
  )
}
