import { useEffect } from 'react'
import styles from './Toast.module.css'
import { useUiStore } from '../../store/uiStore'

export function Toast() {
  const { toastMsg, toastVisible, hideToast } = useUiStore()

  useEffect(() => {
    if (toastVisible) {
      const timer = setTimeout(() => hideToast(), 3000)
      return () => clearTimeout(timer)
    }
  }, [toastVisible, toastMsg, hideToast])

  return (
    <div
      className={`${styles.toast}${toastVisible ? ' ' + styles.show : ''}`}
      role="status"
      aria-live="polite"
    >
      {toastMsg}
    </div>
  )
}
