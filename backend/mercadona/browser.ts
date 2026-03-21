// ─────────────────────────────────────────────
// backend/mercadona/browser.ts
//
// Browser-based Mercadona authentication using Playwright.
//
// Why browser instead of REST API:
//   Mercadona's login endpoint requires a valid reCAPTCHA Enterprise token.
//   Server-side REST calls with an empty token are rejected even with correct
//   credentials. A real browser session passes reCAPTCHA naturally.
//
// Flow (login — existing account):
//   1. Launch Chromium (headless after first login, headed on first login)
//   2. Load saved storage state (cookies) if available
//   3. Navigate to tienda.mercadona.es
//   4. Accept cookie consent if present
//   5. Handle postal code modal if present
//   6. Click "Identifícate" dropdown → green button → fill email → submit
//   7. Fill password → submit
//   8. Wait for localStorage["MO-user"] = { uuid, token }
//   9. Save storage state for next time (reCAPTCHA cookies persist)
//
// Notes on Mercadona's DOM:
//   - Postal code: input[name="postalCode"], ym-hide-content class → force:true
//   - Email: input[name="email"], ym-hide-content class → force:true
//   - Password: input[type="password"] or input[name="password"] → force:true
//   - Login trigger: button.drop-down__trigger:has-text("dentif")
//   - Cookie consent: button:has-text("Aceptar") → force:true
//
// Note: registration (new accounts) is handled via REST API in register.ts —
// the browser is only used for LOGIN of existing accounts.
// ─────────────────────────────────────────────

import { chromium, type Browser, type BrowserContext } from 'playwright'
import { existsSync, mkdirSync, renameSync } from 'fs'
import { join } from 'path'

export interface MercadonaBrowserTokens {
  access_token: string
  customer_id: string
}

const MERCADONA_URL = 'https://tienda.mercadona.es'
const AUTH_TIMEOUT_MS = 90_000
const NAV_TIMEOUT_MS  = 30_000
const STORAGE_DIR = join(process.cwd(), 'backend', 'mercadona', 'sessions')

// ─────────────────────────────────────────────
// Storage state helpers (persist reCAPTCHA cookies between sessions)
// ─────────────────────────────────────────────

function storageStatePath(userId: string): string {
  if (!existsSync(STORAGE_DIR)) mkdirSync(STORAGE_DIR, { recursive: true })
  return join(STORAGE_DIR, `${userId}.json`)
}

/**
 * Writes storage state atomically: saves to a .tmp file first, then renames
 * it into place. On POSIX systems rename(2) is atomic, so concurrent logins
 * for the same user can never write a partially-written file.
 */
async function saveStorageStateAtomic(context: BrowserContext, destPath: string): Promise<void> {
  const tmpPath = `${destPath}.tmp`
  await context.storageState({ path: tmpPath })
  renameSync(tmpPath, destPath)
}

// ─────────────────────────────────────────────
// Pure helpers (testable without launching a browser)
// ─────────────────────────────────────────────

/**
 * Parses the MO-user localStorage value Mercadona sets after login.
 * Format: { uuid: string, token: string }
 * Returns null if parsing fails or fields are missing.
 */
export function parseMOUser(raw: string | null): MercadonaBrowserTokens | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (!parsed?.token || !parsed?.uuid) return null
    return {
      access_token: parsed.token,
      customer_id: parsed.uuid,
    }
  } catch {
    return null
  }
}

/**
 * Builds the Mercadona auth URL with the modal pre-opened.
 */
export function buildAuthUrl(wh: string): string {
  return `${MERCADONA_URL}/?lang=es&wh=${wh}&authenticate-user=`
}

// ─────────────────────────────────────────────
// Browser launch helper (injectable for tests)
// ─────────────────────────────────────────────

export type BrowserLauncher = () => Promise<Browser>

const launchArgs = [
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--disable-blink-features=AutomationControlled',
  '--disable-infobars',
  '--window-size=1280,800',
]

export const defaultLauncher: BrowserLauncher = () =>
  chromium.launch({ headless: true, args: launchArgs })

export const headedLauncher: BrowserLauncher = () =>
  chromium.launch({ headless: false, args: launchArgs })

// ─────────────────────────────────────────────
// Main: authenticateMercadonaBrowser
// ─────────────────────────────────────────────

/**
 * Logs into Mercadona using a real browser, returns tokens.
 * Only called for existing accounts — new accounts use the REST API in register.ts.
 *
 * @param email        Mercadona account email
 * @param password     Mercadona account password
 * @param wh           Warehouse code (e.g. 'bcn1', 'mad1')
 * @param launcher     Browser launcher — defaults to headless Chromium
 * @param codigoPostal Postal code for the warehouse selector modal
 * @param userId       Used to scope the saved storage state file
 */
