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
// Flow (registration — new account):
//   Steps 1-6 identical.
//   After email submit Mercadona shows a registration form instead of a
//   password field (event: auth_create_account_view in Amplitude analytics).
//   7. Fill name, last name, password → submit
//   8. Wait for localStorage["MO-user"] = { uuid, token }
//   9. Save storage state
//
// Notes on Mercadona's DOM:
//   - Postal code: input[name="postalCode"], ym-hide-content class → force:true
//   - Email: input[name="email"], ym-hide-content class → force:true
//   - Password: input[type="password"] or input[name="password"] → force:true
//   - Name (register): input[name="name"]
//   - Last name (register): input[name="last_name"]
//   - Login trigger: button.drop-down__trigger:has-text("dentif")
//   - Cookie consent: button:has-text("Aceptar") → force:true
// ─────────────────────────────────────────────

import { chromium, type Browser, type BrowserContext } from 'playwright'
import { existsSync, mkdirSync } from 'fs'
import { join } from 'path'

export interface MercadonaBrowserTokens {
  access_token: string
  customer_id: string
}

const MERCADONA_URL = 'https://tienda.mercadona.es'
const AUTH_TIMEOUT_MS = 60_000
const NAV_TIMEOUT_MS  = 30_000
const STORAGE_DIR = join(process.cwd(), 'backend', 'mercadona', 'sessions')

// ─────────────────────────────────────────────
// Storage state helpers (persist reCAPTCHA cookies between sessions)
// ─────────────────────────────────────────────

