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

test.describe('App navigation', () => {
  test.beforeEach(async ({ page }) => {
    await setFakeSession(page)
    await page.goto(`${BASE}/app`)
  })

  test('/app renders sidebar with "Mis listas" label', async ({ page }) => {
    await expect(page.getByText('Mis listas')).toBeVisible()
  })

  test('"Seleccionar" and "+ Nueva" buttons are visible next to "Mis listas" label', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Seleccionar' })).toBeVisible()
    await expect(page.getByRole('button', { name: '+ Nueva' })).toBeVisible()
  })

  test('clicking "+ Nueva" resets topbar title to "Nueva compra"', async ({ page }) => {
    // First click a list item if any, then click Nueva
    await page.getByRole('button', { name: '+ Nueva' }).click()
    await expect(page.locator('#topbarTitle')).toHaveText('Nueva compra')
  })

  test('profile link in sidebar footer navigates to /profile', async ({ page }) => {
    const profileLink = page.locator('a[href="/profile"]')
    await expect(profileLink).toBeVisible()
    await profileLink.click()
    await page.waitForURL(`${BASE}/profile`, { timeout: 5000 })
    expect(page.url()).toContain('/profile')
  })

  test('cart button in topbar opens cart modal', async ({ page }) => {
    await page.getByRole('button', { name: 'Ver carrito' }).click()
    await expect(page.locator('#cartOverlay')).toBeVisible()
  })
})
