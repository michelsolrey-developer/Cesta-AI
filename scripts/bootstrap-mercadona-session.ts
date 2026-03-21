#!/usr/bin/env tsx
/**
 * bootstrap-mercadona-session.ts
 *
 * Seeds Mercadona reCAPTCHA-trusted cookies into Supabase for every user
 * that has saved Mercadona credentials. Run this locally (Mac) — the headed
 * browser passes reCAPTCHA naturally; Render's headless Chromium does not.
 *
 * Usage:
 *   npm run bootstrap:mercadona           # all users with credentials
 *   npm run bootstrap:mercadona -- --user-id <uuid>   # single user
 *
 * Requires .credentials file with DATABASE_URL and ENCRYPTION_KEY.
 */

import { chromium, type BrowserContext, type Page } from 'playwright'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { eq, isNotNull } from 'drizzle-orm'
import { pgTable, uuid, text } from 'drizzle-orm/pg-core'
import { createDecipheriv, scryptSync } from 'crypto'
import { createInterface } from 'readline'
import { readFileSync, existsSync } from 'fs'
import { join } from 'path'

// ── Load .credentials env file ──────────────────────────────────────────────

function loadCredentialsFile() {
  const paths = [
    join(process.cwd(), '.credentials'),
    join(process.cwd(), '..', '.credentials'),
  ]
  for (const p of paths) {
    if (existsSync(p)) {
      for (const line of readFileSync(p, 'utf-8').split('\n')) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('#')) continue
        const idx = trimmed.indexOf('=')
        if (idx === -1) continue
        const key = trimmed.slice(0, idx).trim()
        const val = trimmed.slice(idx + 1).trim()
        if (!process.env[key]) process.env[key] = val
      }
      console.log(`Loaded env from ${p}\n`)
      return
    }
  }
  console.warn('No .credentials file found — relying on existing env vars\n')
}

loadCredentialsFile()

// ── DB schema ────────────────────────────────────────────────────────────────

const users = pgTable('users', {
  id: uuid('id').primaryKey(),
  email: text('email'),
  credencialesEnc: text('credenciales_enc'),
  mercadonaSessionState: text('mercadona_session_state'),
})

// ── Crypto (mirrors backend/crypto.ts) ──────────────────────────────────────

function descifrar(cifrado: string, userId: string): { email: string; password: string } {
  const masterKey = process.env.ENCRYPTION_KEY || 'clave_por_defecto_cambiar_en_produccion'
  const clave = scryptSync(masterKey, userId, 32) as Buffer
  const [ivHex, authTagHex, datosHex] = cifrado.split(':')
  const iv = Buffer.from(ivHex, 'hex')
  const authTag = Buffer.from(authTagHex, 'hex')
  const datos = Buffer.from(datosHex, 'hex')
  const decipher = createDecipheriv('aes-256-gcm', clave, iv)
  decipher.setAuthTag(authTag)
  const out = Buffer.concat([decipher.update(datos), decipher.final()])
  return JSON.parse(out.toString('utf8'))
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag)
  return idx !== -1 ? process.argv[idx + 1] : undefined
}

function waitForEnter(prompt: string): Promise<void> {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((resolve) => rl.question(prompt, () => { rl.close(); resolve() }))
}

// ── Login logic ──────────────────────────────────────────────────────────────

async function loginAndCapture(
  context: BrowserContext,
  email: string,
  password: string,
): Promise<string> {
  const page = await context.newPage()

  await page.goto('https://tienda.mercadona.es', { waitUntil: 'domcontentloaded', timeout: 30_000 })

  // Cookie consent
  try {
    await page.locator('button:has-text("Aceptar")').waitFor({ timeout: 5_000 })
    await page.locator('button:has-text("Aceptar")').click({ force: true })
  } catch { /* not shown */ }

  // Postal code modal
  try {
    await page.locator('input[name="postalCode"]').waitFor({ timeout: 5_000 })
    await page.locator('input[name="postalCode"]').fill('28001', { force: true } as any)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(2_000)
  } catch { /* not shown */ }

  // Already logged in?
  const moUser = await page.evaluate(() => localStorage.getItem('MO-user'))
  if (moUser) {
    try {
      const parsed = JSON.parse(moUser)
      if (parsed?.token) {
        console.log('  ✓ Already logged in')
        const state = JSON.stringify(await context.storageState())
        await page.close()
        return state
      }
    } catch { /* continue to login */ }
  }

  // Try automated login
  const autoFilled = await tryAutoLogin(page, email, password)

  if (!autoFilled) {
    console.log('  ⚠️  Auto-login failed. Log in manually in the browser window.')
    console.log('  Press ENTER here once you are logged in…')
    await waitForEnter('')
  } else {
    console.log('  Waiting for login confirmation (up to 90s)…')
    try {
      await page.waitForFunction(
        () => {
          const raw = localStorage.getItem('MO-user')
          if (!raw) return false
          try { const p = JSON.parse(raw); return !!(p?.token && p?.uuid) } catch { return false }
        },
        { timeout: 90_000 },
      )
    } catch {
      console.log('  ⚠️  Timed out waiting for login. Log in manually and press ENTER…')
      await waitForEnter('')
    }
  }

  const state = JSON.stringify(await context.storageState())
  await page.close()
  return state
}