function storageStatePath(userId: string): string {
  if (!existsSync(STORAGE_DIR)) mkdirSync(STORAGE_DIR, { recursive: true })
  return join(STORAGE_DIR, `${userId}.json`)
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
 * Logs into (or registers on) Mercadona using a real browser, returns tokens.
 *
 * Detects automatically whether the account exists:
 *   - existing account → fills password → submits
 *   - new account      → fills name, last name, password → submits
 *
 * @param email        Mercadona account email
 * @param password     Mercadona account password (or desired password for new accounts)
 * @param wh           Warehouse code (e.g. 'bcn1', 'mad1')
 * @param launcher     Browser launcher — defaults to headless Chromium
 * @param codigoPostal Postal code for the warehouse selector modal
 * @param userId       Used to scope the saved storage state file
 * @param name         First name — required only when creating a new account
 * @param lastName     Last name  — required only when creating a new account
 */
export async function authenticateMercadonaBrowser(
  email: string,
  password: string,
  wh: string,
  launcher?: BrowserLauncher,
  codigoPostal = '28001',
  userId = 'default',
  name?: string,
  lastName?: string,
): Promise<MercadonaBrowserTokens> {
  let browser: Browser | null = null

  try {
    const statePath = storageStatePath(userId)
    const hasSavedState = existsSync(statePath)

    // First login (no saved cookies): use headed so reCAPTCHA passes visually
    // Subsequent logins: headless with saved cookies (reCAPTCHA trusts the profile)
    const effectiveLauncher = launcher ?? (hasSavedState ? defaultLauncher : headedLauncher)
    browser = await effectiveLauncher()

    const contextOptions: any = {
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      locale: 'es-ES',
      timezoneId: 'Europe/Madrid',
      viewport: { width: 1280, height: 800 },
      extraHTTPHeaders: { 'Accept-Language': 'es-ES,es;q=0.9' },
    }
    if (hasSavedState) {
      contextOptions.storageState = statePath
    }

    const context: BrowserContext = await browser.newContext(contextOptions)
    const page = await context.newPage()

    // Mask navigator.webdriver — primary headless detection signal
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined })
    })

    // Navigate
    await page.goto(`${MERCADONA_URL}/?lang=es&wh=${wh}`, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS })
    await page.waitForTimeout(2000)

    // ── Fast path: if saved state already has a valid MO-user token, return immediately ──
    const existingRaw = await page.evaluate(() => localStorage.getItem('MO-user'))
    const existing = parseMOUser(existingRaw)
    if (existing) {
      await context.storageState({ path: statePath })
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

    // ── Step 3: detect login vs registration form ──
    //
    // After submitting the email Mercadona calls check-email internally.
    //   • account exists  → password input appears        (login path)
    //   • account new     → name + last_name inputs appear (registration path)
    //
    // We race both selectors with a 15s timeout and branch accordingly.
    const PASSWORD_SEL  = 'input[type="password"], input[name="password"]'
    const NAME_SEL      = 'input[name="name"]'

    const nextStep = await Promise.race([
      page.waitForSelector(PASSWORD_SEL, { timeout: 15_000 }).then(() => 'login'   as const),
      page.waitForSelector(NAME_SEL,     { timeout: 15_000 }).then(() => 'register' as const),
    ])

    if (nextStep === 'register') {
      // ── Registration path ──
      if (!name || !lastName) {
        throw new Error(
          'La cuenta no existe en Mercadona. Proporciona "name" y "lastName" para crear una cuenta nueva.',
        )
      }

      console.log(`[Browser] Cuenta nueva detectada para ${email} — completando registro`)

      const nameInput     = page.locator('input[name="name"]').first()
      const lastNameInput = page.locator('input[name="last_name"], input[name="lastName"], input[name="surname"]').first()
      const passInput     = page.locator(PASSWORD_SEL).first()

      await nameInput.waitFor({ state: 'visible', timeout: 10_000 })
      await nameInput.fill(name, { force: true })

      await lastNameInput.waitFor({ state: 'visible', timeout: 10_000 })
      await lastNameInput.fill(lastName, { force: true })

      await passInput.waitFor({ state: 'visible', timeout: 10_000 })
      await passInput.fill(password, { force: true })

      await page.locator('button[type="submit"]').first().click()

    } else {
      // ── Login path ──
      const passwordInput = page.locator(PASSWORD_SEL).first()
      await passwordInput.waitFor({ state: 'visible', timeout: 15_000 })
      await passwordInput.fill(password, { force: true })
      await page.locator('button[type="submit"]').first().click()
    }

    // ── Step 4: wait for success OR fail fast on known error messages ──
    //
    // Race three conditions so we never wait the full 60s on a wrong password:
    //   A) MO-user appears in localStorage            → success
    //   B) "La contraseña no es válida" visible       → wrong password
    //   C) Generic error text ("no válida", "error")  → other auth error
    const ERROR_SEL = 'text="La contraseña no es válida."'
    const ERROR_SEL2 = '[class*="error"]:visible, [class*="Error"]:visible'

    type AuthOutcome = { ok: true; token: string; uuid: string } | { ok: false; reason: string }

    const outcome = await Promise.race<AuthOutcome>([
      // Success: MO-user set in localStorage
      page.waitForFunction(
        () => {
          const raw = localStorage.getItem('MO-user')
          if (!raw) return null
          try {
            const p = JSON.parse(raw)
            return p?.token && p?.uuid ? p : null
          } catch { return null }
        },
        { timeout: AUTH_TIMEOUT_MS, polling: 500 },
      ).then(handle => handle.jsonValue() as Promise<{ token: string; uuid: string }>)
       .then(p => ({ ok: true as const, token: p.token, uuid: p.uuid })),

      // Fail fast: password error text appears
      page.waitForSelector(ERROR_SEL, { timeout: AUTH_TIMEOUT_MS })
        .then(el => el.textContent())
        .then(txt => ({ ok: false as const, reason: txt?.trim() ?? 'Contraseña no válida' })),

      // Fail fast: any visible error element with relevant text
      page.waitForFunction(
        () => {
          const els = document.querySelectorAll('[class*="error"], [class*="Error"], [class*="invalid"]')
          for (const el of Array.from(els)) {
            const txt = (el as HTMLElement).innerText?.toLowerCase() ?? ''
            if (txt.includes('contraseña') || txt.includes('válida') || txt.includes('incorrecta')) {
              return (el as HTMLElement).innerText.trim()
            }
          }
          return null
        },
        { timeout: AUTH_TIMEOUT_MS, polling: 800 },
      ).then(handle => handle.jsonValue() as Promise<string>)
       .then(reason => ({ ok: false as const, reason })),
    ])

    if (!outcome.ok) {
      throw new Error(`credenciales_invalidas: ${outcome.reason}`)
    }

    if (!outcome.token || !outcome.uuid) {
      throw new Error('Autenticación completada pero MO-user no encontrado en localStorage')
    }

    // Save storage state so reCAPTCHA cookies persist for next auth
    await context.storageState({ path: statePath })

    return {
      access_token: outcome.token,
      customer_id:  outcome.uuid,
    }
  } catch (err: any) {
    // Re-throw known errors as-is; wrap unexpected timeouts
    if (err.message?.startsWith('credenciales_invalidas')) throw err
    if (err.message?.includes('timeout') || err.message?.includes('Timeout')) {
      throw new Error('Timeout esperando respuesta de Mercadona. Verifica tus credenciales.')
    }
    throw err
  } finally {
    await browser?.close()
  }
}
