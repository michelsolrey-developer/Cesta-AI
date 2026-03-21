// ─────────────────────────────────────────────
// backend/mercadona/cart.ts — Automatización del carrito de Mercadona
//
// Flujo:
// 1. Autenticar usuario en Mercadona (POST /api/auth/tokens/)
//    → devuelve access_token + customer_id
// 2. Leer carrito actual (GET /api/customers/{id}/cart/)
//    → devuelve lines + version (version must be sent back on PATCH)
// 3. Modificar carrito (PATCH /api/customers/{id}/cart/)
//    → version increments on each PATCH; new version returned in response
// ─────────────────────────────────────────────

export const MERCADONA_BASE = 'https://tienda.mercadona.es/api'

export interface CartLine {
  product_id: string
  quantity: number
}

export interface CartState {
  id: string
  version: number
  lines: CartLine[]
}

export interface AuthResult {
  access_token: string
  customer_id: string
  refresh_token?: string  // Present in REST auth responses; absent in browser-based auth
}

// ── Paso 1: Autenticación ──
// POST /api/auth/tokens/
// recaptcha_token: Mercadona uses reCAPTCHA Enterprise.
// Empty string works for server-to-server; if blocked, 2captcha fallback is needed.
export async function autenticarMercadona(
  email: string,
  password: string,
  wh: string,
  fetchFn: typeof fetch = fetch,
): Promise<AuthResult> {
  const url = `${MERCADONA_BASE}/auth/tokens/?lang=es&wh=${wh}`

  const res = await fetchFn(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/plain, */*',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      'Origin': 'https://tienda.mercadona.es',
      'Referer': 'https://tienda.mercadona.es/',
    },
    body: JSON.stringify({ email, password, recaptcha_token: '' }),
  })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    console.error(`[Mercadona Auth] HTTP ${res.status}:`, body.slice(0, 300))
    const isRecaptcha = body.includes('recaptcha') || res.status === 403
    if (isRecaptcha) throw new Error(`recaptcha_blocked`)
    throw new Error(`Login en Mercadona fallido (${res.status}). Comprueba tus credenciales.`)
  }

  const data = await res.json()
  return {
    access_token: data.access_token,
    customer_id: String(data.customer_id ?? data.customer_uuid ?? ''),
    refresh_token: data.refresh_token ?? undefined,
  }
}

// ── Token refresh ──
// POST /api/auth/tokens/refresh/
// Exchanges a refresh_token for a new access_token without re-authenticating.
export async function refreshMercadonaToken(
  refreshToken: string,
  wh: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ access_token: string; refresh_token?: string }> {
  const url = `${MERCADONA_BASE}/auth/tokens/refresh/?lang=es&wh=${wh}`

  const res = await fetchFn(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/plain, */*',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      'Origin': 'https://tienda.mercadona.es',
      'Referer': 'https://tienda.mercadona.es/',
    },
    body: JSON.stringify({ refresh: refreshToken }),
  })

  if (!res.ok) throw new Error(`refresh_failed:${res.status}`)

  const data = await res.json()
  return {
    access_token: data.access ?? data.access_token,
    refresh_token: data.refresh ?? undefined,
  }
}

// ── Paso 2: Leer carrito ──
// GET /api/customers/{id}/cart/
// Returns current lines + version needed for subsequent PATCHes.
export async function getCarritoMercadona(
  customerId: string,
  accessToken: string,
  wh: string,
  fetchFn: typeof fetch = fetch,
): Promise<CartState> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/cart/?lang=es&wh=${wh}`

  const res = await fetchFn(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    console.error(`[Mercadona Cart GET] HTTP ${res.status}:`, body.slice(0, 300))
    throw new Error(`Error leyendo carrito de Mercadona (${res.status})`)
  }

  const data = await res.json()
  return {
    id: data.id,
    version: data.version,
    lines: (data.lines ?? []).map((l: any) => ({
      product_id: String(l.product_id ?? l.product?.id ?? ''),
      quantity: l.quantity,
    })),
  }
}

// ── Paso 3: Modificar carrito ──
// PATCH /api/customers/{id}/cart/
// Mercadona uses optimistic concurrency: you must send the current version.
// The response contains the new version — always store it for the next PATCH.
export async function patchCarritoMercadona(
  customerId: string,
  accessToken: string,
  wh: string,
  lineas: CartLine[],
  version: number,
  fetchFn: typeof fetch = fetch,
  cartId?: string,
): Promise<{ newVersion: number }> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/cart/?lang=es&wh=${wh}`

  const res = await fetchFn(url, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      id: cartId ?? customerId,
      version,
      lines: lineas.map(l => ({
        product_id: String(l.product_id),
        quantity: l.quantity,
        sources: ['+NA'],
      })),
    }),
  })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    console.error(`[Mercadona Cart PATCH] HTTP ${res.status}:`, body.slice(0, 300))
    throw new Error(`Error modificando carrito de Mercadona (${res.status})`)
  }

  const data = await res.json()
  return { newVersion: data.version }
}
