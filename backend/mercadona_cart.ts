// ─────────────────────────────────────────────
// backend/mercadona_cart.ts — Automatización del carrito de Mercadona
//
// Flujo:
// 1. Autenticar usuario en Mercadona (POST /api/auth/tokens/)
//    → devuelve access_token + customer_id
// 2. Poner productos en el carrito (PUT /api/customers/{id}/cart/)
// 3. El usuario abre tienda.mercadona.es y ya tiene el carrito listo
// ─────────────────────────────────────────────

const MERCADONA_BASE = 'https://tienda.mercadona.es/api'

// ── Paso 1: Autenticación ──
// Llama al endpoint de tokens con email + contraseña de Mercadona
// recaptcha_token: Mercadona usa reCAPTCHA v3 (invisible).
// Intentamos con string vacío; si falla, el error llega al usuario.
export async function autenticarMercadona(
  email: string,
  password: string,
  wh: string
): Promise<{ access_token: string; customer_id: string }> {
  const url = `${MERCADONA_BASE}/auth/tokens/?lang=es&wh=${wh}`

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: email,
      password: password,
      recaptcha_token: '',
    }),
  })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    console.error(`[Mercadona Auth] HTTP ${res.status}:`, body.slice(0, 200))
    throw new Error(`Login en Mercadona fallido (${res.status}). Comprueba tus credenciales.`)
  }

  const data = await res.json()
  return {
    access_token: data.access_token,
    customer_id: data.customer_id ?? data.customer_uuid,
  }
}

// ── Paso 2: Poner productos en el carrito ──
// Reemplaza el carrito del usuario.
// Endpoint: PUT /api/customers/{id}/cart/
// product_id = ID numérico del producto en Mercadona (campo 'id' de Algolia)
export async function ponerEnCarritoMercadona(
  customerId: string,
  accessToken: string,
  wh: string,
  lineas: Array<{ product_id: string; quantity: number }>
): Promise<void> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/cart/?lang=es&wh=${wh}`

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      id: customerId,
      version: 1,
      lines: lineas.map(l => ({
        quantity: l.quantity,
        product_id: String(l.product_id),
        sources: ['+NA'],
      })),
    }),
  })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    console.error(`[Mercadona Cart] HTTP ${res.status}:`, body.slice(0, 200))
    throw new Error(`Error al añadir productos al carrito (${res.status})`)
  }
}
