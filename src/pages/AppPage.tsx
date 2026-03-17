import { useEffect, useRef, useCallback, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import styles from './AppPage.module.css'
import { useAuth } from '../hooks/useAuth'
import { useUiStore } from '../store/uiStore'
import { useCartStore } from '../store/cartStore'
import { Sidebar } from '../components/sidebar/Sidebar'
import { ChatArea } from '../components/chat/ChatArea'
import { CartModal } from '../components/cart/CartModal'
import { Toast } from '../components/ui/Toast'
import { useListas } from '../hooks/useListas'
import { Modal } from '../components/ui/Modal'
import { checkHealth, deleteLista, renameLista } from '../lib/api'
import { use3DSCallback } from '../hooks/use3DSCallback'
import { supabase } from '../lib/supabase'

export function AppPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { session, loading } = useAuth()
  const { listas, refetch: refetchListas } = useListas()
  const [pendingDelete, setPendingDelete] = useState<{ id: string; nombre: string } | null>(null)
  const [editingTitle, setEditingTitle] = useState(false)
  const [draftTitle, setDraftTitle] = useState('')
  const titleInputRef = useRef<HTMLInputElement>(null)

  const {
    statusMsg,
    statusError,
    topbarTitle,
    modalListaOpen,
    modalListaData,
    setStatus,
    setListaActual,
    showToast,
    openListaModal,
    closeListaModal,
  } = useUiStore()

  const { cartItems, openCart, setCheckoutStep } = useCartStore()

  const healthIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const comprobarConexion = useCallback(async () => {
    const ok = await checkHealth()
    if (ok) {
      const n = listas.length
      setStatus(n > 0 ? `Conectado · ${n} lista${n !== 1 ? 's' : ''}` : 'Conectado')
    } else {
      setStatus('Sin conexión con el servidor', true)
    }
  }, [listas.length, setStatus])

  useEffect(() => {
    if (!loading && !session) {
      navigate('/login', { replace: true })
    }
  }, [loading, session, navigate])

  useEffect(() => {
    if (!session) return
    comprobarConexion()
    healthIntervalRef.current = setInterval(comprobarConexion, 10000)
    return () => {
      if (healthIntervalRef.current) clearInterval(healthIntervalRef.current)
    }
  }, [session, comprobarConexion])

  // Handle 3DS callback params — polls /checkout/estado until order is confirmed
  use3DSCallback({
    session,
    checkoutOk: searchParams.get('checkout_ok'),
    checkoutKo: searchParams.get('checkout_ko'),
    openCart,
    setCheckoutStep,
    showToast,
    onCleanUrl: () => window.history.replaceState({}, '', '/app'),
  })

  if (loading) return null
  if (!session) return null

  const user = session.user
  const cartCount = cartItems.length

  async function commitTitleRename() {
    const trimmed = draftTitle.trim()
    if (trimmed && modalListaData && trimmed !== modalListaData.nombre) {
      const { data } = await supabase.auth.getSession()
      const token = data.session?.access_token ?? ''
      await renameLista(token, modalListaData.id, trimmed)
      refetchListas()
    }
    setEditingTitle(false)
  }

  function handleTitleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') commitTitleRename()
    if (e.key === 'Escape') setEditingTitle(false)
  }

  // Lista modal content
  const listaItems = Array.isArray(modalListaData?.items)
    ? modalListaData.items
    : (typeof modalListaData?.items === 'string'
      ? JSON.parse(modalListaData.items as unknown as string)
      : [])

  function getEmoji(name: string): string {
    const emojiMap: Record<string, string> = {
      leche: '🥛', pan: '🍞', huevo: '🥚', yogur: '🫙', mantequilla: '🧈', queso: '🧀',
      pollo: '🍗', carne: '🥩', pescado: '🐟', tomate: '🍅', cebolla: '🧅', ajo: '🧄',
      patata: '🥔', zanahoria: '🥕', lechuga: '🥬', arroz: '🍚', pasta: '🍝',
      manzana: '🍎', naranja: '🍊', platano: '🍌', fresa: '🍓', cafe: '☕', agua: '💧',
    }
    const k = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    for (const [key, val] of Object.entries(emojiMap)) {
      if (k.includes(key)) return val
    }
    return '🛒'
  }

  return (
    <div className={styles.app}>
      <Sidebar
        user={user}
        onListaClick={(id, nombre) => setListaActual(id, nombre)}
        onNuevaLista={() => setListaActual(null)}
      />

      <div className={styles.main}>
        <div className={`${styles.statusBar}${statusError ? ' ' + styles.error : ''}`} id="statusBar">
          <div className={styles.statusDot} aria-hidden="true" />
          <span id="statusMsg">{statusMsg}</span>
        </div>

        <div className={styles.topbar}>
          <div className={styles.topbarTitle} id="topbarTitle">{topbarTitle}</div>
          <div className={styles.topbarRight}>
            <button className={styles.btnRefresh} onClick={() => refetchListas()}>
              ↺ Actualizar
            </button>
            <button
              className={styles.cartBtn}
              onClick={openCart}
              aria-label="Ver carrito"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4zM3 6h18M16 10a4 4 0 01-8 0" />
              </svg>
              <span
                id="cartBadge"
                className={`${styles.cartBadge}${cartCount > 0 ? ' ' + styles.show : ''}`}
                aria-hidden="true"
              >
                {cartCount}
              </span>
            </button>
          </div>
        </div>

        <ChatArea
          user={user}
          onListaUpdated={refetchListas}
          onListaNombreChanged={(id, nombre) => setListaActual(id, nombre)}
        />
      </div>

      <CartModal />
      <Toast />

      {/* Delete confirmation modal */}
      {pendingDelete && (
        <Modal
          open={!!pendingDelete}
          onClose={() => setPendingDelete(null)}
          title="Eliminar lista"
          footer={
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', color: 'var(--ink-soft)' }}
                onClick={() => setPendingDelete(null)}
              >
                Cancelar
              </button>
              <button
                style={{ background: 'var(--error)', border: 'none', borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', color: '#fff' }}
                onClick={async () => {
                  const { data } = await supabase.auth.getSession()
                  const token = data.session?.access_token ?? ''
                  await deleteLista(token, pendingDelete.id)
                  setPendingDelete(null)
                  closeListaModal()
                  setListaActual(null)
                  refetchListas()
                }}
              >
                Eliminar
              </button>
            </div>
          }
        >
          <p style={{ fontSize: 14, color: 'var(--ink-soft)', lineHeight: 1.6 }}>
            ¿Eliminar <strong>"{pendingDelete.nombre}"</strong>? Esta acción no se puede deshacer.
          </p>
        </Modal>
      )}

      {/* Lista detail modal */}
      {modalListaOpen && modalListaData && (
        <Modal
          open={modalListaOpen}
          onClose={closeListaModal}
          title={modalListaData.nombre}
          titleNode={
            editingTitle ? (
              <input
                ref={titleInputRef}
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onBlur={commitTitleRename}
                onKeyDown={handleTitleKeyDown}
                autoFocus
                style={{
                  fontSize: 17,
                  fontWeight: 700,
                  color: 'var(--ink)',
                  fontFamily: 'inherit',
                  letterSpacing: '-0.2px',
                  background: 'var(--bg)',
                  border: '1px solid var(--accent)',
                  borderRadius: 8,
                  padding: '2px 8px',
                  outline: 'none',
                  width: '100%',
                  maxWidth: 320,
                }}
              />
            ) : (
              <div
                style={{ fontSize: 17, fontWeight: 700, color: 'var(--ink)', letterSpacing: '-0.2px', cursor: 'text' }}
                onDoubleClick={() => { setDraftTitle(modalListaData.nombre); setEditingTitle(true); setTimeout(() => titleInputRef.current?.select(), 0) }}
                title="Doble clic para renombrar"
              >
                {modalListaData.nombre}
              </div>
            )
          }
          footer={
            <button
              style={{
                background: 'none',
                border: '1px solid #fca5a5',
                color: '#dc2626',
                borderRadius: 10,
                padding: '8px 16px',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: 'inherit',
              }}
              onClick={() => { closeListaModal(); setPendingDelete({ id: modalListaData.id, nombre: modalListaData.nombre }) }}
            >
              Eliminar lista
            </button>
          }
        >
          <div style={{ marginBottom: 10, fontSize: 12, color: 'var(--ink-muted)', display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            📅 {new Date(modalListaData.createdAt).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })}
            {modalListaData.esRecurrente && ` · 🔁 Cada ${modalListaData.frecuenciaDias} días`}
          </div>
          {listaItems.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '32px', color: 'var(--ink-muted)', fontSize: 14 }}>
              Esta lista no tiene productos.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 10 }}>
              {listaItems.map((item: { nombre: string; cantidad: number; unidad?: string; mercadona?: { imagen?: string; nombre?: string } | null }, idx: number) => {
                const imgSrc = item.mercadona?.imagen
                const displayName = item.mercadona?.nombre || item.nombre
                const unitLabel = item.cantidad === 1 ? 'unidad' : 'unidades'
                return (
                  <div key={idx} style={{ background: 'var(--white, #fff)', border: '1px solid var(--border)', borderRadius: 16, overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 1px 4px rgba(0,0,0,0.05)' }}>
                    {/* Image area */}
                    <div style={{ background: 'var(--bg)', width: '100%', aspectRatio: '1', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={displayName}
                          style={{ width: '75%', height: '75%', objectFit: 'contain' }}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none'
                            const sib = e.currentTarget.nextElementSibling as HTMLElement | null
                            if (sib) sib.style.display = 'flex'
                          }}
                        />
                      ) : null}
                      <div style={{ fontSize: 32, display: imgSrc ? 'none' : 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' }} aria-hidden="true">
                        {getEmoji(item.nombre)}
                      </div>
                    </div>
                    {/* Info area */}
                    <div style={{ padding: '8px 10px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--ink)', lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{displayName}</div>
                      <div style={{ display: 'inline-flex', alignSelf: 'flex-start', alignItems: 'center', gap: 3, background: 'var(--accent-light, #f0f0f5)', borderRadius: 100, padding: '2px 8px' }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)' }}>{item.cantidad}</span>
                        <span style={{ fontSize: 10.5, fontWeight: 500, color: 'var(--ink-muted)' }}>{unitLabel}</span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}
