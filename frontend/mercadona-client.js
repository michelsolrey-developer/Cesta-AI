// ─────────────────────────────────────────────
// frontend/mercadona-client.js
//
// Client-side Mercadona helpers loaded as a plain
// <script> in app.html — all functions are global.
//
// NOTE: autenticarMercadonaCliente / ponerEnCarritoMercadona
// are blocked by Mercadona's CORS policy when called from
// any origin other than tienda.mercadona.es.
// Checkout therefore goes through our own backend
// (POST /api/mercadona/checkout) which proxies the call
// server-side. These functions are kept here for reference
// and potential future use (e.g. browser extension context).
// ─────────────────────────────────────────────

const MERCADONA_API = 'https://tienda.mercadona.es/api'

// Postal-code prefix → Mercadona warehouse code
const ALMACEN_POR_PROVINCIA = {
  '03': 'alc1', // Alicante
  '08': 'bcn1', // Barcelona
  '15': 'lco1', // A Coruña
  '28': 'mad1', // Madrid
  '29': 'agm1', // Málaga
  '30': 'mur1', // Murcia
  '41': 'sev1', // Sevilla
  '46': 'vlc1', // Valencia
  '48': 'bil1', // Bilbao
}

/**
 * Returns the Mercadona warehouse code for a given Spanish postal code.
 * Falls back to 'mad1' (Madrid) for unrecognised provinces.
 * @param {string} codigoPostal  5-digit Spanish postal code
 * @returns {string}
 */
function almacenDesdePostal(codigoPostal) {
  const provincia = (codigoPostal || '').slice(0, 2)
  return ALMACEN_POR_PROVINCIA[provincia] || 'mad1'
}

/**
 * Authenticates against Mercadona's token endpoint from the browser.
 * Because the request originates in the user's browser, any session
 * cookies Mercadona sets will be stored in the tienda.mercadona.es
 * cookie jar and persist when the user is redirected there.
 *
 * @param {string} email
 * @param {string} password
 * @param {string} wh  warehouse code, e.g. 'mad1'
 * @returns {Promise<{ access_token: string, customer_id: string }>}
 */
async function autenticarMercadonaCliente(email, password, wh) {
  const res = await fetch(`${MERCADONA_API}/auth/tokens/?lang=es&wh=${wh}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include', // send/receive cookies cross-origin
    body: JSON.stringify({ username: email, password, recaptcha_token: '' }),
  })

  if (!res.ok) {
    throw new Error(`Credenciales de Mercadona incorrectas (${res.status}). Revísalas en tu perfil.`)
  }

  const data = await res.json()
  return {
    access_token: data.access_token,
    customer_id: String(data.customer_id ?? data.customer_uuid ?? ''),
  }
}

/**
 * Replaces the user's Mercadona cart with the given lines.
 *
 * @param {string} customerId
 * @param {string} accessToken  JWT from autenticarMercadonaCliente
 * @param {string} wh           warehouse code
 * @param {Array<{ product_id: string|number, quantity: number }>} lineas
 */
async function ponerEnCarritoMercadonaCliente(customerId, accessToken, wh, lineas) {
  const res = await fetch(
    `${MERCADONA_API}/customers/${customerId}/cart/?lang=es&wh=${wh}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      credentials: 'include',
      body: JSON.stringify({
        id: customerId,
        version: 1,
        lines: lineas.map(l => ({
          quantity: l.quantity,
          product_id: String(l.product_id),
          sources: ['+NA'],
        })),
      }),
    }
  )

  if (!res.ok) {
    throw new Error(`Error al añadir productos al carrito de Mercadona (${res.status})`)
  }
}

/**
 * Converts a cart item's cantidad+unidad into the integer quantity
 * that Mercadona's cart API expects (number of packages, not grams/ml).
 *
 * Mercadona sells pre-packaged products: "500g de carne" means 1 package
 * of ~500g — not 500 units. Weight and volume units are therefore normalised
 * to 1. Count-based units (unidades, pack, latas…) are passed through.
 *
 * @param {number|null} cantidad
 * @param {string|null} unidad
 * @returns {number}  integer ≥ 1
 */
function mercadonaQuantity(cantidad, unidad) {
  const weightUnits = ['gramos', 'g', 'gr', 'kg', 'kilogramo', 'kilogramos']
  const volumeUnits = ['ml', 'cl', 'mililitros', 'centilitros']
  const unit = (unidad || '').toLowerCase().trim()

  if (weightUnits.includes(unit) || volumeUnits.includes(unit)) return 1
  return Math.max(1, Math.round(cantidad || 1))
}
