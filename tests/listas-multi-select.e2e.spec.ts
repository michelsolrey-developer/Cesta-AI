import { test, expect, type Page } from '@playwright/test'

// ─────────────────────────────────────────────
// Helpers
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

const LISTAS = [
  { id: 'lista-1', nombre: 'Semana 1', items: [{ nombre: 'Leche', cantidad: 1 }], esRecurrente: false, activa: true, createdAt: '2026-03-10T10:00:00Z' },
  { id: 'lista-2', nombre: 'Semana 2', items: [], esRecurrente: false, activa: true, createdAt: '2026-03-12T10:00:00Z' },
  { id: 'lista-3', nombre: 'Semana 3', items: [{ nombre: 'Pan', cantidad: 2 }], esRecurrente: false, activa: true, createdAt: '2026-03-14T10:00:00Z' },
]

async function setup(page: Page, listas = LISTAS) {
  await page.addInitScript((session) => {
    localStorage.setItem('sb-dkhgtxtdrbdzxgzthmdl-auth-token', JSON.stringify(session))
  }, FAKE_SESSION)

  await page.route('https://dkhgtxtdrbdzxgzthmdl.supabase.co/auth/**', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(FAKE_SESSION) })
  )
  await page.route(`${BASE}/api/usuarios/perfil`, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'test-user-id', email: 'test@cesta.ai', codigo_postal: '28001', supermercado_pref: 'mercadona', tieneCredenciales: false }) })
  )
  await page.route(`${BASE}/api/compras`, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  )
  await page.route(`${BASE}/api/mercadona/sesion`, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ activa: false }) })
  )
  // Dynamic listas stub (closure captures the array ref)
  await page.route(`${BASE}/api/listas`, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(listas) })
  )
}

// ─────────────────────────────────────────────
// Entering / exiting selection mode
// ─────────────────────────────────────────────

test.describe('Selection mode — enter/exit', () => {
  test('Seleccionar button is visible in the sidebar', async ({ page }) => {
    await setup(page)
    await page.goto(`${BASE}/app.html`)
    await expect(page.locator('#btnSelectMode')).toBeVisible()
    await expect(page.locator('#btnSelectMode')).toHaveText('Seleccionar')
  })

  test('clicking Seleccionar shows the select bar and hides + Nueva', async ({ page }) => {
    await setup(page)
    await page.goto(`${BASE}/app.html`)

    await page.locator('#btnSelectMode').click()

    await expect(page.locator('#selectBar')).toBeVisible()
    await expect(page.locator('#btnNew')).toBeHidden()
    await expect(page.locator('#btnSelectMode')).toHaveText('Cancelar')
  })

  test('clicking Cancelar exits selection mode and restores + Nueva', async ({ page }) => {
    await setup(page)
    await page.goto(`${BASE}/app.html`)

    await page.locator('#btnSelectMode').click()  // enter
    await page.locator('#btnSelectMode').click()  // exit

    await expect(page.locator('#selectBar')).toBeHidden()
    await expect(page.locator('#btnNew')).toBeVisible()
    await expect(page.locator('#btnSelectMode')).toHaveText('Seleccionar')
  })

  test('select bar shows checkboxes on each list item in select mode', async ({ page }) => {
    await setup(page)
    await page.goto(`${BASE}/app.html`)

    await page.locator('#btnSelectMode').click()

    // Each item should have a visible .lista-chk element
    const checkmarks = page.locator('#listasList .lista-chk')
    await expect(checkmarks.first()).toBeVisible()
  })
})

// ─────────────────────────────────────────────
// Individual item selection
// ─────────────────────────────────────────────

test.describe('Individual item selection', () => {
  test('clicking an item in select mode marks it as selected', async ({ page }) => {
    await setup(page)
    await page.goto(`${BASE}/app.html`)
    await page.locator('#btnSelectMode').click()

    const firstItem = page.locator('#listasList .lista-item').first()
    await firstItem.click()

    await expect(firstItem).toHaveClass(/selected/)
  })

  test('clicking a selected item deselects it', async ({ page }) => {
    await setup(page)
    await page.goto(`${BASE}/app.html`)
    await page.locator('#btnSelectMode').click()

    const firstItem = page.locator('#listasList .lista-item').first()
    await firstItem.click()  // select
    await firstItem.click()  // deselect

    await expect(firstItem).not.toHaveClass(/selected/)
  })

  test('Eliminar button shows selected count', async ({ page }) => {
    await setup(page)
    await page.goto(`${BASE}/app.html`)
    await page.locator('#btnSelectMode').click()

    // Select two items
    await page.locator('#listasList .lista-item').nth(0).click()
    await page.locator('#listasList .lista-item').nth(1).click()

    await expect(page.locator('#btnDeleteSel')).toHaveText('Eliminar (2)')
  })

  test('Eliminar button is disabled when nothing is selected', async ({ page }) => {
    await setup(page)
    await page.goto(`${BASE}/app.html`)
    await page.locator('#btnSelectMode').click()

    await expect(page.locator('#btnDeleteSel')).toBeDisabled()
  })

  test('in select mode, clicking a list does NOT open the detail modal', async ({ page }) => {
    await setup(page)
    await page.goto(`${BASE}/app.html`)
    await page.locator('#btnSelectMode').click()

    await page.locator('#listasList .lista-item').first().click()

    await expect(page.locator('#modalOverlay')).not.toHaveClass(/show/)
  })
})

