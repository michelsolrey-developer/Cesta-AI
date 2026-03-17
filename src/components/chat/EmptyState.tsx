import styles from './EmptyState.module.css'

interface EmptyStateProps {
  onExample: (text: string) => void
}

export function EmptyState({ onExample }: EmptyStateProps) {
  const examples = [
    { emoji: '🥛', label: 'Básicos del desayuno', text: 'Leche entera, pan de molde y una docena de huevos' },
    { emoji: '🥘', label: 'Paella para 6', text: 'Ingredientes para paella valenciana para 6 personas' },
    { emoji: '🛒', label: 'Compra semanal', text: 'Compra semanal para 4 personas: frutas, verduras y proteína' },
    { emoji: '🍊', label: 'Desayunos', text: 'Yogures, cereales y zumo de naranja para el desayuno' },
  ]

  return (
    <div className={styles.emptyState}>
      <div className={styles.orb} aria-hidden="true" />
      <h2 className={styles.title}>¿Qué necesitas hoy?</h2>
      <p className={styles.sub}>
        Escribe en lenguaje natural lo que quieres comprar. El agente con IA lo interpreta automáticamente.
      </p>
      <div className={styles.examples}>
        {examples.map((ex) => (
          <button
            key={ex.text}
            className={styles.example}
            onClick={() => onExample(ex.text)}
          >
            {ex.emoji} {ex.label}
          </button>
        ))}
      </div>
    </div>
  )
}
