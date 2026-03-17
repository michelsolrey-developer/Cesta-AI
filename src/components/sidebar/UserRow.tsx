import { Link } from 'react-router-dom'
import styles from './UserRow.module.css'

interface UserRowProps {
  email: string
  nombre?: string
  onLogout: () => void
}

export function UserRow({ email, nombre, onLogout }: UserRowProps) {
  const displayName = nombre || email.split('@')[0]
  const initial = displayName[0]?.toUpperCase() ?? '?'

  return (
    <div className={styles.userRow}>
      <Link to="/profile" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', flex: 1, minWidth: 0 }} aria-label="Ver mi perfil">
        <div className={styles.avatar} aria-hidden="true">{initial}</div>
        <div className={styles.info}>
          <div className={styles.name}>{displayName}</div>
          <div className={styles.plan}>✦ Plan Pro</div>
        </div>
      </Link>
      <button className={styles.btnLogout} onClick={onLogout}>
        Salir
      </button>
    </div>
  )
}