// ─────────────────────────────────────────────
// Select all
// ─────────────────────────────────────────────

test.describe('Select all', () => {
  test('checking "Seleccionar todo" selects all items', async ({ page }) => {
    await setup(page)
    await page.goto(`${BASE}/app.html`)
    await page.locator('#btnSelectMode').click()

    await page.locator('#checkSelectAll').check()

    const items = page.locator('#listasList .lista-item')
    const count = await items.count()
    for (let i = 0; i < count; i++) {
      await expect(items.nth(i)).toHaveClass(/selected/)
    }
  })

  test('Eliminar button shows total count after select all', async ({ page }) => {
    await setup(page)
    await page.goto(`${BASE}/app.html`)
    await page.locator('#btnSelectMode').click()

    await page.locator('#checkSelectAll').check()

    await expect(page.locator('#btnDeleteSel')).toHaveText(`Eliminar (${LISTAS.length})`)
  })

  test('unchecking "Seleccionar todo" deselects all items', async ({ page }) => {
    await setup(page)
    await page.goto(`${BASE}/app.html`)
    await page.locator('#btnSelectMode').click()

    await page.locator('#checkSelectAll').check()
    await page.locator('#checkSelectAll').uncheck()

    const items = page.locator('#listasList .lista-item')
    const count = await items.count()
    for (let i = 0; i < count; i++) {
      await expect(items.nth(i)).not.toHaveClass(/selected/)
    }
    await expect(page.locator('#btnDeleteSel')).toBeDisabled()
  })
})

// ─────────────────────────────────────────────
// Deleting selected lists
// ─────────────────────────────────────────────

test.describe('Delete selected', () => {
  test('deletes selected lists and exits select mode', async ({ page }) => {
    const remaining = [...LISTAS]

    await setup(page, remaining)
    // DELETE stubs — remove from remaining on call
    for (const lista of LISTAS) {
      await page.route(`${BASE}/api/listas/${lista.id}`, route => {
        if (route.request().method() === 'DELETE') {
          const idx = remaining.findIndex(l => l.id === lista.id)
          if (idx !== -1) remaining.splice(idx, 1)
          route.fulfill({ status: 204, body: '' })
        } else {
          route.continue()
        }
      })
    }

    await page.goto(`${BASE}/app.html`)
    await page.locator('#btnSelectMode').click()

    // Select first two
    await page.locator('#listasList .lista-item').nth(0).click()
    await page.locator('#listasList .lista-item').nth(1).click()

    page.once('dialog', dialog => dialog.accept())
    await page.locator('#btnDeleteSel').click()

    // Should exit select mode
    await expect(page.locator('#selectBar')).toBeHidden()
    await expect(page.locator('#btnSelectMode')).toHaveText('Seleccionar')

    // Sidebar should show 1 remaining list
    await expect(page.locator('#listasList .lista-item')).toHaveCount(1)
  })

  test('cancelling confirm dialog keeps lists intact', async ({ page }) => {
    const deleteCalled: string[] = []

    await setup(page)
    for (const lista of LISTAS) {
      await page.route(`${BASE}/api/listas/${lista.id}`, route => {
        if (route.request().method() === 'DELETE') {
          deleteCalled.push(lista.id)
          route.fulfill({ status: 204, body: '' })
        } else {
          route.continue()
        }
      })
    }

    await page.goto(`${BASE}/app.html`)
    await page.locator('#btnSelectMode').click()
    await page.locator('#listasList .lista-item').first().click()

    page.once('dialog', dialog => dialog.dismiss())
    await page.locator('#btnDeleteSel').click()

    // Still in select mode, no DELETE fired
    await expect(page.locator('#selectBar')).toBeVisible()
    expect(deleteCalled).toHaveLength(0)
  })

  test('deleting all lists via select-all shows empty state', async ({ page }) => {
    const remaining = [...LISTAS]

    await setup(page, remaining)
    for (const lista of LISTAS) {
      await page.route(`${BASE}/api/listas/${lista.id}`, route => {
        if (route.request().method() === 'DELETE') {
          remaining.splice(0, remaining.length)
          route.fulfill({ status: 204, body: '' })
        } else {
          route.continue()
        }
      })
    }

    await page.goto(`${BASE}/app.html`)
    await page.locator('#btnSelectMode').click()
    await page.locator('#checkSelectAll').check()

    page.once('dialog', dialog => dialog.accept())
    await page.locator('#btnDeleteSel').click()

    await expect(page.locator('#listasList')).toContainText('Sin listas')
  })
})
