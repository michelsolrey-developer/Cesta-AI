#!/usr/bin/env tsx
/**
 * bootstrap-mercadona-session.ts
 *
 * Run this script locally (ONCE) to seed Mercadona reCAPTCHA-trusted cookies
 * into Supabase so the production server can skip the browser login entirely.
 *
 * Why: Render's Playwright is blocked by reCAPTCHA Enterprise because headless
 * Chromium has a low trust score. A headed browser on your Mac has a high trust
 * score. This script logs in locally, captures the storage state (cookies + localStorage),
 * and saves it to the `mercadona_session_state` column for your user ID.
 *
 * Usage:
 *   npx tsx scripts/bootstrap-mercadona-session.ts
 *
 * Required env vars (loaded from .credentials automatically):
 *   DATABASE_URL, ENCRYPTION_KEY
 *
 * The script will ask for your Mercadona email + password interactively
 * unless you pass them via args: --email foo@bar.com --password yourpass --user-id <uuid>
 *
 * Get your user ID from Supabase Auth dashboard → Users table.
 */

import { chromium } from 'playwright'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { eq } from 'drizzle-orm'
import { pgTable, uuid, text } from 'drizzle-orm/pg-core'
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
      const lines = readFileSync(p, 'utf-8').split('\n')
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('#')) continue
        const idx = trimmed.indexOf('=')
        if (idx === -1) continue
        const key = trimmed.slice(0, idx).trim()
        const val = trimmed.slice(idx + 1).trim()
        if (!process.env[key]) process.env[key] = val
      }
      console.log(`Loaded env from ${p}`)
      return
    }
  }
  console.warn('No .credentials file found — relying on existing env vars')
}

loadCredentialsFile()

// ── Minimal DB schema (only what we need) ───────────────────────────────────

const users = pgTable('users', {
  id: uuid('id').primaryKey(),
  mercadonaSessionState: text('mercadona_session_state'),
})

// ── Prompts ──────────────────────────────────────────────────────────────────

function ask(question: string, hidden = false): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((resolve) => {
    if (hidden) {
      // Don't echo password
      process.stdout.write(question)
      process.stdin.setRawMode?.(true)
      let answer = ''
      process.stdin.on('data', function handler(ch) {
        const char = ch.toString()
        if (char === '\n' || char === '\r') {
          process.stdin.setRawMode?.(false)
          process.stdin.removeListener('data', handler)
          process.stdout.write('\n')
          rl.close()
          resolve(answer)
        } else if (char === '\x7f' || char === '\b') {
          if (answer.length > 0) {
            answer = answer.slice(0, -1)
            process.stdout.write('\b \b')
          }
        } else {
          answer += char
          process.stdout.write('*')
        }
      })
    } else {
      rl.question(question, (ans) => {
        rl.close()
        resolve(ans.trim())
      })
    }
  })
}

// ── Parse CLI args ───────────────────────────────────────────────────────────

