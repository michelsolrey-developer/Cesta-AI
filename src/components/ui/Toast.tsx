import { useEffect } from 'react'
import styles from './Toast.module.css'
import { useUiStore } from '../../store/uiStore'
import type { ToastType } from '../../store/uiStore'

const DURATION_MS = 4000

function Icon({ type }: { type: ToastType }) {
  if (type === 'success') {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="1.5" />
        <path d="M6.5 10.5l2.5 2 4-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  if (type === 'error') {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="1.5" />
        <path d="M7 7l6 6M13 7l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    )
  }
  if (type === 'info') {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10 9v5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="10" cy="6.5" r="0.75" fill="currentColor" />
      </svg>
    )
  }
  return null
}

export function Toast() {
  const { toastMsg, toastType, toastVisible, hideToast } = useUiStore()

  useEffect(() => {
    if (!toastVisible) return
    const t = setTimeout(hideToast, DURATION_MS)
    return () => clearTimeout(t)
  }, [toastVisible, toastMsg, hideToast])

  return (
    <div
      className={`${styles.toast} ${styles[toastType]} ${toastVisible ? styles.show : ''}`}
      role={toastType === 'error' ? 'alert' : 'status'}
      aria-live={toastType === 'error' ? 'assertive' : 'polite'}
    >
      <span className={styles.icon}>
        <Icon type={toastType} />
      </span>

      <span className={styles.text}>{toastMsg}</span>

      <button
        className={styles.closeBtn}
        onClick={hideToast}
        aria-label="Cerrar notificación"
      >
        <svg viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>

      {/* key forces re-mount so progress animation restarts on each new toast */}
      {toastVisible && <div className={styles.progress} key={toastMsg} />}
    </div>
  )
}
