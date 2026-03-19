// ─────────────────────────────────────────────
// backend/mercadona/session.ts — Sesión en memoria de Mercadona (por userId)
//
// Mantiene access_token + versión del carrito vivos para que el agente
// pueda actualizar el carrito de Mercadona sin re-autenticar en cada mensaje.
//
// TTL del token: ~1h (Mercadona). Guardamos las credenciales cifradas
// para re-autenticar de forma transparente cuando expire.
// ─────────────────────────────────────────────

import { cifrarCredenciales, descifrarCredenciales } from '../crypto.js'
import { getCarritoMercadona } from './cart.js'
import { authenticateMercadonaBrowser, type BrowserLauncher } from './browser.js'
import { checkEmailMercadona, createMercadonaAccount } from './register.js'

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────

export interface MercadonaSession {
  accessToken: string
  customerId: string
  wh: string
  expiresAt: number       // Date.now() + 55min
  cartVersion: number     // increments with every PATCH; read from GET on session create
  cartId: string          // Mercadona cart UUID

  // Checkout state (null until checkout is initiated)
  checkoutId: string | null
  selectedAddressId: string | null
  selectedSlotId: string | null
  selectedDeliveryDate: string | null
  selectedCardId: string | null

  // Encrypted credentials for silent re-auth when token expires
  credsEnc: string        // cifrarCredenciales({ email, password }, userId)
}

// ─────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────

export const SESSION_TTL_MS = 55 * 60 * 1000          // 55 minutes
const CLEANUP_INTERVAL_MS  = 10 * 60 * 1000           // sweep every 10 minutes

// ─────────────────────────────────────────────
// Store singleton
// ─────────────────────────────────────────────

const store = new Map<string, MercadonaSession>()

// Periodic cleanup of expired sessions
if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    const now = Date.now()
    for (const [userId, session] of store) {
      if (session.expiresAt < now) store.delete(userId)
    }
  }, CLEANUP_INTERVAL_MS).unref?.()
}

// ─────────────────────────────────────────────
// Pure helpers (testable without network)
// ─────────────────────────────────────────────

export function isSessionValid(session: MercadonaSession): boolean {
  return session.expiresAt > Date.now()
}

export function getSession(userId: string): MercadonaSession | undefined {
  return store.get(userId)
}

export function patchSession(userId: string, updates: Partial<MercadonaSession>): void {
  const existing = store.get(userId)
  if (!existing) throw new Error(`No session for userId ${userId}`)
  store.set(userId, { ...existing, ...updates })
}

export function clearSession(userId: string): void {
  store.delete(userId)
}

/** Exposed only for unit tests — wipes all sessions */
export function _clearAllSessions(): void {
  store.clear()
}

/** Exposed only for unit tests — directly inject a session */
export function _setSession(userId: string, session: MercadonaSession): void {
  store.set(userId, session)
}

// ─────────────────────────────────────────────
// Network-dependent helpers
// ─────────────────────────────────────────────

/**
 * Create or refresh a Mercadona session for userId.
 *
 * Auth strategy:
 *   - New account (email not in Mercadona): REST API registration — no reCAPTCHA,
 *     no browser needed. Requires name + lastName.
 *   - Existing account: Playwright browser login — handles reCAPTCHA naturally.
 *
 * After obtaining tokens, reads the current cart to seed cartVersion and
 * stores encrypted credentials for silent re-auth when the token expires.
 */
export async function createOrRefreshSession(
  userId: string,
  email: string,
  password: string,
  wh: string,
  launcher?: BrowserLauncher,
  codigoPostal = '28001',
  name?: string,
  lastName?: string,
): Promise<MercadonaSession> {
  // ── Decide auth path ──────────────────────────────────────────────────────
  //
  // Check whether the account exists BEFORE opening any browser.
  // Registration via REST has no reCAPTCHA; login via browser handles it naturally.
  // This avoids the reCAPTCHA image challenge that appears when Playwright
  // tries to submit the registration form inside the browser.

  const accountExists = await checkEmailMercadona(email, wh)

  let access_token: string
  let customer_id: string

  if (!accountExists) {
    // ── New account — register via REST API (no reCAPTCHA) ──
    if (!name || !lastName) {
      throw new Error('cuenta no existe')
    }
    console.log(`[Session] Nueva cuenta detectada para ${email} — registrando vía REST`)
    const result = await createMercadonaAccount({ name, lastName, email, password, postalCode: codigoPostal, wh })
    access_token = result.accessToken
    customer_id  = result.customerId
  } else {
    // ── Existing account — login via browser (passes reCAPTCHA naturally) ──
    console.log(`[Session] Cuenta existente para ${email} — autenticando vía browser`)
    const tokens = await authenticateMercadonaBrowser(email, password, wh, launcher, codigoPostal, userId)
    access_token = tokens.access_token
    customer_id  = tokens.customer_id
  }

  // Seed cart version from live state so we don't clash
  const cart = await getCarritoMercadona(customer_id, access_token, wh)

  const session: MercadonaSession = {
    accessToken: access_token,
    customerId: customer_id,
    wh,
    expiresAt: Date.now() + SESSION_TTL_MS,
    cartVersion: cart.version,
    cartId: cart.id,
    checkoutId: null,
    selectedAddressId: null,
    selectedSlotId: null,
    selectedDeliveryDate: null,
    selectedCardId: null,
    credsEnc: cifrarCredenciales({ email, password }, userId),
  }

  store.set(userId, session)
  return session
}

/**
 * Returns a valid session, re-authenticating silently if the token is expired.
 * Throws if no session exists for userId.
 */
export async function getValidSession(userId: string): Promise<MercadonaSession> {
  const session = store.get(userId)
  if (!session) throw new Error('sin_sesion')

  if (isSessionValid(session)) return session

  // Token expired — re-authenticate using stored credentials
  const { email, password } = descifrarCredenciales(session.credsEnc, userId)
  return createOrRefreshSession(userId, email, password, session.wh)
}
