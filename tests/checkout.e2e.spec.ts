import { test, expect, type Page, type Route } from '@playwright/test'

// ─────────────────────────────────────────────
// Checkout E2E tests
//
// Tests the full client-side Mercadona checkout flow:
//   1. Fetch credentials from our backend
//   2. Authenticate against Mercadona directly from the browser
//   3. Fill the cart
//   4. Open tienda.mercadona.es/checkout/
// ─────────────────────────────────────────────

const BASE = 'http://localhost:3000'
const SUPABASE_AUTH = 'https://dkhgtxtdrbdzxgzthmdl.supabase.co/auth/**'
const CHECKOUT_URL = `${BASE}/api/mercadona/checkout`

// ── Shared fake session (Supabase JS v2 flat format) ──

const FAKE_SESSION = {
  access_token: 'test-supabase-token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: 9999999999, // year 2286 — never expires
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

const FAKE_MERCADONA_ITEM = {
  id: 'item-1',
  nombre: 'Leche entera',
  cantidad: 2,
  unidad: 'litros',
  notas: null,
  seleccionado: true,
  mercadona: {
    id: '10012345',
    nombre: 'Leche entera Hacendado',
    precio: 0.89,
    precioStr: '0.89 €',
    precioUnidad: '1 l',
    imagen: null,
    url: 'https://tienda.mercadona.es/product/10012345/leche',
    slug: 'leche-entera',
  },
}

// ── Helpers ──

async function setFakeSession(page: Page) {
  // v2 format: flat session object, not wrapped in { currentSession }
  await page.addInitScript((session) => {
    localStorage.setItem('sb-dkhgtxtdrbdzxgzthmdl-auth-token', JSON.stringify(session))
  }, FAKE_SESSION)

  // Intercept Supabase API so the fake token is never validated remotely
  await page.route(SUPABASE_AUTH, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(FAKE_SESSION) })
  )

  // Stub backend APIs that app.html calls on init
  await page.route(`${BASE}/api/listas`, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  )
}

/**
 * Seed cartItems via page.evaluate (string form) and trigger irAlCheckout.
 * We use the string overload so TypeScript doesn't type-check browser-only
 * globals (cartItems, updateCartBadge, irAlCheckout) which live in app.html.
 */
async function seedCartAndCheckout(page: Page, item = FAKE_MERCADONA_ITEM) {
  await page.evaluate(`
    cartItems.push(${JSON.stringify(item)});
    updateCartBadge();
    irAlCheckout();
  `)
}

// ─────────────────────────────────────────────
// Checkout button in cart modal
// ─────────────────────────────────────────────

test.describe('Checkout button', () => {
  test('exists in the DOM', async ({ page }) => {
    await setFakeSession(page)
    await page.goto(`${BASE}/app.html`)
    await expect(page.locator('#btnCheckout')).toBeAttached()
  })

  test('cart footer is hidden when cart is empty', async ({ page }) => {
    await setFakeSession(page)
    await page.goto(`${BASE}/app.html`)
    // abrirCarrito() hides the footer when there are no items
    await page.evaluate('abrirCarrito()')
    await expect(page.locator('#cartFooter')).toBeHidden()
  })

  test('is enabled after a product with Mercadona stock is added', async ({ page }) => {
    await setFakeSession(page)
    await page.goto(`${BASE}/app.html`)

    await page.evaluate(`
      cartItems.push(${JSON.stringify(FAKE_MERCADONA_ITEM)});
      updateCartBadge();
      actualizarFooterCarrito();
    `)

    await expect(page.locator('#btnCheckout')).toBeEnabled()
  })
})

// ─────────────────────────────────────────────
// No credentials saved → shows inline form
// ─────────────────────────────────────────────

