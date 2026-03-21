// ─────────────────────────────────────────────
// backend/mercadona/register.ts — Crear cuenta en Mercadona via REST
//
// A diferencia del login (que requiere reCAPTCHA Enterprise → navegador),
// el registro no tiene CAPTCHA: basta con dos llamadas REST directas.
//
// Flujo (capturado en HAR):
//   1. POST /api/customers/actions/check-email/   → { account_exists: bool }
//   2. POST /api/customers/actions/create_and_authenticate/ → { auth, customer }
//
// Cabeceras requeridas (observadas en el tráfico real):
//   x-customer-device-id : <uuid>R   (UUID generado en cliente + sufijo "R")
//   x-version            : v<build>  (versión del bundle web, p.ej. "v8587")
//   x-experiment-variants: ""
// ─────────────────────────────────────────────

import { randomUUID } from 'crypto'

const MERCADONA_BASE = 'https://tienda.mercadona.es/api'
const WEB_VERSION    = 'v8594'

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────

export interface MercadonaRegisterParams {
  name:        string
  lastName:    string
  email:       string
  password:    string
  postalCode:  string
  wh:          string    // almacén, p.ej. "bcn1"
}

export interface MercadonaRegisterResult {
  customerId:    string   // UUID del cliente
  accessToken:   string   // JWT Bearer
  refreshToken?: string   // Present if API returns it
  customer: {
    id:                  number
    uuid:                string
    email:               string
    name:                string
    last_name:           string
    current_postal_code: string
  }
}

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

/** Genera el device-id tal como lo hace el cliente web de Mercadona. */
function makeDeviceId(): string {
  return `${randomUUID()}R`
}

function mercadonaHeaders(deviceId: string): Record<string, string> {
  return {
    'Content-Type':           'application/json',
    'Accept':                 '*/*',
    'Accept-Language':        'es-ES,es;q=0.9',
    'Origin':                 'https://tienda.mercadona.es',
    'Referer':                'https://tienda.mercadona.es/?authenticate-user=',
    'User-Agent':             'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36',
    'x-customer-device-id':  deviceId,
    'x-experiment-variants': '',
    'x-version':              WEB_VERSION,
  }
}

// ─────────────────────────────────────────────
// Step 1 — Check email
// ─────────────────────────────────────────────

/**
 * Comprueba si un email ya tiene cuenta en Mercadona.
 * Returns true if account already exists.
 */
export async function checkEmailMercadona(
  email:    string,
  wh:       string,
  deviceId: string = makeDeviceId(),
): Promise<boolean> {
  const url = `${MERCADONA_BASE}/customers/actions/check-email/?lang=es&wh=${wh}`

  const res = await fetch(url, {
    method:  'POST',
    headers: mercadonaHeaders(deviceId),
    body:    JSON.stringify({ email }),
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`check-email falló HTTP ${res.status}: ${body}`)
  }

  const data = await res.json() as { account_exists: boolean }
  return data.account_exists
}

// ─────────────────────────────────────────────
// Step 2 — Create account + authenticate
// ─────────────────────────────────────────────

/**
 * Crea una cuenta en Mercadona y devuelve los tokens de sesión.
 * Lanza error si el email ya existe o si los datos son inválidos.
 */
export async function createMercadonaAccount(
  params: MercadonaRegisterParams,
): Promise<MercadonaRegisterResult> {
  const { name, lastName, email, password, postalCode, wh } = params
  const deviceId = makeDeviceId()

  // Step 1 — guard against duplicate accounts
  const alreadyExists = await checkEmailMercadona(email, wh, deviceId)
  if (alreadyExists) {
    throw new Error('email_ya_registrado')
  }

  // Step 2 — create
  const url = `${MERCADONA_BASE}/customers/actions/create_and_authenticate/?lang=es&wh=${wh}`

  const res = await fetch(url, {
    method:  'POST',
    headers: mercadonaHeaders(deviceId),
    body: JSON.stringify({
      name,
      last_name:           lastName,
      email,
      password,
      current_postal_code: postalCode,
    }),
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`create_and_authenticate falló HTTP ${res.status}: ${body}`)
  }

  const data = await res.json() as {
    auth: { customer_id: string; access_token: string; refresh_token?: string }
    customer: {
      id: number; uuid: string; email: string
      name: string; last_name: string; current_postal_code: string
    }
  }

  return {
    customerId:   data.auth.customer_id,
    accessToken:  data.auth.access_token,
    refreshToken: data.auth.refresh_token ?? undefined,
    customer:     data.customer,
  }
}
