// ─────────────────────────────────────────────
// backend/mercadona/checkout.ts — Flujo de checkout de Mercadona
//
// Funciones puras con fetchFn inyectable para facilitar tests.
// Todas lanzan errores descriptivos en respuestas no-ok.
// ─────────────────────────────────────────────

import { MERCADONA_BASE } from './cart.js'

// ─────────────────────────────────────────────
// Tipos exportados
// ─────────────────────────────────────────────

export interface DireccionEntrega {
  id: string
  alias: string
  street: string
  city: string
  postalCode: string
  // Raw fields required by delivery-info request body
  addressRaw?: string
  addressDetail?: string
  comments?: string
  latitude?: string
  longitude?: string
  enteredManually?: boolean
  permanentAddress?: boolean
}

export interface SlotEntrega {
  id: string
  date: string
  timeFrom: string
  timeTo: string
  price: number
  // Raw fields required by delivery-info request body
  startIso?: string
  endIso?: string
  available?: boolean
  open?: boolean
  timezone?: string
}

export interface MetodoPago {
  id: string
  type: string
  last4: string
  brand: string
  isDefault: boolean
}

export interface ConfirmacionPedido {
  orderId: string
  total: number
  estimatedDelivery: string
}

// ─────────────────────────────────────────────
// Helper: lanzar error descriptivo
// ─────────────────────────────────────────────

async function throwIfNotOk(res: Response, context: string): Promise<void> {
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`${context} (${res.status}): ${body.slice(0, 200)}`)
  }
}

function authHeaders(accessToken: string): Record<string, string> {
  return {
    'Authorization': `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  }
}

// ─────────────────────────────────────────────
// crearCheckout
// POST /customers/{id}/checkouts/?wh={wh}&lang=es
// Devuelve el checkoutId
// ─────────────────────────────────────────────

export async function crearCheckout(
  customerId: string,
  accessToken: string,
  wh: string,
  cart: { id: string; lines: Array<{ product_id: string; quantity: number }> },
  fetchFn: typeof fetch = fetch,
): Promise<{ checkoutId: string; address: DireccionEntrega | null; slots: SlotEntrega[]; _rawKeys: string[] }> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/checkouts/?wh=${wh}&lang=es`

  const res = await fetchFn(url, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify({
      cart: {
        id: cart.id,
        lines: cart.lines.map(l => ({
          product_id: String(l.product_id),
          quantity: l.quantity,
          sources: ['+NA'],
        })),
      },
    }),
  })

  await throwIfNotOk(res, 'crearCheckout')

  const data = await res.json()
  const address: DireccionEntrega | null = data.address ? {
    id: String(data.address.id),
    alias: data.address.comments || data.address.address || '',
    street: [data.address.address, data.address.address_detail].filter(Boolean).join(', '),
    city: data.address.town || '',
    postalCode: data.address.postal_code || '',
    addressRaw: data.address.address,
    addressDetail: data.address.address_detail,
    comments: data.address.comments,
    latitude: data.address.latitude,
    longitude: data.address.longitude,
    enteredManually: data.address.entered_manually,
    permanentAddress: data.address.permanent_address,
  } : null

  // Mercadona includes available slots directly in the checkout creation response
  const slots: SlotEntrega[] = []
  const rawDays: any[] = Array.isArray(data.slots) ? data.slots : []
  for (const day of rawDays) {
    const daySlots: any[] = Array.isArray(day.slots) ? day.slots : []
    for (const slot of daySlots) {
      if (!slot.is_available) continue
      slots.push({
        id: String(slot.id),
        date: String(day.date),
        timeFrom: String(slot.time_from),
        timeTo: String(slot.time_to),
        price: Number(slot.delivery_fee ?? 0),
      })
    }
  }

  return { checkoutId: String(data.id), address, slots, _rawKeys: Object.keys(data) }
}

// ─────────────────────────────────────────────
// obtenerDirecciones
// GET /customers/{id}/addresses/?wh={wh}&lang=es
// ─────────────────────────────────────────────

