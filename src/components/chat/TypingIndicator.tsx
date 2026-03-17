import styles from './TypingIndicator.module.css'

export function TypingIndicator() {
  return (
    <div className={styles.row} aria-label="El agente está escribiendo" aria-live="polite">
      <div className={styles.avatar} aria-hidden="true" />
      <div className={styles.inline}>
        <span className={styles.spinner} aria-hidden="true" />
        <span className={styles.status}>Analizando tu pedido…</span>
      </div>
    </div>
  )
}
