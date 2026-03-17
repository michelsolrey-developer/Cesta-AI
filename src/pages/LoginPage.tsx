import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import styles from './LoginPage.module.css'
import { supabase } from '../lib/supabase'
import { Spinner } from '../components/ui/Spinner'

const GOOGLE_SVG = (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.2l6.7-6.7C35.8 2.5 30.2 0 24 0 14.8 0 6.9 5.4 3 13.3l7.8 6C12.7 13.5 17.9 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.9 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h12.9c-.6 3-2.3 5.5-4.9 7.2l7.6 5.9c4.4-4.1 7.3-10.1 7.3-17.1z" />
    <path fill="#FBBC05" d="M10.8 28.7A14.6 14.6 0 0 1 9.5 24c0-1.6.3-3.2.7-4.7l-7.8-6A23.9 23.9 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l8.2-6.1z" />
    <path fill="#34A853" d="M24 48c6.2 0 11.4-2 15.2-5.5l-7.6-5.9c-2 1.4-4.6 2.2-7.6 2.2-6.1 0-11.3-4.1-13.2-9.6l-8.2 6.1C6.9 42.6 14.8 48 24 48z" />
  </svg>
)

type Tab = 'login' | 'register'

export function LoginPage() {
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>('login')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [emailConfirm, setEmailConfirm] = useState('')

  // Login form
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')

  // Register form
  const [regNombre, setRegNombre] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regPassword, setRegPassword] = useState('')
  const [regPostal, setRegPostal] = useState('')

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate('/app', { replace: true })
    })
  }, [navigate])

  function switchTab(t: Tab) {
    setTab(t)
    setError('')
    setEmailConfirm('')
  }

  async function handleLogin() {
    setError('')
    if (!loginEmail || !loginPassword) {
      setError('Completa todos los campos')
      return
    }
    setLoading(true)
    const { error: err } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password: loginPassword,
    })
    setLoading(false)
    if (err) {
      setError(
        err.message === 'Invalid login credentials'
          ? 'Email o contraseña incorrectos'
          : err.message
      )
      return
    }
    navigate('/app', { replace: true })
  }

  async function handleRegister() {
    setError('')
    if (!regEmail || !regPassword) {
      setError('Email y contraseña son obligatorios')
      return
    }
    if (regPassword.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres')
      return
    }
    setLoading(true)
    const { data, error: err } = await supabase.auth.signUp({
      email: regEmail,
      password: regPassword,
      options: { data: { nombre: regNombre, postal_code: regPostal } },
    })
    if (err) {
      setLoading(false)
      setError(err.message)
      return
    }
    if (data.user) {
      try {
        await supabase.from('users').insert({
          id: data.user.id,
          email: regEmail,
          codigo_postal: regPostal,
        })
      } catch {
        // ignore
      }
    }
    setLoading(false)
    if (data.user && !data.session) {
      setEmailConfirm(regEmail)
    } else {
      navigate('/app', { replace: true })
    }
  }

  async function handleGoogleLogin() {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + '/app' },
    })
  }

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.logo}>
          <div className={styles.logoIcon} aria-hidden="true">🧺</div>
          <span className={styles.logoName}>Cesta AI</span>
        </div>

        <div className={styles.tabs} role="tablist">
          <button
            className={`${styles.tab}${tab === 'login' ? ' ' + styles.active : ''}`}
            id="tabLogin"
            role="tab"
            aria-selected={tab === 'login'}
            aria-controls="formLogin"
            onClick={() => switchTab('login')}
          >
            Entrar
          </button>
          <button
            className={`${styles.tab}${tab === 'register' ? ' ' + styles.active : ''}`}
            id="tabRegister"
            role="tab"
            aria-selected={tab === 'register'}
            aria-controls="formRegister"
            onClick={() => switchTab('register')}
          >
            Crear cuenta
          </button>
        </div>

        {error && (
          <div className={styles.errorMsg} role="alert" aria-live="assertive">
            {error}
          </div>
        )}

        {tab === 'login' && (
          <div id="formLogin" role="tabpanel" aria-labelledby="tabLogin">
            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="loginEmail">Email</label>
              <input
                className={styles.input}
                type="email"
                id="loginEmail"
                placeholder="tu@email.com"
                autoComplete="email"
                spellCheck={false}
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
              />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="loginPassword">Contraseña</label>
              <input
                className={styles.input}
                type="password"
                id="loginPassword"
                placeholder="••••••••"
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleLogin() }}
              />
            </div>
            <button className={styles.btn} id="btnLogin" onClick={handleLogin} disabled={loading}>
              {loading ? <><Spinner />Un momento…</> : 'Entrar'}
            </button>
            <div className={styles.divider} aria-hidden="true">o</div>
            <button className={styles.btnGoogle} id="btnGoogleLogin" onClick={handleGoogleLogin}>
              {GOOGLE_SVG}
              Continuar con Google
            </button>
          </div>
        )}

        {tab === 'register' && (
          <div id="formRegister" role="tabpanel" aria-labelledby="tabRegister">
            {emailConfirm ? (
              <div className={styles.emailConfirm}>
                <div className={styles.emailConfirmIcon}>📬</div>
                <p className={styles.emailConfirmTitle}>Revisa tu email</p>
                <p className={styles.emailConfirmText}>
                  Te enviamos un enlace a <strong>{emailConfirm}</strong>
                </p>
              </div>
            ) : (
              <>
                <div className={styles.formGroup}>
                  <label className={styles.label} htmlFor="regNombre">Nombre</label>
                  <input
                    className={styles.input}
                    type="text"
                    id="regNombre"
                    placeholder="Tu nombre"
                    autoComplete="name"
                    value={regNombre}
                    onChange={(e) => setRegNombre(e.target.value)}
                  />
                </div>
                <div className={styles.formGroup}>
                  <label className={styles.label} htmlFor="regEmail">Email</label>
                  <input
                    className={styles.input}
                    type="email"
                    id="regEmail"
                    placeholder="tu@email.com"
                    autoComplete="email"
                    spellCheck={false}
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                  />
                </div>
                <div className={styles.formGroup}>
                  <label className={styles.label} htmlFor="regPassword">Contraseña</label>
                  <input
                    className={styles.input}
                    type="password"
                    id="regPassword"
                    placeholder="Mínimo 6 caracteres"
                    autoComplete="new-password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                  />
                </div>
                <div className={styles.formGroup}>
                  <label className={styles.label} htmlFor="regPostal">Código postal</label>
                  <input
                    className={styles.input}
                    type="text"
                    id="regPostal"
                    placeholder="28001"
                    maxLength={5}
                    autoComplete="postal-code"
                    inputMode="numeric"
                    value={regPostal}
                    onChange={(e) => setRegPostal(e.target.value)}
                  />
                </div>
                <button className={styles.btn} id="btnRegister" onClick={handleRegister} disabled={loading}>
                  {loading ? <><Spinner />Creando cuenta…</> : 'Crear cuenta gratis'}
                </button>
                <div className={styles.divider} aria-hidden="true">o</div>
                <button className={styles.btnGoogle} id="btnGoogleRegister" onClick={handleGoogleLogin}>
                  {GOOGLE_SVG}
                  Continuar con Google
                </button>
              </>
            )}
          </div>
        )}

        <p className={styles.footerNote}>
          Al continuar aceptas los <a href="/terms">términos de uso</a>
          <br />y la <a href="/privacy">política de privacidad</a> de Cesta AI.
        </p>
      </div>
    </div>
  )
}
