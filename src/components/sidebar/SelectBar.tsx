import styles from './SelectBar.module.css'

interface SelectBarProps {
  allIds: string[]
  seleccionIds: Set<string>
  onToggleAll: (checked: boolean) => void
  onDeleteSelected: () => void
  deleting?: boolean
}

export function SelectBar({
  allIds,
  seleccionIds,
  onToggleAll,
  onDeleteSelected,
  deleting,
}: SelectBarProps) {
  const allSelected = allIds.length > 0 && allIds.every((id) => seleccionIds.has(id))
  const count = seleccionIds.size

  return (
    <div className={styles.selectBar}>
      <label className={styles.selectAllLabel}>
        <input
          type="checkbox"
          checked={allSelected}
          onChange={(e) => onToggleAll(e.target.checked)}
        />
        Seleccionar todo
      </label>
      <button
        className={styles.btnDeleteSel}
        onClick={onDeleteSelected}
        disabled={count === 0 || deleting}
      >
        {deleting ? 'Eliminando…' : `Eliminar${count > 0 ? ` (${count})` : ''}`}
      </button>
    </div>
  )
}
