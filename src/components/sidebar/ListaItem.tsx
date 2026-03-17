import { useState, useRef } from 'react'
import styles from './ListaItem.module.css'
import type { Lista } from '../../types'

interface ListaItemProps {
  lista: Lista
  isActive: boolean
  isSelected: boolean
  modoSeleccion: boolean
  onClick: () => void
  onRename?: (id: string, newName: string) => void
}

export function ListaItem({ lista, isActive, isSelected, modoSeleccion, onClick, onRename }: ListaItemProps) {
  const [editing, setEditing] = useState(false)
  const [draftName, setDraftName] = useState(lista.nombre)
  const inputRef = useRef<HTMLInputElement>(null)

  const items = Array.isArray(lista.items) ? lista.items : []

  const d = new Date(lista.createdAt)
  const datePart = d.toLocaleDateString('es', { day: 'numeric', month: 'short' })
  const timePart = d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })
  const meta = `${datePart} · ${timePart}`

  const classNames = [
    styles.listaItem,
    isActive && !modoSeleccion ? styles.active : '',
    isSelected ? styles.selected : '',
  ]
    .filter(Boolean)
    .join(' ')

  function startEditing(e: React.MouseEvent) {
    if (modoSeleccion) return
    e.stopPropagation()
    setDraftName(lista.nombre)
    setEditing(true)
    setTimeout(() => inputRef.current?.select(), 0)
  }

  function commitRename() {
    const trimmed = draftName.trim()
    if (trimmed && trimmed !== lista.nombre) {
      onRename?.(lista.id, trimmed)
    }
    setEditing(false)
  }

  function cancelRename() {
    setDraftName(lista.nombre)
    setEditing(false)
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') { e.preventDefault(); commitRename() }
    if (e.key === 'Escape') cancelRename()
  }

  return (
    <button
      className={classNames}
      data-id={lista.id}
      onClick={(e) => { if (editing) { e.stopPropagation(); return } onClick() }}
      type="button"
    >
      <div className={styles.chk} aria-hidden="true">
        ✓
      </div>
      <div className={styles.icon} aria-hidden="true">
        🧺
      </div>
      <div className={styles.infoRow}>
        <div className={styles.info}>
          {editing ? (
            <input
              ref={inputRef}
              className={styles.renameInput}
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={cancelRename}
              onKeyDown={handleKeyDown}
              onClick={(e) => e.stopPropagation()}
              autoFocus
            />
          ) : (
            <div className={styles.name} onDoubleClick={startEditing}>{lista.nombre}</div>
          )}
          <div className={styles.meta}>{meta}</div>
        </div>
        {!modoSeleccion && !editing && (
          <div
            className={styles.renameBtn}
            role="button"
            aria-label="Renombrar lista"
            onClick={startEditing}
            tabIndex={-1}
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M11.5 2.5l2 2L5 13H3v-2L11.5 2.5z" />
            </svg>
          </div>
        )}
      </div>
      {items.length > 0 && (
        <div className={styles.count} aria-label={`${items.length} productos`}>
          {items.length}
        </div>
      )}
    </button>
  )
}