async function tryAutoLogin(page: Page, email: string, password: string): Promise<boolean> {
  try {
    // Open login dropdown
    const trigger = page.locator('button.drop-down__trigger').filter({ hasText: /dentif/i })
    await trigger.waitFor({ timeout: 5_000 })
    await trigger.click()
    await page.waitForTimeout(800)
  } catch {
    try {
      const link = page.locator('a, button').filter({ hasText: /iniciar.ses|entrar|login|identif/i }).first()
      await link.waitFor({ timeout: 5_000 })
      await link.click({ force: true })
      await page.waitForTimeout(800)
    } catch { return false }
  }

  // Click green button inside dropdown
  try {
    const greenBtn = page.locator([
      'button.button-primary-small',
      'button.button-primary',
      'button:has-text("Iniciar sesión")',
      'button:has-text("Entrar")',
    ].join(', ')).first()
    await greenBtn.waitFor({ timeout: 5_000 })
    await greenBtn.click({ force: true })
    await page.waitForTimeout(800)
  } catch { /* may have gone straight to email form */ }

  // Fill email
  try {
    const emailInput = page.locator('input[name="email"], input[type="email"]').first()
    await emailInput.waitFor({ timeout: 8_000 })
    await emailInput.fill(email, { force: true } as any)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(800)
  } catch { return false }

  // Fill password
  try {
    const pwInput = page.locator('input[type="password"], input[name="password"]').first()
    await pwInput.waitFor({ timeout: 10_000 })
    await pwInput.fill(password, { force: true } as any)
    await page.keyboard.press('Enter')
    return true
  } catch { return false }
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('=== Mercadona Session Bootstrap ===\n')

  if (!process.env.DATABASE_URL) {
    console.error('ERROR: DATABASE_URL not set. Check your .credentials file.')
    process.exit(1)
  }

  const client = postgres(process.env.DATABASE_URL!, { prepare: false })
  const db = drizzle(client)

  const filterUserId = getArg('--user-id')

  // Fetch users with Mercadona credentials saved
  const rows = filterUserId
    ? await db.select().from(users).where(eq(users.id, filterUserId))
    : await db.select().from(users).where(isNotNull(users.credencialesEnc))

  const targets = rows.filter((r) => r.credencialesEnc)

  if (targets.length === 0) {
    console.log('No users with saved Mercadona credentials found.')
    await client.end()
    return
  }

  console.log(`Found ${targets.length} user(s) to bootstrap.\n`)

  for (const user of targets) {
    console.log(`── User: ${user.email ?? user.id}`)

    let creds: { email: string; password: string }
    try {
      creds = descifrar(user.credencialesEnc!, user.id)
    } catch (err) {
      console.log(`  ✗ Could not decrypt credentials: ${err instanceof Error ? err.message : err}\n`)
      continue
    }

    console.log(`  Email: ${creds.email}`)

    const browser = await chromium.launch({ headless: false, args: ['--no-sandbox'] })
    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      viewport: { width: 1280, height: 900 },
      locale: 'es-ES',
      timezoneId: 'Europe/Madrid',
    })

    try {
      const stateJson = await loginAndCapture(context, creds.email, creds.password)
      await db.update(users).set({ mercadonaSessionState: stateJson }).where(eq(users.id, user.id))
      console.log(`  ✓ Cookies saved to Supabase\n`)
    } catch (err) {
      console.log(`  ✗ Failed: ${err instanceof Error ? err.message : err}\n`)
    } finally {
      await browser.close()
    }
  }

  await client.end()
  console.log('Done.')
}

main().catch((err) => { console.error(err); process.exit(1) })