export async function obtenerDirecciones(
  customerId: string,
  accessToken: string,
  wh: string,
  fetchFn: typeof fetch = fetch,
): Promise<DireccionEntrega[]> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/addresses/?wh=${wh}&lang=es`

  const res = await fetchFn(url, {
    headers: authHeaders(accessToken),
  })

  await throwIfNotOk(res, 'obtenerDirecciones')

  const data = await res.json()
  const addresses: any[] = Array.isArray(data) ? data : (data.results ?? data.addresses ?? [])

  return addresses.map((a: any) => ({
    id: String(a.id),
    alias: String(a.comments ?? a.alias ?? ''),
    street: [a.address, a.address_detail].filter(Boolean).join(', '),
    city: String(a.town ?? a.city ?? ''),
    postalCode: String(a.postal_code ?? ''),
    addressRaw: a.address,
    addressDetail: a.address_detail,
    comments: a.comments,
    latitude: a.latitude,
    longitude: a.longitude,
    enteredManually: a.entered_manually,
    permanentAddress: a.permanent_address,
  }))
}

// ─────────────────────────────────────────────
// seleccionarDireccion
// PUT /customers/{id}/checkouts/{checkoutId}/delivery-address/?wh={wh}&lang=es
// ─────────────────────────────────────────────

export async function seleccionarDireccion(
  customerId: string,
  checkoutId: string,
  addressId: string,
  accessToken: string,
  wh: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/checkouts/${checkoutId}/delivery-address/?wh=${wh}&lang=es`

  const res = await fetchFn(url, {
    method: 'PUT',
    headers: authHeaders(accessToken),
    body: JSON.stringify({ address_id: addressId }),
  })

  await throwIfNotOk(res, 'seleccionarDireccion')
}

// ─────────────────────────────────────────────
// obtenerSlots
// GET /customers/{id}/addresses/{addressId}/slots/?wh={wh}&lang=es&size=1
// Respuesta: { next_page, results: [{ id, start, end, timezone, price, available, open }] }
// Solo devuelve slots disponibles (available: true)
// ─────────────────────────────────────────────

function isoToLocalDate(iso: string, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz }).format(new Date(iso))
}

function isoToLocalTime(iso: string, tz: string): string {
  return new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: tz, hour12: false }).format(new Date(iso))
}

export async function obtenerSlots(
  customerId: string,
  addressId: string,
  accessToken: string,
  wh: string,
  fetchFn: typeof fetch = fetch,
): Promise<SlotEntrega[]> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/addresses/${addressId}/slots/?wh=${wh}&lang=es&size=1`

  const res = await fetchFn(url, {
    headers: authHeaders(accessToken),
  })

  await throwIfNotOk(res, 'obtenerSlots')

  const data = await res.json()
  const results: any[] = Array.isArray(data) ? data : (data.results ?? [])

  return results
    .filter((s: any) => s.available)
    .map((s: any) => {
      const tz = s.timezone || 'Europe/Madrid'
      return {
        id: String(s.id),
        date: isoToLocalDate(s.start, tz),
        timeFrom: isoToLocalTime(s.start, tz),
        timeTo: isoToLocalTime(s.end, tz),
        price: Number(s.price ?? 0),
        startIso: s.start,
        endIso: s.end,
        available: s.available,
        open: s.open,
        timezone: tz,
      }
    })
}

// ─────────────────────────────────────────────
// obtenerTarjetas
// GET /customers/{id}/payment-cards/?wh={wh}&lang=es
// ─────────────────────────────────────────────

export async function obtenerTarjetas(
  customerId: string,
  accessToken: string,
  wh: string,
  fetchFn: typeof fetch = fetch,
): Promise<MetodoPago[]> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/payment-cards/?wh=${wh}&lang=es`
  const res = await fetchFn(url, { headers: authHeaders(accessToken) })
  await throwIfNotOk(res, 'obtenerTarjetas')
  const data = await res.json()
  const cards: any[] = Array.isArray(data) ? data : (data.results ?? [])
  return cards.map((c: any) => ({
    id: String(c.id),
    type: String(c.credit_card_type ?? ''),
    last4: String(c.credit_card_number ?? c.last4 ?? ''),
    brand: String(c.ui_content?.icon?.content_description ?? 'Visa'),
    isDefault: Boolean(c.default_card),
  }))
}

// ─────────────────────────────────────────────
// seleccionarTarjeta
// PUT /customers/{id}/checkouts/{checkoutId}/payment-method/?wh={wh}&lang=es
// ─────────────────────────────────────────────

