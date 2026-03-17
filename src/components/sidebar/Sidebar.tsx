import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useUiStore } from '../../store/uiStore'
import { useListas, useDeleteListas } from '../../hooks/useListas'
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

  const { listas } = useListas()
  const deleteListasMutation = useDeleteListas()

  const allIds = listas.map((l) => l.id)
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

  async function handleDeleteSelected() {
    const ids = Array.from(seleccionIds)
    if (ids.length === 0) return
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
          listas.map((lista) => (
            <ListaItem
              key={lista.id}
              lista={lista}
              isActive={lista.id === listaActualId}
              isSelected={seleccionIds.has(lista.id)}
              modoSeleccion={modoSeleccion}
              onClick={() => handleListaClick(lista.id)}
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
    </div>
  )
}