function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag)
  return idx !== -1 ? process.argv[idx + 1] : undefined
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\n=== Mercadona Session Bootstrap ===\n')
  console.log('This script logs in to Mercadona locally (headed browser) and')
  console.log('saves the reCAPTCHA-trusted cookies to Supabase so your')
  console.log('production server can skip the browser login.\n')

  if (!process.env.DATABASE_URL) {
    console.error('ERROR: DATABASE_URL is not set. Check your .credentials file.')
    process.exit(1)
  }

  const userId  = getArg('--user-id')  ?? await ask('Your Supabase user ID (UUID): ')
  const email    = getArg('--email')   ?? await ask('Mercadona email: ')
  const password = getArg('--password') ?? await ask('Mercadona password: ', true)
  const wh       = getArg('--wh')      ?? '304'  // Mercadona warehouse (default Madrid)

  if (!userId || !email || !password) {
    console.error('ERROR: user-id, email, and password are required.')
    process.exit(1)
  }

  console.log(`\nLaunching headed Chromium for ${email}…`)
  console.log('A browser window will open. Complete any CAPTCHA if prompted.\n')

  const browser = await chromium.launch({
    headless: false,
    args: ['--no-sandbox'],
  })

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 900 },
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
  })

  const page = await context.newPage()

  try {
    await page.goto('https://tienda.mercadona.es', { waitUntil: 'domcontentloaded', timeout: 30_000 })

    // Accept cookie consent if shown
    try {
      const acceptBtn = page.locator('button:has-text("Aceptar")')
      await acceptBtn.waitFor({ timeout: 5_000 })
      await acceptBtn.click({ force: true })
      console.log('Accepted cookie consent')
    } catch { /* not shown */ }

    // Set postal code if modal appears
    try {
      const postalInput = page.locator('input[name="postalCode"]')
      await postalInput.waitFor({ timeout: 5_000 })
      await postalInput.fill('28001', { force: true } as any)
      await page.keyboard.press('Enter')
      console.log('Set postal code to 28001')
      await page.waitForTimeout(2_000)
    } catch { /* not shown */ }

    // Check if already logged in
    const moUser = await page.evaluate(() => localStorage.getItem('MO-user'))
    if (moUser) {
      const parsed = JSON.parse(moUser)
      if (parsed?.token) {
        console.log('Already logged in! Capturing storage state…')
        const stateJson = JSON.stringify(await context.storageState())
        await saveToSupabase(userId, stateJson)
        console.log('\n✓ Done! Storage state saved to Supabase.')
        await browser.close()
        return
      }
    }

    // Trigger login flow — try dropdown trigger first, fall back to any login link
    let loginTriggered = false
    try {
      const loginBtn = page.locator('button.drop-down__trigger').filter({ hasText: /dentif/i })
      await loginBtn.waitFor({ timeout: 5_000 })
      await loginBtn.click()
      await page.waitForTimeout(800)
      loginTriggered = true
    } catch { /* try next */ }

    if (!loginTriggered) {
      try {
        const loginLink = page.locator('a, button').filter({ hasText: /iniciar.ses|entrar|login|identif/i }).first()
        await loginLink.waitFor({ timeout: 5_000 })
        await loginLink.click({ force: true })
        await page.waitForTimeout(800)
        loginTriggered = true
      } catch { /* fall through to manual */ }
    }

    // Try to click the green "Iniciar sesión" / "Entrar" button inside the dropdown
    try {
      const greenBtn = page.locator([
        'button.button-primary-small',
        'button.button-primary',
        'button:has-text("Iniciar sesión")',
        'button:has-text("Entrar")',
        'a:has-text("Iniciar sesión")',
      ].join(', ')).first()
      await greenBtn.waitFor({ timeout: 5_000 })
      await greenBtn.click({ force: true })
      await page.waitForTimeout(800)
    } catch { /* might have gone directly to email form */ }

    // Fill email if input is present
    const emailInput = page.locator('input[name="email"], input[type="email"]').first()
    try {
      await emailInput.waitFor({ timeout: 8_000 })
      await emailInput.fill(email, { force: true } as any)
      await page.keyboard.press('Enter')
      await page.waitForTimeout(800)
    } catch {
      // If auto-fill failed, fall through to manual login
      console.log('\n⚠️  Could not auto-fill email. Please log in manually in the browser window.')
      console.log('Press ENTER in this terminal once you are logged in…')
      await ask('')
      const stateJson = JSON.stringify(await context.storageState())
      await saveToSupabase(userId, stateJson)
      console.log('\n✓ Done! Storage state saved to Supabase.')
      await browser.close()
      return
    }

    // Fill password
    const pwInput = page.locator('input[type="password"], input[name="password"]').first()
    try {
      await pwInput.waitFor({ timeout: 10_000 })
      await pwInput.fill(password, { force: true } as any)
    } catch {
      console.log('\n⚠️  Could not auto-fill password. Please complete login manually in the browser.')
      console.log('Press ENTER in this terminal once you are logged in…')
      await ask('')
      const stateJson = JSON.stringify(await context.storageState())
      await saveToSupabase(userId, stateJson)
      console.log('\n✓ Done! Storage state saved to Supabase.')
      await browser.close()
      return
    }

    console.log('\nSubmitting login — complete any CAPTCHA challenge in the browser if it appears…')
    await page.keyboard.press('Enter')

    // Wait for successful login (up to 90s for manual CAPTCHA)
    console.log('Waiting for login confirmation (up to 90 seconds)…')
    await page.waitForFunction(
      () => {
        const raw = localStorage.getItem('MO-user')
        if (!raw) return false
        try { const p = JSON.parse(raw); return !!(p?.token && p?.uuid) } catch { return false }
      },
      { timeout: 90_000 },
    )

    console.log('Login successful! Capturing storage state…')
    const stateJson = JSON.stringify(await context.storageState())
    await saveToSupabase(userId, stateJson)
    console.log('\n✓ Done! Storage state saved to Supabase.')
    console.log('Your production server will now load these cookies on the next login attempt.')
    console.log('The cookies are valid for ~30 days before needing a refresh.\n')
  } catch (err) {
    console.error('\nERROR:', err instanceof Error ? err.message : err)
    process.exit(1)
  } finally {
    await browser.close()
  }
}

async function saveToSupabase(userId: string, stateJson: string) {
  const client = postgres(process.env.DATABASE_URL!, { prepare: false })
  const db = drizzle(client)
  try {
    await db.update(users)
      .set({ mercadonaSessionState: stateJson })
      .where(eq(users.id, userId))
    console.log(`Saved storage state for user ${userId}`)
  } finally {
    await client.end()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
