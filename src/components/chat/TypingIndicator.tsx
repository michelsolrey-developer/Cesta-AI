import styles from './TypingIndicator.module.css'

export function TypingIndicator() {
  return (
    <div className={`${styles.msg} ${styles.bot}`}>
      <div className={styles.avatar} aria-hidden="true" />
      <div className={styles.content}>
        <div className={styles.bubble}>
          <div className={styles.typing} aria-label="El agente está escribiendo">
            <div className={styles.dot} />
            <div className={styles.dot} />
            <div className={styles.dot} />
            <span className={styles.status}>Analizando tu pedido…</span>
          </div>
        </div>
      </div>
    </div>
  )
}