test.describe('Checkout — no credentials', () => {
  test('shows credential form when backend returns sin_credenciales', async ({ page }) => {
    await setFakeSession(page)

    await page.route(CHECKOUT_URL, (route: Route) =>
      route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'sin_credenciales' }) })
    )

    await page.goto(`${BASE}/app.html`)
    // Open cart modal first — #cartFooter must be visible for #credsForm to be visible
    await page.evaluate(`
      cartItems.push(${JSON.stringify(FAKE_MERCADONA_ITEM)});
      updateCartBadge();
      abrirCarrito();
    `)
    await page.locator('#cartOverlay').waitFor({ state: 'visible' })
    await page.locator('#btnCheckout').click()

    await expect(page.locator('#credsForm')).toBeVisible({ timeout: 5000 })
  })

  test('checkout button is re-enabled after showing creds form', async ({ page }) => {
    await setFakeSession(page)

    await page.route(CHECKOUT_URL, (route: Route) =>
      route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'sin_credenciales' }) })
    )

    await page.goto(`${BASE}/app.html`)
    await seedCartAndCheckout(page)

    await expect(page.locator('#btnCheckout')).toBeEnabled({ timeout: 5000 })
  })
})

// ─────────────────────────────────────────────
// Happy path — server-side checkout succeeds
// ─────────────────────────────────────────────

test.describe('Checkout — happy path', () => {
  test.beforeEach(async ({ page }) => {
    await setFakeSession(page)
    // Backend handles auth + cart fill and returns the checkout URL
    await page.route(CHECKOUT_URL, (route: Route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, checkoutUrl: 'https://tienda.mercadona.es/checkout/' }),
      })
    )
  })

  test('sends correct product_id and quantity to the checkout endpoint', async ({ page }) => {
    const bodies: any[] = []
    await page.route(CHECKOUT_URL, async (route: Route) => {
      bodies.push(JSON.parse(route.request().postData() || '{}'))
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, checkoutUrl: 'https://tienda.mercadona.es/checkout/' }),
      })
    })

    await page.goto(`${BASE}/app.html`)
    const done = page.waitForResponse(CHECKOUT_URL)
    await seedCartAndCheckout(page)
    await done

    const producto = bodies[0].productos[0]
    expect(producto.product_id).toBe('10012345')
    // FAKE_MERCADONA_ITEM has cantidad:2, unidad:'litros' → quantity stays 2
    expect(producto.quantity).toBe(2)
  })

  test('normalises weight units: 500 gramos → quantity 1', async ({ page }) => {
    const bodies: any[] = []
    await page.route(CHECKOUT_URL, async (route: Route) => {
      bodies.push(JSON.parse(route.request().postData() || '{}'))
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, checkoutUrl: 'https://tienda.mercadona.es/checkout/' }),
      })
    })

    const weightItem = { ...FAKE_MERCADONA_ITEM, cantidad: 500, unidad: 'gramos' }

    await page.goto(`${BASE}/app.html`)
    const done = page.waitForResponse(CHECKOUT_URL)
    await page.evaluate(`
      cartItems.push(${JSON.stringify(weightItem)});
      updateCartBadge();
      irAlCheckout();
    `)
    await done

    expect(bodies[0].productos[0].quantity).toBe(1)
  })

  test('opens tienda.mercadona.es/checkout/ in a new tab on success', async ({ page, context }) => {
    await page.goto(`${BASE}/app.html`)
    const newTabPromise = context.waitForEvent('page')
    await seedCartAndCheckout(page)
    const newTab = await newTabPromise
    await newTab.waitForLoadState('domcontentloaded')
    expect(newTab.url()).toContain('tienda.mercadona.es/checkout')
  })

  test('shows success toast after cart is filled', async ({ page }) => {
    await page.goto(`${BASE}/app.html`)
    await seedCartAndCheckout(page)
    await expect(page.locator('#toast')).toContainText('añadidos', { timeout: 5000 })
  })
})

// ─────────────────────────────────────────────
// Error path — backend returns error
// ─────────────────────────────────────────────

test.describe('Checkout — backend error', () => {
  test.beforeEach(async ({ page }) => {
    await setFakeSession(page)
  })

  test('shows error toast when backend returns 500', async ({ page }) => {
    await page.route(CHECKOUT_URL, (route: Route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Error interno' }) })
    )
    await page.goto(`${BASE}/app.html`)
    await seedCartAndCheckout(page)
    await expect(page.locator('#toast')).toContainText('Error', { timeout: 5000 })
  })

  test('re-enables the checkout button after a failed request', async ({ page }) => {
    await page.route(CHECKOUT_URL, (route: Route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Error interno' }) })
    )
    await page.goto(`${BASE}/app.html`)
    await seedCartAndCheckout(page)
    await expect(page.locator('#btnCheckout')).toBeEnabled({ timeout: 5000 })
  })
})
