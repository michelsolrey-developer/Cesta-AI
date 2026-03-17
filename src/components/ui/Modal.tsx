import React, { useEffect, useRef } from 'react'
import styles from './Modal.module.css'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  titleNode?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
  'aria-label'?: string
}

export function Modal({ open, onClose, title, titleNode, children, footer, 'aria-label': ariaLabel }: ModalProps) {
  const overlayRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && open) onClose()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  function handleOverlayClick(e: React.MouseEvent<HTMLDivElement>) {
    if (e.target === overlayRef.current) onClose()
  }

  return (
    <div
      ref={overlayRef}
      className={`${styles.overlay}${open ? ' ' + styles.show : ''}`}
      onClick={handleOverlayClick}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel || title}
    >
      <div className={styles.modal}>
        <div className={styles.header}>
          {titleNode ?? <div className={styles.title}>{title}</div>}
          <button className={styles.closeBtn} aria-label="Cerrar" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className={styles.body}>{children}</div>
        {footer && <div className={styles.footer}>{footer}</div>}
      </div>
    </div>
  )
}