export async function authenticateMercadonaBrowser(
  email: string,
  password: string,
  wh: string,
  launcher?: BrowserLauncher,
  codigoPostal = '28001',
  userId = 'default',
  /** Pre-loaded storage state JSON (cookies). When provided, filesystem is skipped. */
  storageStateJson?: string,
  /** Called with the new storage state JSON after a successful login. */
  onStorageStateSaved?: (json: string) => Promise<void>,
): Promise<MercadonaBrowserTokens> {
  let browser: Browser | null = null

  try {
    // Prefer injected state (from DB) over filesystem state (local dev fallback)
    const statePath = storageStatePath(userId)
    const hasSavedState = storageStateJson ? true : existsSync(statePath)

    // First login (no saved cookies): use headed locally so reCAPTCHA passes visually.
    // On production servers (NODE_ENV=production) there is no display, so always headless.
    const isProduction = process.env.NODE_ENV === 'production'
    const effectiveLauncher = launcher ?? ((!hasSavedState && !isProduction) ? headedLauncher : defaultLauncher)
    browser = await effectiveLauncher()

    const contextOptions: any = {
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      locale: 'es-ES',
      timezoneId: 'Europe/Madrid',
      viewport: { width: 1280, height: 800 },
      extraHTTPHeaders: { 'Accept-Language': 'es-ES,es;q=0.9' },
    }
    if (storageStateJson) {
      // Use injected state (from DB) — no filesystem read needed
      contextOptions.storageState = JSON.parse(storageStateJson)
    } else if (hasSavedState) {
      contextOptions.storageState = statePath
    }

    const context: BrowserContext = await browser.newContext(contextOptions)
    const page = await context.newPage()

    // Stealth: mask common headless-browser detection signals used by reCAPTCHA
    await page.addInitScript(() => {
      // 1. navigator.webdriver — primary signal
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined })

      // 2. window.chrome — absent in headless, present in real Chrome
      if (!(window as any).chrome) {
        Object.defineProperty(window, 'chrome', {
          get: () => ({ runtime: {}, app: { isInstalled: false } }),
        })
      }

      // 3. navigator.plugins — empty in headless
      Object.defineProperty(navigator, 'plugins', {
        get: () => {
          const arr = [
            { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
            { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai', description: '' },
            { name: 'Native Client', filename: 'internal-nacl-plugin', description: '' },
          ]
          Object.defineProperty(arr, 'length', { value: arr.length })
          return arr
        },
      })

      // 4. navigator.languages — often missing in headless
      Object.defineProperty(navigator, 'languages', { get: () => ['es-ES', 'es', 'en-US', 'en'] })

      // 5. Permissions API — behaves differently in headless
      const origQuery = window.navigator.permissions.query.bind(navigator.permissions)
      window.navigator.permissions.query = (p: any) =>
        p.name === 'notifications'
          ? Promise.resolve({ state: (window as any).Notification?.permission ?? 'default' } as PermissionStatus)
          : origQuery(p)
    })

    // Navigate
    await page.goto(`${MERCADONA_URL}/?lang=es&wh=${wh}`, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS })
    await page.waitForTimeout(2000)

    // ── Fast path: if saved state already has a valid MO-user token, return immediately ──
    // Wrapped in try/catch because localStorage access throws SecurityError when the
    // page is on a restricted origin (e.g. right after a redirect).
    const existingRaw = await page.evaluate(() => {
      try { return localStorage.getItem('MO-user') } catch { return null }
    })
    const existing = parseMOUser(existingRaw)
    if (existing) {
      await saveStorageStateAtomic(context, statePath)
      return existing
    }

    // ── Step 0a: accept cookie consent banner if present ──
    const cookieBtn = page.locator('button:has-text("Aceptar")').first()
    if (await cookieBtn.count() > 0) {
      await cookieBtn.click({ force: true })
      await page.waitForTimeout(1500)
    }

    // ── Step 0b: handle postal code modal if present ──
    const postalInput = page.locator('input[name="postalCode"]').first()
    if (await postalInput.count() > 0) {
      await postalInput.fill(codigoPostal, { force: true })
      await page.locator('button:has-text("Continuar"), button:has-text("CONTINUAR")').first().click()
      await page.waitForTimeout(3000)
    }

    // ── Step 1: open "Identifícate" dropdown ──
    const loginTrigger = page.locator('button.drop-down__trigger:has-text("dentif")')
    await loginTrigger.waitFor({ state: 'visible', timeout: 15_000 })
    await loginTrigger.click({ force: true })
    await page.waitForTimeout(1500)

    // ── Step 1b: click green "Identifícate" button inside dropdown ──
    const loginBtn = page.locator('a:has-text("dentif"), button:has-text("dentif")').last()
    await loginBtn.waitFor({ state: 'visible', timeout: 10_000 })
    await loginBtn.click({ force: true })
    await page.waitForTimeout(3000)

    // ── Step 2: fill email ──
    const emailInput = page.locator('input[name="email"]').first()
    await emailInput.waitFor({ state: 'visible', timeout: 15_000 })
    await emailInput.fill(email, { force: true })
    await page.locator('button[type="submit"]').first().click()

    // ── Step 3: fill password ──
    //
    // session.ts guarantees this function is only called for existing accounts
    // (checkEmailMercadona returned true before we got here), so the password
    // field is always what appears next.
    const PASSWORD_SEL = 'input[type="password"], input[name="password"]'
    const passwordInput = page.locator(PASSWORD_SEL).first()
    await passwordInput.waitFor({ state: 'visible', timeout: 15_000 })
    await passwordInput.fill(password, { force: true })
    await page.locator('button[type="submit"]').first().click()

    // ── Step 4: wait for success OR fail fast on known error messages ──
    //
    // Race three conditions so we never wait the full 60s on a wrong password:
    //   A) MO-user appears in localStorage            → success
    //   B) "La contraseña no es válida" visible       → wrong password
    //   C) Generic error text ("no válida", "error")  → other auth error
    const ERROR_SEL = 'text="La contraseña no es válida."'
    const ERROR_SEL2 = '[class*="error"]:visible, [class*="Error"]:visible'

    type AuthOutcome = { ok: true; token: string; uuid: string } | { ok: false; reason: string }

    // ── Helper: wrap a Playwright waiter so it never rejects ──────────────────
    // Promise.race rejects on the FIRST rejection. If multiple waiters all
    // timeout simultaneously (e.g. at AUTH_TIMEOUT_MS), every subsequent
    // rejection becomes an unhandled rejection that crashes Node ≥15.
    // Wrapping each waiter so it resolves to `null` on rejection means only
    // our explicit timeout promise drives the failure path.
    const safe = <T>(p: Promise<T>) => p.catch(() => null)

    const outcome = await Promise.race<AuthOutcome | null>([
      // Success: MO-user set in localStorage
      safe(
        page.waitForFunction(
          () => {
            try {
              const raw = localStorage.getItem('MO-user')
              if (!raw) return null
              const p = JSON.parse(raw)
              return p?.token && p?.uuid ? p : null
            } catch { return null }
          },
          { timeout: AUTH_TIMEOUT_MS, polling: 500 },
        ).then(handle => handle.jsonValue() as Promise<{ token: string; uuid: string }>)
         .then(p => ({ ok: true as const, token: p.token, uuid: p.uuid })),
      ),

      // Fail fast: password error text appears
      safe(
        page.waitForSelector(ERROR_SEL, { timeout: AUTH_TIMEOUT_MS })
          .then(el => el.textContent())
          .then(txt => ({ ok: false as const, reason: txt?.trim() ?? 'Contraseña no válida' })),
      ),

      // Fail fast: any visible error element with relevant text
      safe(
        page.waitForFunction(
          () => {
            try {
              const els = document.querySelectorAll('[class*="error"], [class*="Error"], [class*="invalid"]')
              for (const el of Array.from(els)) {
                const txt = (el as HTMLElement).innerText?.toLowerCase() ?? ''
                if (txt.includes('contraseña') || txt.includes('válida') || txt.includes('incorrecta')) {
                  return (el as HTMLElement).innerText.trim()
                }
              }
            } catch { /* ignore SecurityError during navigation */ }
            return null
          },
          { timeout: AUTH_TIMEOUT_MS, polling: 800 },
        ).then(handle => handle.jsonValue() as Promise<string>)
         .then(reason => ({ ok: false as const, reason })),
      ),

      // Explicit timeout — resolves (never rejects) so no unhandled rejection
      new Promise<AuthOutcome>(resolve =>
        setTimeout(() => resolve({ ok: false, reason: 'timeout' }), AUTH_TIMEOUT_MS)
      ),
    ])

    if (!outcome || !outcome.ok) {
      const reason = outcome?.reason ?? 'timeout'
      if (reason === 'timeout') {
        throw new Error('recaptcha_blocked')
      }
      throw new Error(`credenciales_invalidas: ${reason}`)
    }

    if (!outcome.token || !outcome.uuid) {
      throw new Error('Autenticación completada pero MO-user no encontrado en localStorage')
    }

    // Save storage state so reCAPTCHA cookies persist for next auth
    if (onStorageStateSaved) {
      // Production: persist to DB (survives deploys)
      const state = await context.storageState()
      await onStorageStateSaved(JSON.stringify(state))
    } else {
      // Local dev: persist to filesystem
      await saveStorageStateAtomic(context, statePath)
    }

    return {
      access_token: outcome.token,
      customer_id:  outcome.uuid,
    }
  } catch (err: any) {
    // Re-throw known errors as-is; wrap unexpected timeouts
    if (err.message?.startsWith('credenciales_invalidas')) throw err
    if (err.message?.includes('SecurityError')) {
      // localStorage access denied during a page navigation — treat as transient timeout
      throw new Error('Timeout esperando respuesta de Mercadona (navegación interrumpida). Inténtalo de nuevo.')
    }
    if (err.message?.includes('timeout') || err.message?.includes('Timeout')) {
      throw new Error('Timeout esperando respuesta de Mercadona. Verifica tus credenciales.')
    }
    throw err
  } finally {
    await browser?.close()
  }
}
