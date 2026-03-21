// ─────────────────────────────────────────────
// backend/mercadona/session.ts — Sesión en memoria de Mercadona (por userId)
//
// Mantiene access_token + versión del carrito vivos para que el agente
// pueda actualizar el carrito de Mercadona sin re-autenticar en cada mensaje.
//
// TTL del token: ~1h (Mercadona). Guardamos las credenciales cifradas
// para re-autenticar de forma transparente cuando expire.
// ─────────────────────────────────────────────

import { eq } from 'drizzle-orm'
import { db, users } from '../database.js'
import { cifrarCredenciales, descifrarCredenciales } from '../crypto.js'
import { getCarritoMercadona, refreshMercadonaToken, autenticarMercadona } from './cart.js'
import type { DireccionEntrega, SlotEntrega } from './checkout.js'
import { authenticateMercadonaBrowser, type BrowserLauncher } from './browser.js'
import { checkEmailMercadona, createMercadonaAccount } from './register.js'

// ─────────────────────────────────────────────
// Storage state token extraction
// ─────────────────────────────────────────────

/**
 * Parses a Playwright storage state JSON and extracts the Mercadona access
 * token from the MO-user localStorage entry, without launching a browser.
 *
 * Returns null if the storage state is missing, malformed, or has no token.
 * The caller should fall back to browser auth in that case.
 */
function extractTokenFromStorageState(
  storageStateJson: string,
): { access_token: string; customer_id: string } | null {
  try {
    const state = JSON.parse(storageStateJson)
    const origins: Array<{ origin: string; localStorage: Array<{ name: string; value: string }> }> =
      state?.origins ?? []
    for (const origin of origins) {
      if (!origin.origin?.includes('mercadona')) continue
      for (const entry of origin.localStorage ?? []) {
        if (entry.name !== 'MO-user') continue
        const moUser = JSON.parse(entry.value)
        if (moUser?.token && moUser?.uuid) {
          return { access_token: moUser.token, customer_id: moUser.uuid }
        }
      }
    }
    return null
  } catch {
    return null
  }
}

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
  selectedAddress: DireccionEntrega | null   // full object for delivery-info payload
  selectedSlot: SlotEntrega | null           // full object for delivery-info payload

  // Encrypted credentials for silent re-auth when token expires
  credsEnc: string        // cifrarCredenciales({ email, password }, userId)

  // Refresh token for fast silent re-auth (no browser needed).
  // Present only for REST-authenticated sessions (registration + REST login).
  // Absent for browser-authenticated sessions.
  refreshToken?: string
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

// Per-user in-flight flag: prevents two concurrent /checkout/iniciar calls from
// creating duplicate checkouts on Mercadona's side.
const checkoutInFlight = new Set<string>()

export function isCheckoutInFlight(userId: string): boolean {
  return checkoutInFlight.has(userId)
}

export function acquireCheckoutLock(userId: string): void {
  checkoutInFlight.add(userId)
}

