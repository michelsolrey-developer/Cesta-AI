// ─────────────────────────────────────────────
// backend/routes/mercadona.ts — Sesión, carrito y checkout de Mercadona
//
// /checkout/ok  /checkout/ko           Callbacks 3DS del banco
// /api/mercadona/sesion                Crear / consultar / cerrar sesión
// /api/mercadona/test-auth             Diagnóstico de auth directa
// /api/mercadona/checkout              Sincronizar carrito
// /api/mercadona/checkout/iniciar      Crear checkout + obtener direcciones
// /api/mercadona/checkout/direccion    Elegir dirección + obtener slots
// /api/mercadona/checkout/slot         Elegir slot + obtener tarjetas
// /api/mercadona/checkout/confirmar    Confirmar pedido (con 3DS si aplica)
// /api/mercadona/checkout/estado       Consultar estado tras 3DS
// ─────────────────────────────────────────────

import type { FastifyPluginAsync } from 'fastify'
import { verificarUsuario } from '../auth.js'
import { descifrarCredenciales } from '../crypto.js'
import { setPendingAuth, consumePendingAuth } from '../pendingAuths.js'

export const mercadonaRoutes: FastifyPluginAsync = async (app) => {

  // ── 3DS callbacks (bank redirects here after SCA) ────────────────────────

  app.post('/checkout/ok', async (req, reply) => {
    const rawBody = req.body as string
    console.log(`[3DS/ok] CECA callback body:`, rawBody)

    const params = new URLSearchParams(rawBody)
    const matchingData = params.get('Ds_Merchant_MatchingData') ?? ''
    const userId = await consumePendingAuth(matchingData)

    if (userId) {
      try {
        const { getValidSession } = await import('../mercadona/session.js')
        const { MERCADONA_BASE } = await import('../mercadona/cart.js')
        const session = await getValidSession(userId)

        if (session.checkoutId) {
          const confirmUrl = `${MERCADONA_BASE}/customers/${session.customerId}/checkouts/${session.checkoutId}/confirm/?wh=${session.wh}&lang=es`
          const confirmRes = await fetch(confirmUrl, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          })
          console.log(`[3DS/ok] second /confirm/ → HTTP ${confirmRes.status}`)

          if (confirmRes.status === 201) {
            const data = await confirmRes.json()
            const orderId = String(data.order_id ?? data.id ?? '')
            return reply.redirect(`/app?checkout_ok=1&orderId=${encodeURIComponent(orderId)}`)
          }
        }
      } catch (err: any) {
        console.error(`[3DS/ok] second confirm error:`, err.message)
      }
    }

    return reply.redirect('/app?checkout_ok=1')
  })

  app.post('/checkout/ko', async (req, reply) => {
    console.log(`[3DS/ko] CECA callback body:`, req.body)
    return reply.redirect('/app?checkout_ko=1')
  })

  // ── Sesión ────────────────────────────────────────────────────────────────

  app.post('/api/mercadona/sesion', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { email, password, name, lastName } = req.body as {
      email: string; password: string; name?: string; lastName?: string
    }

    if (!email || !password)
      return reply.status(400).send({ error: 'email y password requeridos' })

    const { createOrRefreshSession } = await import('../mercadona/session.js')
    const { almacenDesdePostal } = await import('../mercadona/search.js')
    const wh = almacenDesdePostal(user.codigo_postal || '28001')

    console.log(`[Sesión] Lanzando browser para ${user.email} → wh=${wh}`)

    try {
      const session = await createOrRefreshSession(
        user.id, email, password, wh,
        undefined,
        user.codigo_postal || '28001',
        name,
        lastName,
      )
      console.log(`[Sesión] Creada para ${user.email} → wh=${wh}, cartVersion=${session.cartVersion}`)
      return { ok: true, customerId: session.customerId, cartVersion: session.cartVersion }
    } catch (err: any) {
      console.error(`[Sesión] Error:`, err.message)
      if (err.message === 'recaptcha_blocked')
        return reply.status(503).send({ error: 'recaptcha_blocked', message: 'reCAPTCHA bloqueó el acceso. Contacta con soporte.' })
      if (err.message?.startsWith('credenciales_invalidas'))
        return reply.status(401).send({ error: 'credenciales_invalidas', message: err.message.replace('credenciales_invalidas: ', '') })
      if (err.message === 'cuenta no existe')
        return reply.status(400).send({ error: 'cuenta no existe', message: 'La cuenta no existe en Mercadona. Proporciona "name" y "lastName" para crear una cuenta nueva.' })
      return reply.status(400).send({ error: 'error_sesion', message: err.message })
    }
  })

  app.get('/api/mercadona/sesion', async (req) => {
    const user = await verificarUsuario(req)
    const { getSession, isSessionValid } = await import('../mercadona/session.js')
    const session = getSession(user.id)

    if (!session || !isSessionValid(session)) return { activa: false }
    return { activa: true, customerId: session.customerId, expiresAt: session.expiresAt }
  })

  app.delete('/api/mercadona/sesion', async (req) => {
    const user = await verificarUsuario(req)
    const { clearSession } = await import('../mercadona/session.js')
    clearSession(user.id)
    return { ok: true }
  })

  // ── Diagnóstico ───────────────────────────────────────────────────────────

  app.get('/api/mercadona/test-auth', async (req, reply) => {
    const user = await verificarUsuario(req)
    if (!user.credencialesEnc) return reply.status(400).send({ error: 'sin_credenciales' })

    const { almacenDesdePostal } = await import('../mercadona/search.js')
    const { MERCADONA_BASE } = await import('../mercadona/cart.js')

    const creds = descifrarCredenciales(user.credencialesEnc, user.id)
    const wh = almacenDesdePostal(user.codigo_postal || '28001')
    const url = `${MERCADONA_BASE}/auth/tokens/?lang=es&wh=${wh}`

    const t0 = Date.now()
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/plain, */*',
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Origin': 'https://tienda.mercadona.es',
        'Referer': 'https://tienda.mercadona.es/',
      },
      body: JSON.stringify({ email: creds.email, password: creds.password, recaptcha_token: '' }),
    })

    const rawBody = await res.text()
    let parsedBody: any
    try { parsedBody = JSON.parse(rawBody) } catch { parsedBody = rawBody }

    return { http_status: res.status, ok: res.ok, wh, latency_ms: Date.now() - t0, mercadona_response: parsedBody }
  })

  // ── Carrito ───────────────────────────────────────────────────────────────

  app.post('/api/mercadona/checkout', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { productos } = req.body as { productos: Array<{ product_id: string; quantity: number }> }

    if (!productos || productos.length === 0)
      return reply.status(400).send({ error: 'El carrito está vacío' })

    const { getCarritoMercadona, patchCarritoMercadona } = await import('../mercadona/cart.js')
    const { getValidSession, patchSession } = await import('../mercadona/session.js')

    let session
    try {
      session = await getValidSession(user.id)
    } catch {
      return reply.status(401).send({ error: 'sin_sesion', message: 'Inicia sesión en Mercadona primero' })
    }

    // Always fetch the live cart version immediately before patching.
    // Mercadona uses optimistic concurrency — a stale version causes a 409.
    try {
      const freshCart = await getCarritoMercadona(session.customerId, session.accessToken, session.wh)
      patchSession(user.id, { cartVersion: freshCart.version, cartId: freshCart.id })
      session = { ...session, cartVersion: freshCart.version, cartId: freshCart.id }
    } catch (err: any) {
      console.error(`[Checkout] Error leyendo versión del carrito:`, err.message)
      return reply.status(502).send({ error: 'error_carrito', message: err.message })
    }

    console.log(`[Checkout] ${user.email} → wh=${session.wh}, ${productos.length} productos, v=${session.cartVersion}`)

    try {
      const result = await patchCarritoMercadona(
        session.customerId, session.accessToken, session.wh,
        productos, session.cartVersion, fetch, session.cartId,
      )
      patchSession(user.id, { cartVersion: result.newVersion })
    } catch (err: any) {
      console.error(`[Checkout] Error en carrito:`, err.message)
      return reply.status(502).send({ error: 'error_carrito', message: err.message })
    }

    return { ok: true, checkoutUrl: `https://tienda.mercadona.es/checkout/` }
  })

  // ── Flujo de checkout ─────────────────────────────────────────────────────

  app.post('/api/mercadona/checkout/iniciar', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { getValidSession, patchSession, isCheckoutInFlight, acquireCheckoutLock, releaseCheckoutLock } = await import('../mercadona/session.js')

    let session
    try { session = await getValidSession(user.id) }
    catch { return reply.status(401).send({ error: 'sin_sesion' }) }

    if (isCheckoutInFlight(user.id))
      return reply.status(409).send({ error: 'checkout_en_progreso', message: 'Ya hay un checkout en curso, espera a que termine.' })

    acquireCheckoutLock(user.id)
    try {
      const { getCarritoMercadona } = await import('../mercadona/cart.js')
      const { crearCheckout, obtenerDirecciones, obtenerCheckout } = await import('../mercadona/checkout.js')

      console.log(`[Checkout/iniciar] customerId=${session.customerId} wh=${session.wh}`)
      const cart = await getCarritoMercadona(session.customerId, session.accessToken, session.wh)
      const { checkoutId } = await crearCheckout(session.customerId, session.accessToken, session.wh, { id: cart.id, lines: cart.lines })
      const [direcciones, checkoutState] = await Promise.all([
        obtenerDirecciones(session.customerId, session.accessToken, session.wh),
        obtenerCheckout(session.customerId, checkoutId, session.accessToken, session.wh),
      ])
      console.log(`[Checkout/iniciar] checkoutId=${checkoutId} direcciones=${direcciones.length} phoneSet=${checkoutState.phoneSet}`)
      patchSession(user.id, { checkoutId })
      return { checkoutId, direcciones, phoneSet: checkoutState.phoneSet }
    } catch (err: any) {
      console.error(`[Checkout/iniciar] ERROR:`, err.message)
      return reply.status(502).send({ error: err.message })
    } finally {
      releaseCheckoutLock(user.id)
    }
  })

  app.post('/api/mercadona/checkout/direccion', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { addressId, addressData } = req.body as { addressId: string; addressData?: any }
    if (!addressId) return reply.status(400).send({ error: 'addressId requerido' })

    const { getValidSession, patchSession } = await import('../mercadona/session.js')
    let session
    try { session = await getValidSession(user.id) }
    catch { return reply.status(401).send({ error: 'sin_sesion' }) }

    if (!session.checkoutId) return reply.status(400).send({ error: 'checkout no iniciado' })

    try {
      const { obtenerSlots } = await import('../mercadona/checkout.js')
      console.log(`[Checkout/direccion] addressId=${addressId}`)
      const slots = await obtenerSlots(session.customerId, addressId, session.accessToken, session.wh)
      console.log(`[Checkout/direccion] ${slots.length} slots devueltos`)
      patchSession(user.id, { selectedAddressId: addressId, selectedAddress: addressData ?? null })
      return { slots }
    } catch (err: any) {
      console.error(`[Checkout/direccion] ERROR:`, err.message)
      return reply.status(502).send({ error: err.message })
    }
  })

  app.post('/api/mercadona/checkout/slot', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { slotId, date, slotData } = req.body as { slotId: string; date: string; slotData?: any }
    if (!slotId) return reply.status(400).send({ error: 'slotId requerido' })

    const { getValidSession, patchSession } = await import('../mercadona/session.js')
    let session
    try { session = await getValidSession(user.id) }
    catch { return reply.status(401).send({ error: 'sin_sesion' }) }

    if (!session.checkoutId) return reply.status(400).send({ error: 'checkout no iniciado' })
    if (!session.selectedAddressId) return reply.status(400).send({ error: 'dirección no seleccionada' })

    try {
      const { actualizarEntrega, obtenerTarjetas } = await import('../mercadona/checkout.js')

      // Use full objects if available (from frontend), else fall back to ID-only objects
      const address = session.selectedAddress ?? { id: session.selectedAddressId, alias: '', street: '', city: '', postalCode: '' }
      const slot = slotData ?? { id: slotId, date, timeFrom: '', timeTo: '', price: 0 }

      console.log(`[Checkout/slot] slotId=${slotId} addressId=${session.selectedAddressId}`)
      await actualizarEntrega(session.customerId, session.checkoutId, address, slot, session.accessToken, session.wh)
      const tarjetas = await obtenerTarjetas(session.customerId, session.accessToken, session.wh)
      patchSession(user.id, { selectedSlotId: slotId, selectedDeliveryDate: date, selectedSlot: slotData ?? null })
      return { tarjetas }
    } catch (err: any) {
      console.error(`[Checkout/slot] ERROR:`, err.message)
      return reply.status(502).send({ error: err.message })
    }
  })

  app.post('/api/mercadona/checkout/telefono', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { phoneCountryCode, phoneNationalNumber } = req.body as { phoneCountryCode: string; phoneNationalNumber: string }
    if (!phoneNationalNumber) return reply.status(400).send({ error: 'phoneNationalNumber requerido' })

    const { getValidSession } = await import('../mercadona/session.js')
    let session
    try { session = await getValidSession(user.id) }
    catch { return reply.status(401).send({ error: 'sin_sesion' }) }

    if (!session.checkoutId) return reply.status(400).send({ error: 'checkout no iniciado' })

    try {
      const { establecerTelefono } = await import('../mercadona/checkout.js')
      const cc = phoneCountryCode || '34'
      console.log(`[Checkout/telefono] checkoutId=${session.checkoutId} phone=+${cc}${phoneNationalNumber}`)
      await establecerTelefono(session.customerId, session.checkoutId, cc, phoneNationalNumber, session.accessToken, session.wh)
      return { ok: true }
    } catch (err: any) {
      console.error(`[Checkout/telefono] ERROR:`, err.message)
      return reply.status(502).send({ error: err.message })
    }
  })

  app.post('/api/mercadona/checkout/nueva-tarjeta', async (req, reply) => {
    const user = await verificarUsuario(req)

    const { getValidSession } = await import('../mercadona/session.js')
    let session
    try { session = await getValidSession(user.id) }
    catch { return reply.status(401).send({ error: 'sin_sesion' }) }

    if (!session.checkoutId) return reply.status(400).send({ error: 'checkout no iniciado' })

    // ok/ko redirect to Mercadona's own SCA pages so the bank redirect works correctly.
    // checkout_auto_confirm=yes means Mercadona auto-confirms the order after card verification.
    const okUrl = 'https://tienda.mercadona.es/sca_token_authn_ok.html'
    const koUrl = 'https://tienda.mercadona.es/sca_token_authn_ko.html'

    try {
      const { agregarTarjetaNueva } = await import('../mercadona/checkout.js')
      console.log(`[Checkout/nueva-tarjeta] checkoutId=${session.checkoutId}`)
      const result = await agregarTarjetaNueva(session.customerId, session.checkoutId, session.accessToken, session.wh, okUrl, koUrl)
      return result
    } catch (err: any) {
      console.error(`[Checkout/nueva-tarjeta] ERROR:`, err.message)
      return reply.status(502).send({ error: err.message })
    }
  })

  app.post('/api/mercadona/checkout/confirmar', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { cardId, browser } = (req.body as any) ?? {}

    const { getValidSession, patchSession } = await import('../mercadona/session.js')
    let session
    try { session = await getValidSession(user.id) }
    catch { return reply.status(401).send({ error: 'sin_sesion' }) }

    if (!session.checkoutId) return reply.status(400).send({ error: 'checkout no iniciado' })

    const { confirmarPedido, seleccionarTarjeta } = await import('../mercadona/checkout.js')

    if (cardId) {
      try {
        await seleccionarTarjeta(session.customerId, session.checkoutId, cardId, session.accessToken, session.wh)
        patchSession(user.id, { selectedCardId: cardId })
      } catch (err: any) {
        console.error(`[Checkout/confirmar] seleccionarTarjeta ERROR:`, err.message)
        return reply.status(502).send({ error: err.message })
      }
    }

    const host = req.headers.host || 'localhost:3000'
    const protocol = host.startsWith('localhost') ? 'http' : 'https'
    const base = `${protocol}://${host}`
    const okUrl = `${base}/checkout/ok`
    const koUrl = `${base}/checkout/ko`

    try {
      console.log(`[Checkout/confirmar] checkoutId=${session.checkoutId}`)
      const result = await confirmarPedido(session.customerId, session.checkoutId, session.accessToken, session.wh, okUrl, koUrl, fetch, browser)

      if (result.authRequired && result.authParams?.Ds_Merchant_MatchingData) {
        await setPendingAuth(result.authParams.Ds_Merchant_MatchingData, user.id)
        console.log(`[Checkout/confirmar] SCA pending, matchingData=${result.authParams.Ds_Merchant_MatchingData}`)
      }

      return result
    } catch (err: any) {
      console.error(`[Checkout/confirmar] ERROR:`, err.message)
      return reply.status(502).send({ error: err.message })
    }
  })

  app.get('/api/mercadona/checkout/estado', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { getValidSession } = await import('../mercadona/session.js')

    let session
    try { session = await getValidSession(user.id) }
    catch { return reply.status(401).send({ error: 'sin_sesion' }) }

    if (!session.checkoutId) return reply.status(400).send({ error: 'checkout no iniciado' })

    try {
      const { obtenerEstadoCheckout } = await import('../mercadona/checkout.js')
      const estado = await obtenerEstadoCheckout(session.customerId, session.checkoutId, session.accessToken, session.wh)
      console.log(`[Checkout/estado] status=${estado.status} orderId=${estado.orderId}`)
      return estado
    } catch (err: any) {
      console.error(`[Checkout/estado] ERROR:`, err.message)
      return reply.status(502).send({ error: err.message })
    }
  })

  // ── Registro de cuenta Mercadona ─────────────────────────────────────────

  /**
   * POST /api/mercadona/registrar
   * Crea una cuenta nueva en Mercadona y abre sesión inmediatamente.
   *
   * Body: { name, lastName, email, password, postalCode }
   *
   * En caso de éxito guarda las credenciales cifradas en el perfil del usuario
   * y crea una sesión activa, igual que /api/mercadona/sesion.
   */
  app.post('/api/mercadona/registrar', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { name, lastName, email, password, postalCode } = req.body as {
      name: string; lastName: string; email: string
      password: string; postalCode: string
    }

    if (!name || !lastName || !email || !password || !postalCode)
      return reply.status(400).send({ error: 'Todos los campos son obligatorios: name, lastName, email, password, postalCode' })

    const { createMercadonaAccount } = await import('../mercadona/register.js')
    const { almacenDesdePostal } = await import('../mercadona/search.js')
    const { getCarritoMercadona, MERCADONA_BASE: BASE } = await import('../mercadona/cart.js')
    const { cifrarCredenciales } = await import('../crypto.js')
    const { db, users } = await import('../database.js')
    const { eq } = await import('drizzle-orm')
    const { SESSION_TTL_MS } = await import('../mercadona/session.js')

    const wh = almacenDesdePostal(postalCode)

    console.log(`[Registrar] Creando cuenta Mercadona para ${email} wh=${wh}`)

    let result
    try {
      result = await createMercadonaAccount({ name, lastName, email, password, postalCode, wh })
    } catch (err: any) {
      console.error(`[Registrar] Error:`, err.message)
      if (err.message === 'email_ya_registrado')
        return reply.status(409).send({ error: 'email_ya_registrado', message: 'Este email ya tiene una cuenta en Mercadona.' })
      return reply.status(502).send({ error: 'error_registro', message: err.message })
    }

    // Save encrypted credentials on the CESTA user profile
    const credencialesEnc = cifrarCredenciales({ email, password }, user.id)
    await db.update(users).set({ credencialesEnc, codigo_postal: postalCode }).where(eq(users.id, user.id))

    // Open an in-memory session immediately (no browser needed)
    try {
      const { _setSession } = await import('../mercadona/session.js')
      const cart = await getCarritoMercadona(result.customerId, result.accessToken, wh)
      _setSession(user.id, {
        accessToken:       result.accessToken,
        customerId:        result.customerId,
        wh,
        expiresAt:         Date.now() + SESSION_TTL_MS,
        cartVersion:       cart.version,
        cartId:            cart.id,
        checkoutId:        null,
        selectedAddressId: null,
        selectedSlotId:    null,
        selectedDeliveryDate: null,
        selectedCardId:    null,
        selectedAddress:   null,
        selectedSlot:      null,
        credsEnc:          credencialesEnc,
        refreshToken:      result.refreshToken,
      })
      console.log(`[Registrar] Sesión abierta customerId=${result.customerId} wh=${wh}`)
    } catch (err: any) {
      // Non-fatal: account was created, session open can be retried via /sesion
      console.warn(`[Registrar] Cuenta creada pero sesión no abierta:`, err.message)
    }

    return {
      ok: true,
      customerId: result.customerId,
      customer:   result.customer,
    }
  })

  // ── Utilidades ────────────────────────────────────────────────────────────

  app.get('/test-mercadona', async (req) => {
    const { buscarProductoMercadona } = await import('../mercadona/search.js')
    const q = (req.query as any).q || 'leche'
    return { query: q, result: await buscarProductoMercadona(q) }
  })

  app.get('/api/mercadona/checkout/debug', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { getValidSession } = await import('../mercadona/session.js')
    const session = await getValidSession(user.id)
    if (!session.checkoutId) return reply.status(400).send({ error: 'checkout no iniciado' })

    const { chromium } = await import('playwright')
    const { existsSync } = await import('fs')
    const { join } = await import('path')

    const statePath = join(process.cwd(), 'backend', 'mercadona', 'sessions', `${user.id}.json`)
    if (!existsSync(statePath)) return reply.status(400).send({ error: 'sin_estado_browser' })

    const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
    const intercepted: string[] = []

    try {
      const context = await browser.newContext({ storageState: statePath, locale: 'es-ES', timezoneId: 'Europe/Madrid' })
      const page = await context.newPage()

      page.on('request', req => {
        const url = req.url()
        if (url.includes('tienda.mercadona.es/api') && !url.includes('analytics') && !url.includes('gtm')) {
          intercepted.push(`${req.method()} ${url}`)
        }
      })

      await page.goto(`https://tienda.mercadona.es/checkout/${session.checkoutId}`, {
        waitUntil: 'networkidle', timeout: 30_000,
      })

      const dateChip = page.locator('[class*="date"], [class*="chip"], [class*="day"]').first()
      if (await dateChip.count() > 0) {
        await dateChip.click()
        await page.waitForTimeout(3000)
      }

      return { checkoutId: session.checkoutId, apiCalls: intercepted }
    } finally {
      await browser.close()
    }
  })
}
