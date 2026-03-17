import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useUiStore } from '../../store/uiStore'
import { useListas, useDeleteListas } from '../../hooks/useListas'
import { renameLista } from '../../lib/api'
import styles from './Sidebar.module.css'
import { ListaItem } from './ListaItem'
import { SelectBar } from './SelectBar'
import { UserRow } from './UserRow'
import type { User } from '@supabase/supabase-js'

interface SidebarProps {
  user: User
  onListaClick: (listaId: string, nombre: string) => void
  onNuevaLista: () => void
}

export function Sidebar({ user, onListaClick, onNuevaLista }: SidebarProps) {
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)
  const {
    modoSeleccion,
    seleccionIds,
    listaActualId,
    toggleSeleccionMode,
    toggleItemSelection,
    toggleSelectAll,
    clearSelection,
    openListaModal,
  } = useUiStore()

  const { listas, refetch } = useListas()
  const deleteListasMutation = useDeleteListas()

  const sortedListas = [...listas].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  const allIds = sortedListas.map((l) => l.id)
  const nombre = user.user_metadata?.nombre || user.user_metadata?.full_name || undefined

  async function handleLogout() {
    await supabase.auth.signOut()
    window.location.href = '/login'
  }

  function handleListaClick(id: string) {
    if (modoSeleccion) {
      toggleItemSelection(id)
    } else {
      const lista = listas.find((l) => l.id === id)
      if (lista) {
        onListaClick(id, lista.nombre)
        openListaModal(lista)
      }
    }
  }

  async function handleRename(id: string, nombre: string) {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token ?? ''
    await renameLista(token, id, nombre)
    refetch()
  }

  async function handleDeleteSelected() {
    const ids = Array.from(seleccionIds)
    if (ids.length === 0) return
    setConfirmBulkDelete(true)
  }

  async function confirmAndDelete() {
    const ids = Array.from(seleccionIds)
    setConfirmBulkDelete(false)
    await deleteListasMutation.mutateAsync(ids)
    clearSelection()
    toggleSeleccionMode()
  }

  return (
    <div className={styles.sidebar}>
      <div className={styles.header}>
        <Link to="/app" className={styles.logo}>
          <div className={styles.logoIcon} aria-hidden="true">🧺</div>
          Cesta AI
        </Link>
      </div>

      <div className={styles.section}>
        <span className={styles.sectionLabel}>Mis listas</span>
        <div className={styles.sectionActions}>
          <button
            id="btnSelectMode"
            className={styles.btnSelect}
            onClick={toggleSeleccionMode}
          >
            {modoSeleccion ? 'Cancelar' : 'Seleccionar'}
          </button>
          <button className={styles.btnNew} id="btnNew" onClick={onNuevaLista}>
            + Nueva
          </button>
        </div>
      </div>

      {modoSeleccion && (
        <SelectBar
          allIds={allIds}
          seleccionIds={seleccionIds}
          onToggleAll={(checked) => {
            if (checked) {
              toggleSelectAll(allIds)
            } else {
              clearSelection()
            }
          }}
          onDeleteSelected={handleDeleteSelected}
          deleting={deleteListasMutation.isPending}
        />
      )}

      <div className={styles.listasList} id="listasList">
        {listas.length === 0 ? (
          <div className={styles.emptyListas}>
            Sin listas aún.<br />¡Crea tu primera!
          </div>
        ) : (
          sortedListas.map((lista) => (
            <ListaItem
              key={lista.id}
              lista={lista}
              isActive={lista.id === listaActualId}
              isSelected={seleccionIds.has(lista.id)}
              modoSeleccion={modoSeleccion}
              onClick={() => handleListaClick(lista.id)}
              onRename={handleRename}
            />
          ))
        )}
      </div>

      <div className={styles.footer}>
        <UserRow
          email={user.email ?? ''}
          nombre={nombre}
          onLogout={handleLogout}
        />
      </div>

      {confirmBulkDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar eliminación"
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
          onClick={(e) => { if (e.target === e.currentTarget) setConfirmBulkDelete(false) }}
        >
          <div style={{ background: 'var(--white)', borderRadius: 16, padding: 24, maxWidth: 340, width: '100%', boxShadow: 'var(--shadow-lg)' }}>
            <p style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink)', marginBottom: 8 }}>¿Eliminar {seleccionIds.size} lista{seleccionIds.size !== 1 ? 's' : ''}?</p>
            <p style={{ fontSize: 13, color: 'var(--ink-soft)', marginBottom: 20, lineHeight: 1.5 }}>Esta acción no se puede deshacer.</p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', color: 'var(--ink-soft)' }}
                onClick={() => setConfirmBulkDelete(false)}
              >Cancelar</button>
              <button
                style={{ background: 'var(--error)', border: 'none', borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', color: '#fff' }}
                onClick={confirmAndDelete}
              >Eliminar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
