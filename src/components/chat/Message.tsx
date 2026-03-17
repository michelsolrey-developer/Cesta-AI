import styles from './Message.module.css'

interface MessageProps {
  tipo: 'user' | 'bot'
  html: string
  time: string
  userInitial: string
}

export function Message({ tipo, html, time, userInitial }: MessageProps) {
  return (
    <div className={`${styles.msg} ${tipo === 'user' ? styles.user : styles.bot}`}>
      <div className={styles.avatar} aria-hidden="true">
        {tipo === 'user' ? userInitial : ''}
      </div>
      <div className={styles.content}>
        <div
          className={styles.bubble}
          dangerouslySetInnerHTML={{ __html: html }}
        />
        <div className={styles.time}>{time}</div>
      </div>
    </div>
  )
}