export function releaseCheckoutLock(userId: string): void {
  checkoutInFlight.delete(userId)
}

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

  let access_token: string = ''
  let customer_id: string = ''
  let refresh_token: string | undefined

  if (!accountExists) {
    // ── New account — register via REST API (no reCAPTCHA) ──
    if (!name || !lastName) {
      throw new Error('cuenta no existe')
    }
    console.log(`[Session] Nueva cuenta detectada para ${email} — registrando vía REST`)
    const result = await createMercadonaAccount({ name, lastName, email, password, postalCode: codigoPostal, wh })
    access_token  = result.accessToken
    customer_id   = result.customerId
    refresh_token = result.refreshToken
  } else {
    // ── Existing account — try REST first, fall back to browser ──────────────
    //
    // REST auth (autenticarMercadona) sends recaptcha_token:'' which works from
    // server IPs on Mercadona's allowlist. It's instant (~200ms) and returns a
    // refresh_token we can use for silent re-auth later.
    //
    // If Mercadona blocks it (recaptcha_blocked), we fall back to Playwright —
    // a real browser passes reCAPTCHA naturally.
    let restAuthFailed = false
    try {
      console.log(`[Session] Intentando auth REST para ${email}`)
      const restTokens = await autenticarMercadona(email, password, wh)
      access_token  = restTokens.access_token
      customer_id   = restTokens.customer_id
      refresh_token = restTokens.refresh_token
      console.log(`[Session] Auth REST exitosa para ${email}`)
    } catch (restErr: any) {
      console.warn(`[Session] Auth REST fallida (${restErr.message}) — usando browser`)
      restAuthFailed = true
    }

    if (restAuthFailed) {
      // Load saved storage state from DB
      const [userRow] = await db.select({ mercadonaSessionState: users.mercadonaSessionState })
        .from(users).where(eq(users.id, userId))
      const savedStateJson = userRow?.mercadonaSessionState ?? undefined

      // ── Fast path: extract token directly from saved storage state ──────────
      // The bootstrap script saves a full Playwright storage state that includes
      // MO-user in localStorage. If the token is still valid (~1h TTL), we can
      // use it directly without launching a browser at all — avoiding the OOM
      // crash on Render's free tier.
      if (savedStateJson) {
        const extracted = extractTokenFromStorageState(savedStateJson)
        if (extracted) {
          console.log(`[Session] Token extraído del storage state guardado para ${userId}`)
          access_token = extracted.access_token
          customer_id  = extracted.customer_id
        }
      }

      // ── Slow path: browser (only if no valid token in storage state) ─────────
      if (!access_token!) {
        const tokens = await authenticateMercadonaBrowser(
          email, password, wh, launcher, codigoPostal, userId,
          savedStateJson,
          async (newStateJson) => {
            await db.update(users)
              .set({ mercadonaSessionState: newStateJson })
              .where(eq(users.id, userId))
            console.log(`[Session] Storage state guardado en DB para ${userId}`)
          },
        )
        access_token = tokens.access_token
        customer_id  = tokens.customer_id
      }
    }
  }

  // Seed cart version from live state so we don't clash
  const cart = await getCarritoMercadona(customer_id, access_token, wh)

  const session: MercadonaSession = {
    accessToken:  access_token,
    customerId:   customer_id,
    wh,
    expiresAt:    Date.now() + SESSION_TTL_MS,
    cartVersion:  cart.version,
    cartId:       cart.id,
    checkoutId:   null,
    selectedAddressId:    null,
    selectedSlotId:       null,
    selectedDeliveryDate: null,
    selectedCardId:       null,
    selectedAddress:      null,
    selectedSlot:         null,
    credsEnc:     cifrarCredenciales({ email, password }, userId),
    refreshToken: refresh_token,
  }

  store.set(userId, session)
  return session
}

/**
 * Returns a valid session, re-authenticating silently if the token is expired.
 *
 * Re-auth strategy (fastest to slowest):
 *   1. Refresh token — a single REST call, no browser needed (~200ms)
 *   2. Full re-auth via browser — ~30s; used when no refresh token or it expired
 *
 * Throws if no session exists for userId.
 */
export async function getValidSession(userId: string): Promise<MercadonaSession> {
  const session = store.get(userId)
  if (!session) throw new Error('sin_sesion')

  if (isSessionValid(session)) return session

  // ── Fast path: try refresh token first ──────────────────────────────────
  if (session.refreshToken) {
    try {
      console.log(`[Session] Token expirado para ${userId} — intentando refresh token`)
      const refreshed = await refreshMercadonaToken(session.refreshToken, session.wh)
      const updated: MercadonaSession = {
        ...session,
        accessToken:  refreshed.access_token,
        refreshToken: refreshed.refresh_token ?? session.refreshToken,
        expiresAt:    Date.now() + SESSION_TTL_MS,
      }
      store.set(userId, updated)
      console.log(`[Session] Refresh token exitoso para ${userId}`)
      return updated
    } catch (err: any) {
      // Refresh token expired or invalid — fall through to full re-auth
      console.warn(`[Session] Refresh token fallido (${err.message}) — re-autenticando con browser`)
    }
  }

  // ── Slow path: full re-auth using stored credentials ────────────────────
  const { email, password } = descifrarCredenciales(session.credsEnc, userId)
  return createOrRefreshSession(userId, email, password, session.wh, undefined, undefined)
}
