import styles from './Spinner.module.css'

interface SpinnerProps {
  dark?: boolean
}

export function Spinner({ dark }: SpinnerProps) {
  return (
    <span
      className={`${styles.spinner}${dark ? ' ' + styles.spinnerDark : ''}`}
      aria-hidden="true"
    />
  )
}