export async function seleccionarTarjeta(
  customerId: string,
  checkoutId: string,
  cardId: string,
  accessToken: string,
  wh: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/checkouts/${checkoutId}/payment-method/?wh=${wh}&lang=es`
  const res = await fetchFn(url, {
    method: 'PUT',
    headers: authHeaders(accessToken),
    body: JSON.stringify({ payment_method: { id: Number(cardId) } }),
  })
  await throwIfNotOk(res, 'seleccionarTarjeta')
}

// ─────────────────────────────────────────────
// actualizarEntrega
// PUT /customers/{id}/checkouts/{checkoutId}/delivery-info/?wh={wh}&lang=es
// Sets both address and slot in one request (Mercadona's actual endpoint).
// Returns the updated checkout payload so callers can read payment_method.
// ─────────────────────────────────────────────

export async function actualizarEntrega(
  customerId: string,
  checkoutId: string,
  address: DireccionEntrega,
  slot: SlotEntrega,
  accessToken: string,
  wh: string,
  fetchFn: typeof fetch = fetch,
): Promise<any> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/checkouts/${checkoutId}/delivery-info/?wh=${wh}&lang=es`

  const res = await fetchFn(url, {
    method: 'PUT',
    headers: authHeaders(accessToken),
    body: JSON.stringify({
      address: {
        id: Number(address.id),
        address: address.addressRaw ?? address.street,
        address_detail: address.addressDetail ?? '',
        comments: address.comments ?? '',
        entered_manually: address.enteredManually ?? false,
        latitude: address.latitude ?? '0',
        longitude: address.longitude ?? '0',
        permanent_address: address.permanentAddress ?? false,
        postal_code: address.postalCode,
        town: address.city,
      },
      slot: {
        id: slot.id,
        start: slot.startIso ?? '',
        end: slot.endIso ?? '',
        available: slot.available ?? true,
        open: slot.open ?? true,
        price: String(slot.price),
        timezone: slot.timezone ?? 'Europe/Madrid',
      },
    }),
  })

  await throwIfNotOk(res, 'actualizarEntrega')
  return res.json()
}

// ─────────────────────────────────────────────
// obtenerEstadoCheckout
// GET /customers/{id}/checkouts/{checkoutId}/status/?wh={wh}&lang=es
// Respuesta típica: { status, order_id, ... }
// ─────────────────────────────────────────────

export async function obtenerEstadoCheckout(
  customerId: string,
  checkoutId: string,
  accessToken: string,
  wh: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ status: string; orderId: string | null; raw: any }> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/checkouts/${checkoutId}/status/?wh=${wh}&lang=es`
  const res = await fetchFn(url, { headers: authHeaders(accessToken) })
  await throwIfNotOk(res, 'obtenerEstadoCheckout')
  const data = await res.json()
  return {
    status: String(data.status ?? data.state ?? ''),
    orderId: data.order_id ? String(data.order_id) : null,
    raw: data,
  }
}

// ─────────────────────────────────────────────
// confirmarPedido
// POST /customers/{id}/checkouts/{checkoutId}/confirm/?wh={wh}&lang=es
//
// Returns:
//   { confirmed: true, orderId }                  when HTTP 201
//   { authRequired: true, authUuid, authParams }  when HTTP 202 (3DS SCA)
// ─────────────────────────────────────────────

export interface ConfirmResult {
  confirmed: boolean
  orderId?: string
  authRequired?: boolean
  authUuid?: string
  authParams?: Record<string, string>        // POSTed to authParams.URL_Base for 3DS
}

export interface BrowserFingerprint {
  screenHeight: number
  screenWidth: number
  colorDepth: number
  tz: number            // getTimezoneOffset() — e.g. -60 for UTC+1
  language: string
  javaEnabled: boolean
}

export async function confirmarPedido(
  customerId: string,
  checkoutId: string,
  accessToken: string,
  wh: string,
  okUrl: string,
  koUrl: string,
  fetchFn: typeof fetch = fetch,
  browser?: BrowserFingerprint,
): Promise<ConfirmResult> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/checkouts/${checkoutId}/confirm/?wh=${wh}&lang=es`

  const res = await fetchFn(url, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify({}),
  })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`confirmarPedido (${res.status}): ${body.slice(0, 200)}`)
  }

  if (res.status === 201) {
    const data = await res.json()
    return { confirmed: true, orderId: String(data.order_id ?? data.id ?? '') }
  }

  // 202 → SCA required (3D Secure)
  const { authentication_uuid: authUuid } = await res.json()

  const authParams = new URLSearchParams({
    authentication_uuid: authUuid,
    ok_url: okUrl,
    ko_url: koUrl,
  })
  if (browser) {
    authParams.set('SCREEN_HEIGHT', String(browser.screenHeight))
    authParams.set('SCREEN_WIDTH', String(browser.screenWidth))
    authParams.set('COLOR_DEPTH', String(browser.colorDepth))
    authParams.set('TZ', String(browser.tz))
    authParams.set('LANGUAGE', browser.language)
    authParams.set('JAVA_ENABLED', String(browser.javaEnabled))
  }

  const authUrl = `${MERCADONA_BASE}/customers/${customerId}/checkouts/${checkoutId}/authentication/?${authParams}`

  const authRes = await fetchFn(authUrl, { headers: authHeaders(accessToken) })
  await throwIfNotOk(authRes, 'getAuthParams')
  const authData = await authRes.json()
  console.log('[confirmarPedido] full authData from Mercadona /authentication/:', JSON.stringify(authData, null, 2))

  return { confirmed: false, authRequired: true, authUuid, authParams: authData.params }
}

