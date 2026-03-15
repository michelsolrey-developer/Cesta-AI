import { test, expect, type Page } from '@playwright/test'

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

const BASE = 'http://localhost:3000'

const FAKE_SESSION = {
  access_token: 'test-token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: 9999999999, // year 2286 — never expires in tests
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

/** Mock Supabase session so tests bypass real auth without network calls */
async function setFakeSession(page: Page) {
  // Supabase JS v2 stores a flat Session object (not wrapped in currentSession)
  await page.addInitScript((session) => {
    localStorage.setItem('sb-dkhgtxtdrbdzxgzthmdl-auth-token', JSON.stringify(session))
  }, FAKE_SESSION)

  // Intercept Supabase API calls so the fake token is never validated remotely
  await page.route('https://dkhgtxtdrbdzxgzthmdl.supabase.co/auth/**', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(FAKE_SESSION) })
  )

  // Stub backend profile APIs so the page renders without a real DB
  await page.route(`${BASE}/api/usuarios/perfil`, route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'test-user-id',
        email: 'test@cesta.ai',
        codigo_postal: '28001',
        supermercado_pref: 'mercadona',
        tieneCredenciales: true,
      }),
    })
  )
  await page.route(`${BASE}/api/listas`, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  )
  await page.route(`${BASE}/api/compras`, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  )
}

// ─────────────────────────────────────────────
// Auth guard
// ─────────────────────────────────────────────

test.describe('Auth guard', () => {
  test('redirects unauthenticated user to login', async ({ page }) => {
    await page.goto(`${BASE}/profile.html`)
    await page.waitForURL(`${BASE}/login.html`, { timeout: 5000 })
    expect(page.url()).toContain('/login.html')
  })
})

// ─────────────────────────────────────────────
// Profile page structure
// ─────────────────────────────────────────────

test.describe('Profile page structure', () => {
  test.beforeEach(async ({ page }) => {
    await setFakeSession(page)
    await page.goto(`${BASE}/profile.html`)
  })

  test('renders all 6 sections', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Datos personales' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Credenciales del supermercado' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Seguridad' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Listas guardadas' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Historial de compras' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Sesión' })).toBeVisible()
  })

  test('shows back button linking to /app.html', async ({ page }) => {
    const backBtn = page.getByRole('link', { name: /volver/i })
    await expect(backBtn).toBeVisible()
    await expect(backBtn).toHaveAttribute('href', '/app.html')
  })

  test('Mercadona card is visible with email and password fields', async ({ page }) => {
    await expect(page.getByLabel('Email de Mercadona')).toBeVisible()
    await expect(page.getByLabel('Contraseña de Mercadona')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Guardar credenciales' })).toBeVisible()
  })

  test('Carrefour and Lidl show Próximamente badge', async ({ page }) => {
    const badges = page.locator('.super-status.soon')
    await expect(badges).toHaveCount(2)
  })

  test('password section has new and confirm fields', async ({ page }) => {
    await expect(page.getByLabel('Nueva contraseña')).toBeVisible()
    await expect(page.getByLabel('Confirmar contraseña')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Cambiar contraseña' })).toBeVisible()
  })

  test('supermercado select includes Mercadona as first option', async ({ page }) => {
    const select = page.locator('#fieldSuper')
    await expect(select).toBeVisible()
    const firstOption = select.locator('option').first()
    await expect(firstOption).toHaveText('Mercadona')
    await expect(firstOption).toHaveAttribute('value', 'mercadona')
  })

  test('shows cerrar sesión button', async ({ page }) => {
    await expect(page.getByRole('button', { name: /cerrar sesión/i })).toBeVisible()
  })
})

// ─────────────────────────────────────────────
// Datos personales form
// ─────────────────────────────────────────────

test.describe('Datos personales form', () => {
  test.beforeEach(async ({ page }) => {
    await setFakeSession(page)
    await page.goto(`${BASE}/profile.html`)
  })

  test('email hint appears when email is changed', async ({ page }) => {
    const emailInput = page.locator('#fieldEmail')
    const hint = page.locator('#emailHint')
    await expect(hint).toBeHidden()
    await emailInput.fill('nuevo@email.com')
    await expect(hint).toBeVisible()
  })

  test('email hint hides when reverted to original', async ({ page }) => {
    const emailInput = page.locator('#fieldEmail')
    const originalEmail = await emailInput.inputValue()
    await emailInput.fill('otro@email.com')
    await emailInput.fill(originalEmail)
    await expect(page.locator('#emailHint')).toBeHidden()
  })

  test('postal code field only accepts up to 5 characters', async ({ page }) => {
    const postalInput = page.locator('#fieldPostal')
    await postalInput.fill('123456789')
    const value = await postalInput.inputValue()
    expect(value.length).toBeLessThanOrEqual(5)
  })
})

// ─────────────────────────────────────────────
// Seguridad — password validation (client-side)
// ─────────────────────────────────────────────

test.describe('Seguridad form validation', () => {
  test.beforeEach(async ({ page }) => {
    await setFakeSession(page)
    await page.goto(`${BASE}/profile.html`)
  })

  test('shows error when new password is empty', async ({ page }) => {
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click()
    await expect(page.locator('#feedbackPass')).toContainText('contraseña')
  })

  test('shows error when passwords do not match', async ({ page }) => {
    await page.locator('#fieldNewPass').fill('password1')
    await page.locator('#fieldConfirmPass').fill('password2')
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click()
    await expect(page.locator('#feedbackPass')).toContainText('no coinciden')
  })

  test('shows error when password is shorter than 6 chars', async ({ page }) => {
    await page.locator('#fieldNewPass').fill('abc')
    await page.locator('#fieldConfirmPass').fill('abc')
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click()
    await expect(page.locator('#feedbackPass')).toContainText('6 caracteres')
  })
})

// ─────────────────────────────────────────────
// Navigation — sidebar link in app.html
// ─────────────────────────────────────────────

test.describe('Navigation from app.html', () => {
  test('sidebar profile link navigates to profile.html', async ({ page }) => {
    await setFakeSession(page)
    await page.goto(`${BASE}/app.html`)
    const profileLink = page.locator('a[href="/profile.html"]')
    await expect(profileLink).toBeVisible()
    await profileLink.click()
    await page.waitForURL(`${BASE}/profile.html`)
    expect(page.url()).toContain('/profile.html')
  })
})
