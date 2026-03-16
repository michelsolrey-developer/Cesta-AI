import { test, expect, type Page } from '@playwright/test'

// ─────────────────────────────────────────────
// Helpers (mirrors pattern from profile.e2e.spec.ts)
// ─────────────────────────────────────────────

const BASE = 'http://localhost:3000'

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
    user_metadata: {},
    app_metadata: { provider: 'email', providers: ['email'] },
  },
}

const FAKE_LISTA = {
  id: 'lista-test-1',
  nombre: 'Lista Semana',
  items: [{ nombre: 'Leche', cantidad: 2, emoji: '🥛' }],
  esRecurrente: false,
  activa: true,
  createdAt: '2026-03-16T10:00:00Z',
}

async function setFakeSession(page: Page) {
  await page.addInitScript((session) => {
    localStorage.setItem('sb-dkhgtxtdrbdzxgzthmdl-auth-token', JSON.stringify(session))
  }, FAKE_SESSION)

  await page.route('https://dkhgtxtdrbdzxgzthmdl.supabase.co/auth/**', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(FAKE_SESSION) })
  )

  await page.route(`${BASE}/api/usuarios/perfil`, route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'test-user-id',
        email: 'test@cesta.ai',
        codigo_postal: '28001',
        supermercado_pref: 'mercadona',
        tieneCredenciales: false,
      }),
    })
  )

  await page.route(`${BASE}/api/compras`, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  )

  await page.route(`${BASE}/api/mercadona/sesion`, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ activa: false }) })
  )
}

// ─────────────────────────────────────────────
// Delete list — UI flow
// ─────────────────────────────────────────────

test.describe('Delete lista — UI', () => {
  test('delete button is visible when a list modal is open', async ({ page }) => {
    await setFakeSession(page)

    // Stub GET /api/listas with one list
    await page.route(`${BASE}/api/listas`, route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([FAKE_LISTA]),
      })
    )

    await page.goto(`${BASE}/app.html`)

    // Click the list item in the sidebar to open the modal
    await page.locator('.lista-item').first().click()

    // Delete button must be visible in the modal footer
    await expect(page.locator('#btnDeleteLista')).toBeVisible()
  })

  test('delete removes the list from the sidebar after confirmation', async ({ page }) => {
    await setFakeSession(page)

    let listasRemaining = [FAKE_LISTA]

    // GET /api/listas — returns remaining list each time it's called
    await page.route(`${BASE}/api/listas`, route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(listasRemaining),
      })
    )

    // DELETE /api/listas/:id — succeeds and empties the list
    await page.route(`${BASE}/api/listas/${FAKE_LISTA.id}`, route => {
      if (route.request().method() === 'DELETE') {
        listasRemaining = []
        route.fulfill({ status: 204, body: '' })
      } else {
        route.continue()
      }
    })

    await page.goto(`${BASE}/app.html`)

    // Open modal
    await page.locator('.lista-item').first().click()
    await expect(page.locator('#modalOverlay')).toHaveClass(/show/)

    // Accept the browser confirm dialog
    page.once('dialog', dialog => dialog.accept())

    // Click Eliminar lista
    await page.locator('#btnDeleteLista').click()

    // Modal should close
    await expect(page.locator('#modalOverlay')).not.toHaveClass(/show/)

    // Sidebar should show the empty state
    await expect(page.locator('#listasList')).toContainText('Sin listas')
  })

  test('topbar title resets to "Nueva compra" after deletion', async ({ page }) => {
    await setFakeSession(page)

    let listasRemaining = [FAKE_LISTA]

    await page.route(`${BASE}/api/listas`, route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(listasRemaining),
      })
    )

    await page.route(`${BASE}/api/listas/${FAKE_LISTA.id}`, route => {
      if (route.request().method() === 'DELETE') {
        listasRemaining = []
        route.fulfill({ status: 204, body: '' })
      } else {
        route.continue()
      }
    })

    await page.goto(`${BASE}/app.html`)

    // Open modal (sets topbar title to lista name)
    await page.locator('.lista-item').first().click()
    await expect(page.locator('#topbarTitle')).toHaveText(FAKE_LISTA.nombre)

    page.once('dialog', dialog => dialog.accept())
    await page.locator('#btnDeleteLista').click()

    // Title reverts
    await expect(page.locator('#topbarTitle')).toHaveText('Nueva compra')
  })

  test('cancelling the confirm dialog keeps the list intact', async ({ page }) => {
    await setFakeSession(page)

    const deleteCalled = { value: false }

    await page.route(`${BASE}/api/listas`, route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([FAKE_LISTA]),
      })
    )

    await page.route(`${BASE}/api/listas/${FAKE_LISTA.id}`, route => {
      if (route.request().method() === 'DELETE') {
        deleteCalled.value = true
        route.fulfill({ status: 204, body: '' })
      } else {
        route.continue()
      }
    })

    await page.goto(`${BASE}/app.html`)

    await page.locator('.lista-item').first().click()

    // Dismiss the confirm dialog
    page.once('dialog', dialog => dialog.dismiss())
    await page.locator('#btnDeleteLista').click()

    // Modal should still be open
    await expect(page.locator('#modalOverlay')).toHaveClass(/show/)

    // DELETE was never called
    expect(deleteCalled.value).toBe(false)
  })

  test('shows error status when DELETE returns 404', async ({ page }) => {
    await setFakeSession(page)

    await page.route(`${BASE}/api/listas`, route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([FAKE_LISTA]),
      })
    )

    await page.route(`${BASE}/api/listas/${FAKE_LISTA.id}`, route => {
      if (route.request().method() === 'DELETE') {
        route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'Lista no encontrada' }) })
      } else {
        route.continue()
      }
    })

    await page.goto(`${BASE}/app.html`)

    await page.locator('.lista-item').first().click()

    page.once('dialog', dialog => dialog.accept())
    await page.locator('#btnDeleteLista').click()

    // Error status bar should appear
    await expect(page.locator('#statusBar')).toBeVisible()
    await expect(page.locator('#statusBar')).toContainText('Error')
  })
})