// ─────────────────────────────────────────────
// obtenerCheckout
// GET /customers/{id}/checkouts/{checkoutId}/?wh={wh}&lang=es
// Returns full checkout state including phone_country_code, phone_national_number
// ─────────────────────────────────────────────

export async function obtenerCheckout(
  customerId: string,
  checkoutId: string,
  accessToken: string,
  wh: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ phoneSet: boolean; phoneCountryCode: string | null; phoneNationalNumber: string | null; raw: any }> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/checkouts/${checkoutId}/?wh=${wh}&lang=es`
  const res = await fetchFn(url, { headers: authHeaders(accessToken) })
  await throwIfNotOk(res, 'obtenerCheckout')
  const data = await res.json()
  return {
    phoneSet: Boolean(data.phone_national_number),
    phoneCountryCode: data.phone_country_code ?? null,
    phoneNationalNumber: data.phone_national_number ?? null,
    raw: data,
  }
}

// ─────────────────────────────────────────────
// establecerTelefono
// PUT /customers/{id}/checkouts/{checkoutId}/phone-number/?wh={wh}&lang=es
// Required for new accounts — existing accounts already have phone stored
// Body: { phone_country_code: "34", phone_national_number: "664796223" }
// ─────────────────────────────────────────────

export async function establecerTelefono(
  customerId: string,
  checkoutId: string,
  phoneCountryCode: string,
  phoneNationalNumber: string,
  accessToken: string,
  wh: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/checkouts/${checkoutId}/phone-number/?wh=${wh}&lang=es`
  const res = await fetchFn(url, {
    method: 'PUT',
    headers: authHeaders(accessToken),
    body: JSON.stringify({ phone_country_code: phoneCountryCode, phone_national_number: phoneNationalNumber }),
  })
  await throwIfNotOk(res, 'establecerTelefono')
}

// ─────────────────────────────────────────────
// agregarTarjetaNueva
// POST /customers/{id}/checkouts/{checkoutId}/payment-cards/new/?wh={wh}&lang=es
// Initiates 3DS card tokenization. With checkout_auto_confirm="yes", the order
// is automatically confirmed after successful card verification — no separate
// POST /confirm/ needed.
// Returns Redsys/CECA 3DS params to POST to the bank's ACS URL.
// ─────────────────────────────────────────────

export interface NuevaTarjetaResult {
  provider: string                          // "redsys" | "ceca"
  authParams: Record<string, string>        // POST to provider's ACS URL for 3DS
}

export async function agregarTarjetaNueva(
  customerId: string,
  checkoutId: string,
  accessToken: string,
  wh: string,
  okUrl: string,
  koUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<NuevaTarjetaResult> {
  const url = `${MERCADONA_BASE}/customers/${customerId}/checkouts/${checkoutId}/payment-cards/new/?wh=${wh}&lang=es`
  const res = await fetchFn(url, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify({ ok_url: okUrl, ko_url: koUrl, checkout_auto_confirm: 'yes' }),
  })
  await throwIfNotOk(res, 'agregarTarjetaNueva')
  const data = await res.json()
  return { provider: data.provider, authParams: data.params }
}
