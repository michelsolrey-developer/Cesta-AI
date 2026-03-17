import { test, expect, type Page } from '@playwright/test'

const BASE = 'http://localhost:5173'

const FAKE_SESSION = {
  access_token: 'test-token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: 9999999999,
  refresh_token: 'test-refresh',
  user: {
    id: 'test-user-id',
    aud: 'authenticated',
    role: 'authenticated',
    email: 'test@cesta.ai',
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
    user_metadata: { nombre: 'Test User', codigo_postal: '28001' },
    app_metadata: { provider: 'email', providers: ['email'] },
  },
}

async function setFakeSession(page: Page) {
  await page.addInitScript((session) => {
    localStorage.setItem('sb-dkhgtxtdrbdzxgzthmdl-auth-token', JSON.stringify(session))
  }, FAKE_SESSION)

  await page.route('https://dkhgtxtdrbdzxgzthmdl.supabase.co/auth/**', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(FAKE_SESSION) })
  )
  await page.route(`${BASE}/api/listas`, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  )
  await page.route(`${BASE}/api/usuarios/perfil`, route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ id: 'test-user-id', email: 'test@cesta.ai', codigo_postal: '28001', supermercado_pref: 'mercadona', tieneCredenciales: false }),
    })
  )
  await page.route(`${BASE}/api/compras`, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  )
  await page.route(`${BASE}/health`, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
  )
}

test.describe('Auth guard', () => {
  test('unauthenticated user visiting /app is redirected to /login', async ({ page }) => {
    await page.goto(`${BASE}/app`)
    await page.waitForURL(`${BASE}/login`, { timeout: 5000 })
    expect(page.url()).toContain('/login')
  })

  test('unauthenticated user visiting /profile is redirected to /login', async ({ page }) => {
    await page.goto(`${BASE}/profile`)
    await page.waitForURL(`${BASE}/login`, { timeout: 5000 })
    expect(page.url()).toContain('/login')
  })
})

test.describe('Login page', () => {
  test('renders tabs "Entrar" and "Crear cuenta"', async ({ page }) => {
    await page.goto(`${BASE}/login`)
    await expect(page.getByRole('tab', { name: 'Entrar' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Crear cuenta' })).toBeVisible()
  })

  test('clicking "Crear cuenta" shows the register form', async ({ page }) => {
    await page.goto(`${BASE}/login`)
    await page.getByRole('tab', { name: 'Crear cuenta' }).click()
    await expect(page.locator('#regEmail')).toBeVisible()
    await expect(page.locator('#regPassword')).toBeVisible()
  })

  test('password field is present on login form', async ({ page }) => {
    await page.goto(`${BASE}/login`)
    await expect(page.locator('#loginPassword')).toBeVisible()
  })
})
