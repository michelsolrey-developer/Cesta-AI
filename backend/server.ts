// ─────────────────────────────────────────────
// backend/server.ts — Servidor principal de Cesta AI
//
// Este archivo es el "camarero" del restaurante.
// Recibe todas las peticiones HTTP, las procesa
// y devuelve respuestas en formato JSON.
//
// Puerto: 3000 (http://localhost:3000)
// ─────────────────────────────────────────────

import Fastify from 'fastify'
import fastifyStatic from '@fastify/static'
import { join } from 'path'
import { eq, and } from 'drizzle-orm'
import { createClient } from '@supabase/supabase-js'

// Importaciones internas del proyecto
import { db, users, listasCompra, compras } from './database.js'
import { compraQueue } from './queue.js'
import { cifrarCredenciales } from './crypto.js'
import type { JobCompra } from './definiciones.js'

// ─────────────────────────────────────────────
// CONFIGURACIÓN DEL SERVIDOR
// ─────────────────────────────────────────────

const app = Fastify({ logger: true })

// Servir archivos estáticos desde la carpeta frontend/
// Cuando alguien accede a /login.html, sirve frontend/login.html
app.register(fastifyStatic, {
  root: join(process.cwd(), 'frontend'),
})

// Redirigir la raíz / a la app principal
app.get('/', async (req, reply) => {
  return reply.redirect('/app.html')
})

// Accept form-urlencoded bodies (bank 3DS callbacks send this content type)
app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, _body, done) => {
  done(null, _body)
})

// In-memory map: Ds_Merchant_MatchingData → userId
// Populated when a 202 SCA response is received; consumed by /checkout/ok
const pendingAuths = new Map<string, string>()

// 3DS payment callback — bank POSTs here after SCA authentication
// After CECA confirms (Ds_Response=K), call Mercadona's /confirm/ a second time
// to finalize the order (the first call returned 202/SCA-pending).
app.post('/checkout/ok', async (req, reply) => {
  const rawBody = req.body as string
  console.log(`[3DS/ok] CECA callback body:`, rawBody)

  const params = new URLSearchParams(rawBody)
  const matchingData = params.get('Ds_Merchant_MatchingData') ?? ''
  const userId = pendingAuths.get(matchingData)

  if (userId) {
    pendingAuths.delete(matchingData)
    try {
      const { getValidSession } = await import('./mercadona_session_store.js')
      const { MERCADONA_BASE } = await import('./mercadona_cart.js')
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
          return reply.redirect(`/app.html?checkout_ok=1&orderId=${encodeURIComponent(orderId)}`)
        }
      }
    } catch (err: any) {
      console.error(`[3DS/ok] second confirm error:`, err.message)
    }
  }

  return reply.redirect('/app.html?checkout_ok=1')
})

app.post('/checkout/ko', async (req, reply) => {
  console.log(`[3DS/ko] CECA callback body:`, req.body)
  return reply.redirect('/app.html?checkout_ko=1')
})

// ─────────────────────────────────────────────
// AUTENTICACIÓN CON SUPABASE
//
// Cada petición al API debe incluir un token JWT
// en la cabecera: Authorization: Bearer <token>
//
// Este middleware verifica que el token es válido
// y devuelve los datos del usuario autenticado.
// ─────────────────────────────────────────────

async function verificarUsuario(req: any) {
  // 1. Leer la cabecera Authorization
  const auth = req.headers.authorization
  if (!auth) throw { statusCode: 401, message: 'No autorizado - falta el token' }

  // 2. Extraer el token (quitar "Bearer ")
  const token = auth.replace('Bearer ', '')

  // 3. Verificar el token con Supabase usando la Service Key
  const supabase = createClient(
    process.env.SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_KEY || ''
  )
  const { data: { user }, error } = await supabase.auth.getUser(token)
  if (error || !user) throw { statusCode: 401, message: 'Token inválido o expirado' }

  // 4. Buscar el usuario en nuestra base de datos (por id o por email)
  let [dbUser] = await db.select().from(users).where(eq(users.id, user.id))
  if (!dbUser) {
    [dbUser] = await db.select().from(users).where(eq(users.email, user.email!))
  }

  // 5. Si no existe en nuestra BD, crearlo automáticamente
  if (!dbUser) {
    const [nuevo] = await db.insert(users).values({
      id: user.id,
      email: user.email!,
      codigo_postal: '',
      supermercado_pref: 'mercadona',
    } as any).onConflictDoNothing().returning()
    dbUser = nuevo
  }

  return dbUser
}

// ─────────────────────────────────────────────
// RUTAS DE SALUD
// GET /health — Verificar que el servidor está vivo
// ─────────────────────────────────────────────

app.get('/health', async () => ({
  ok: true,
  ts: new Date().toISOString(),
  version: '1.0.0'
}))

// GET /test-mercadona?q=leche — Probar búsqueda en Mercadona
app.get('/test-mercadona', async (req) => {
  const { buscarProductoMercadona } = await import('./mercadona.js')
  const q = (req.query as any).q || 'leche'
  const result = await buscarProductoMercadona(q)
  return { query: q, result }
})

// ─────────────────────────────────────────────
// RUTAS DE LISTAS DE LA COMPRA
// ─────────────────────────────────────────────

// GET /api/listas — Obtener todas las listas del usuario
app.get('/api/listas', async (req) => {
  const user = await verificarUsuario(req)
  return db.select().from(listasCompra).where(eq(listasCompra.userId, user.id))
})

// POST /api/listas — Crear una lista nueva
// Si viene "pedidoLibre" (texto en lenguaje natural),
// Claude lo interpreta y genera los items automáticamente
app.post('/api/listas', async (req, reply) => {
  const user = await verificarUsuario(req)
  const body = req.body as any

  // Interpretar pedido en lenguaje natural con Claude
  let items = body.items || []
  if (body.pedidoLibre) {
    const { interpretarPedido } = await import('./agent/claude_agent.js')
    items = await interpretarPedido(body.pedidoLibre, user.codigo_postal || '28001')
  }

  // Guardar la lista en la base de datos
  const [nueva] = await db.insert(listasCompra).values({
    userId: user.id,
    nombre: body.nombre,
    items: items,
    esRecurrente: body.esRecurrente ?? false,
    frecuenciaDias: body.frecuenciaDias,
    notificarAntesDias: body.notificarAntesDias ?? 1,
    proximaEjecucion: body.proximaEjecucion ? new Date(body.proximaEjecucion) : undefined,
  }).returning()

  return reply.status(201).send(nueva)
})

// DELETE /api/listas/:id — Eliminar una lista
app.delete('/api/listas/:id', async (req, reply) => {
  const user = await verificarUsuario(req)
  const { id } = req.params as { id: string }

  const [eliminada] = await db.delete(listasCompra)
    .where(and(
      eq(listasCompra.id, id),
      eq(listasCompra.userId, user.id),
    ))
    .returning()

  if (!eliminada) return reply.status(404).send({ error: 'Lista no encontrada' })
  return reply.status(204).send()
})

// PATCH /api/listas/:id — Modificar una lista existente
app.patch('/api/listas/:id', async (req, reply) => {
  const user = await verificarUsuario(req)
  const { id } = req.params as { id: string }
  const body = req.body as any

  const [actualizada] = await db.update(listasCompra)
    .set(body)
    .where(and(
      eq(listasCompra.id, id),
      eq(listasCompra.userId, user.id),
    ))
    .returning()

  if (!actualizada) return reply.status(404).send({ error: 'Lista no encontrada' })
  return actualizada
})

// ─────────────────────────────────────────────
// RUTAS DE COMPRAS
// ─────────────────────────────────────────────

// POST /api/compras — Ejecutar una compra
app.post('/api/compras', async (req, reply) => {
  const user = await verificarUsuario(req)
  const { listaId } = req.body as { listaId: string }

  // Verificar que la lista existe y pertenece al usuario
  const [lista] = await db.select()
    .from(listasCompra)
    .where(and(
      eq(listasCompra.id, listaId),
      eq(listasCompra.userId, user.id),
    ))
  if (!lista) return reply.status(404).send({ error: 'Lista no encontrada' })

  // Añadir la compra a la cola de Redis
  const job = await compraQueue.add('ejecutar-compra', {
    userId: user.id,
    listaId,
    supermercado: user.supermercado_pref ?? 'mercadona',
    codigoPostal: user.codigo_postal ?? '',
    modoEjecucion: 'manual',
  } satisfies JobCompra)

  // Registrar la compra en la base de datos
  await db.insert(compras).values({
    userId: user.id,
    listaId,
    supermercado: user.supermercado_pref,
    estado: 'pendiente',
    jobId: job.id,
  })

  return reply.status(202).send({ jobId: job.id, estado: 'pendiente' })
})

// GET /api/compras/:jobId — Consultar estado de una compra
app.get('/api/compras/:jobId', async (req, reply) => {
  const user = await verificarUsuario(req)
  const { jobId } = req.params as { jobId: string }

  const [compra] = await db.select()
    .from(compras)
    .where(and(eq(compras.jobId, jobId), eq(compras.userId, user.id)))

  if (!compra) return reply.status(404).send({ error: 'Compra no encontrada' })
  return compra
})

// GET /api/compras — Historial de compras del usuario
app.get('/api/compras', async (req) => {
  const user = await verificarUsuario(req)
  return db.select().from(compras).where(eq(compras.userId, user.id))
})

// ─────────────────────────────────────────────
// RUTAS DE USUARIO
// ─────────────────────────────────────────────

// POST /api/usuarios/credenciales — Guardar credenciales del supermercado
// Las credenciales se cifran con AES-256 antes de guardarse
app.post('/api/usuarios/credenciales', async (req, reply) => {
  const user = await verificarUsuario(req)
  const { email, password } = req.body as { email: string; password: string }

  if (!email || !password)
    return reply.status(400).send({ error: 'email y password requeridos' })

  const credencialesEnc = cifrarCredenciales({ email, password }, user.id)
  await db.update(users).set({ credencialesEnc }).where(eq(users.id, user.id))

  return { ok: true, mensaje: 'Credenciales guardadas de forma segura' }
})

// GET /api/usuarios/perfil — Datos del perfil del usuario
app.get('/api/usuarios/perfil', async (req) => {
  const user = await verificarUsuario(req)
  return {
    id: user.id,
    email: user.email,
    codigo_postal: user.codigo_postal,
    supermercado_pref: user.supermercado_pref,
    createdAt: user.createdAt,
    tieneCredenciales: !!user.credencialesEnc,
  }
})

// PATCH /api/usuarios/perfil — Actualizar código postal y supermercado de preferencia
app.patch('/api/usuarios/perfil', async (req, reply) => {
  const user = await verificarUsuario(req)
  const { codigo_postal, supermercado_pref } = req.body as any

  const updates: Record<string, string> = {}
  if (codigo_postal !== undefined) updates.codigo_postal = String(codigo_postal).trim()
  if (supermercado_pref !== undefined) updates.supermercado_pref = String(supermercado_pref).trim()

  if (Object.keys(updates).length === 0)
    return reply.status(400).send({ error: 'Nada que actualizar' })

  const [updated] = await db.update(users)
    .set(updates)
    .where(eq(users.id, user.id))
    .returning()

  return { ok: true, user: updated }
})

// GET /api/usuarios/credenciales — Obtener credenciales descifradas (solo para el propio usuario)
// Las credenciales se devuelven en texto plano para que el frontend pueda
// hacer las llamadas a Mercadona directamente desde el navegador del usuario,
// de forma que la sesión quede establecida en el browser (no en el servidor).
app.get('/api/usuarios/credenciales', async (req, reply) => {
  const user = await verificarUsuario(req)
  if (!user.credencialesEnc) {
    return reply.status(404).send({ error: 'sin_credenciales' })
  }
  const { descifrarCredenciales } = await import('./crypto.js')
  const creds = descifrarCredenciales(user.credencialesEnc, user.id)
  return { email: creds.email, password: creds.password }
})

// ─────────────────────────────────────────────
// SESIÓN DE MERCADONA
// POST   /api/mercadona/sesion  — autenticar y crear sesión
// GET    /api/mercadona/sesion  — comprobar si hay sesión activa
// DELETE /api/mercadona/sesion  — cerrar sesión
//
// GET /api/mercadona/test-auth  — probar si token vacío de reCAPTCHA funciona
// ─────────────────────────────────────────────

app.post('/api/mercadona/sesion', async (req, reply) => {
  const user = await verificarUsuario(req)
  const { email, password } = req.body as { email: string; password: string }

  console.log(`[Sesión] email="${email}" password=${password ? '***' : 'VACÍO'} user=${user.id}`)

  if (!email || !password)
    return reply.status(400).send({ error: 'email y password requeridos' })

  const { createOrRefreshSession } = await import('./mercadona_session_store.js')
  const { almacenDesdePostal } = await import('./mercadona.js')
  const wh = almacenDesdePostal(user.codigo_postal || '28001')

  console.log(`[Sesión] Lanzando browser para ${user.email} → wh=${wh}`)

  try {
    const session = await createOrRefreshSession(user.id, email, password, wh, undefined, user.codigo_postal || '28001')
    console.log(`[Sesión Mercadona] Creada para ${user.email} → wh=${wh}, cartVersion=${session.cartVersion}`)
    return { ok: true, customerId: session.customerId, cartVersion: session.cartVersion }
  } catch (err: any) {
    console.error(`[Sesión] Error:`, err.message)
    if (err.message === 'recaptcha_blocked')
      return reply.status(503).send({ error: 'recaptcha_blocked', message: 'reCAPTCHA bloqueó el acceso. Contacta con soporte.' })
    return reply.status(400).send({ error: 'credenciales_invalidas', message: err.message })
  }
})

app.get('/api/mercadona/sesion', async (req) => {
  const user = await verificarUsuario(req)
  const { getSession, isSessionValid } = await import('./mercadona_session_store.js')
  const session = getSession(user.id)

  if (!session || !isSessionValid(session))
    return { activa: false }

  return { activa: true, customerId: session.customerId, expiresAt: session.expiresAt }
})

app.delete('/api/mercadona/sesion', async (req) => {
  const user = await verificarUsuario(req)
  const { clearSession } = await import('./mercadona_session_store.js')
  clearSession(user.id)
  return { ok: true }
})

// GET /api/mercadona/test-auth
// Raw probe: calls Mercadona auth directly and returns the full response body
// so we can diagnose exactly what Mercadona rejects.
app.get('/api/mercadona/test-auth', async (req, reply) => {
  const user = await verificarUsuario(req)

  if (!user.credencialesEnc)
    return reply.status(400).send({ error: 'sin_credenciales' })

  const { descifrarCredenciales } = await import('./crypto.js')
  const { almacenDesdePostal } = await import('./mercadona.js')
  const { MERCADONA_BASE } = await import('./mercadona_cart.js')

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

  return {
    http_status: res.status,
    ok: res.ok,
    wh,
    latency_ms: Date.now() - t0,
    mercadona_response: parsedBody,
  }
})

// ─────────────────────────────────────────────
// RUTA DE CHECKOUT EN MERCADONA
// POST /api/mercadona/checkout
//
// Flujo:
// 1. Descifra las credenciales del usuario
// 2. Hace login en Mercadona (obtiene access_token + customer_id)
// 3. Reemplaza el carrito de Mercadona con los productos enviados
// 4. Devuelve la URL del checkout para redirigir al usuario
// ─────────────────────────────────────────────

app.post('/api/mercadona/checkout', async (req, reply) => {
  const user = await verificarUsuario(req)

  const { productos } = req.body as {
    productos: Array<{ product_id: string; quantity: number }>
  }

  if (!productos || productos.length === 0) {
    return reply.status(400).send({ error: 'El carrito está vacío' })
  }

  const { patchCarritoMercadona } = await import('./mercadona_cart.js')
  const { getValidSession, patchSession } = await import('./mercadona_session_store.js')

  let session
  try {
    session = await getValidSession(user.id)
  } catch {
    return reply.status(401).send({
      error: 'sin_sesion',
      message: 'Inicia sesión en Mercadona primero desde el popup de credenciales',
    })
  }

  console.log(`[Checkout] Usuario ${user.email} → almacén ${session.wh}, ${productos.length} productos, cartVersion=${session.cartVersion}`)

  let newVersion: number
  try {
    const result = await patchCarritoMercadona(
      session.customerId, session.accessToken, session.wh,
      productos, session.cartVersion,
    )
    newVersion = result.newVersion
    patchSession(user.id, { cartVersion: newVersion })
  } catch (err: any) {
    console.error(`[Checkout] Error en PUT carrito:`, err.message)
    return reply.status(502).send({ error: 'error_carrito', message: err.message })
  }

  console.log(`[Checkout] Carrito listo para ${user.email}`)
  return { ok: true, checkoutUrl: `https://tienda.mercadona.es/checkout/` }
})

// ─────────────────────────────────────────────
// RUTAS DEL FLUJO DE CHECKOUT EN MERCADONA
//
// POST /api/mercadona/checkout/iniciar     — crear checkout + obtener direcciones
// POST /api/mercadona/checkout/direccion   — elegir dirección + obtener slots
// POST /api/mercadona/checkout/slot        — elegir slot + obtener tarjetas
// POST /api/mercadona/checkout/confirmar   — elegir tarjeta + confirmar pedido
// ─────────────────────────────────────────────

// Temporary debug: probe checkout state + slot URLs
// Temporary debug: navigate to the Mercadona checkout page using saved browser session
// and intercept all API calls so we can find the slots endpoint URL.
app.get('/api/mercadona/checkout/debug', async (req, reply) => {
  const user = await verificarUsuario(req)
  const { getValidSession } = await import('./mercadona_session_store.js')
  const session = await getValidSession(user.id)
  if (!session.checkoutId) return reply.status(400).send({ error: 'checkout no iniciado' })

  const { chromium } = await import('playwright')
  const { existsSync } = await import('fs')
  const { join } = await import('path')

  const statePath = join(process.cwd(), '.mercadona-sessions', `${user.id}.json`)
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

    // Click the first date chip to trigger slot loading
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

app.post('/api/mercadona/checkout/iniciar', async (req, reply) => {
  const user = await verificarUsuario(req)

  const { getValidSession, patchSession } = await import('./mercadona_session_store.js')
  let session
  try {
    session = await getValidSession(user.id)
  } catch {
    return reply.status(401).send({ error: 'sin_sesion' })
  }

  const { getCarritoMercadona } = await import('./mercadona_cart.js')

  try {
    console.log(`[Checkout/iniciar] customerId=${session.customerId} wh=${session.wh}`)
    const cart = await getCarritoMercadona(session.customerId, session.accessToken, session.wh)
    const { crearCheckout, obtenerDirecciones } = await import('./mercadona_checkout.js')
    const { checkoutId } = await crearCheckout(session.customerId, session.accessToken, session.wh, { id: cart.id, lines: cart.lines })
    const direcciones = await obtenerDirecciones(session.customerId, session.accessToken, session.wh)
    console.log(`[Checkout/iniciar] checkoutId=${checkoutId} direcciones=${direcciones.length}`)
    patchSession(user.id, { checkoutId })
    return { checkoutId, direcciones }
  } catch (err: any) {
    console.error(`[Checkout/iniciar] ERROR:`, err.message)
    return reply.status(502).send({ error: err.message })
  }
})

app.post('/api/mercadona/checkout/direccion', async (req, reply) => {
  const user = await verificarUsuario(req)
  const { addressId } = req.body as { addressId: string }

  if (!addressId) return reply.status(400).send({ error: 'addressId requerido' })

  const { getValidSession, patchSession } = await import('./mercadona_session_store.js')
  let session
  try {
    session = await getValidSession(user.id)
  } catch {
    return reply.status(401).send({ error: 'sin_sesion' })
  }

  if (!session.checkoutId) return reply.status(400).send({ error: 'checkout no iniciado' })

  try {
    const { obtenerSlots } = await import('./mercadona_checkout.js')
    console.log(`[Checkout/direccion] fetching slots for addressId=${addressId}`)
    const slots = await obtenerSlots(session.customerId, addressId, session.accessToken, session.wh)
    console.log(`[Checkout/direccion] ${slots.length} slots returned`)
    patchSession(user.id, { selectedAddressId: addressId })
    return { slots }
  } catch (err: any) {
    console.error(`[Checkout/direccion] ERROR:`, err.message)
    return reply.status(502).send({ error: err.message })
  }
})

app.post('/api/mercadona/checkout/slot', async (req, reply) => {
  const user = await verificarUsuario(req)
  const { slotId, date } = req.body as { slotId: string; date: string }

  if (!slotId) return reply.status(400).send({ error: 'slotId requerido' })

  const { getValidSession, patchSession } = await import('./mercadona_session_store.js')
  let session
  try {
    session = await getValidSession(user.id)
  } catch {
    return reply.status(401).send({ error: 'sin_sesion' })
  }

  if (!session.checkoutId) return reply.status(400).send({ error: 'checkout no iniciado' })
  if (!session.selectedAddressId) return reply.status(400).send({ error: 'dirección no seleccionada' })

  const { actualizarEntrega, obtenerTarjetas } = await import('./mercadona_checkout.js')

  try {
    console.log(`[Checkout/slot] slotId=${slotId} addressId=${session.selectedAddressId} checkoutId=${session.checkoutId}`)
    await actualizarEntrega(session.customerId, session.checkoutId, session.selectedAddressId, slotId, session.accessToken, session.wh)
    const tarjetas = await obtenerTarjetas(session.customerId, session.accessToken, session.wh)
    patchSession(user.id, { selectedSlotId: slotId, selectedDeliveryDate: date })
    return { tarjetas }
  } catch (err: any) {
    console.error(`[Checkout/slot] ERROR:`, err.message)
    return reply.status(502).send({ error: err.message })
  }
})

app.post('/api/mercadona/checkout/confirmar', async (req, reply) => {
  const user = await verificarUsuario(req)
  const { cardId, browser } = (req.body as any) ?? {}

  const { getValidSession, patchSession } = await import('./mercadona_session_store.js')
  let session
  try {
    session = await getValidSession(user.id)
  } catch {
    return reply.status(401).send({ error: 'sin_sesion' })
  }

  if (!session.checkoutId) return reply.status(400).send({ error: 'checkout no iniciado' })

  const { confirmarPedido, seleccionarTarjeta } = await import('./mercadona_checkout.js')

  // Apply card selection if user chose a non-default card
  if (cardId) {
    try {
      await seleccionarTarjeta(session.customerId, session.checkoutId, cardId, session.accessToken, session.wh)
      patchSession(user.id, { selectedCardId: cardId })
    } catch (err: any) {
      console.error(`[Checkout/confirmar] seleccionarTarjeta ERROR:`, err.message)
      return reply.status(502).send({ error: err.message })
    }
  }

  // ok_url / ko_url — use the origin from the request Host header
  const host = req.headers.host || 'localhost:3000'
  const protocol = host.startsWith('localhost') ? 'http' : 'https'
  const base = `${protocol}://${host}`
  const okUrl = `${base}/checkout/ok`
  const koUrl = `${base}/checkout/ko`

  try {
    console.log(`[Checkout/confirmar] checkoutId=${session.checkoutId}`)
    const result = await confirmarPedido(session.customerId, session.checkoutId, session.accessToken, session.wh, okUrl, koUrl, browser)

    // When SCA is required, store matchingData → userId so /checkout/ok can finalize
    if (result.authRequired && result.authParams?.Ds_Merchant_MatchingData) {
      pendingAuths.set(result.authParams.Ds_Merchant_MatchingData, user.id)
      console.log(`[Checkout/confirmar] SCA pending, matchingData=${result.authParams.Ds_Merchant_MatchingData}`)
    }

    return result
  } catch (err: any) {
    console.error(`[Checkout/confirmar] ERROR:`, err.message)
    return reply.status(502).send({ error: err.message })
  }
})

// GET /api/mercadona/checkout/estado — poll checkout/order status after 3DS return
app.get('/api/mercadona/checkout/estado', async (req, reply) => {
  const user = await verificarUsuario(req)

  const { getValidSession } = await import('./mercadona_session_store.js')
  let session
  try {
    session = await getValidSession(user.id)
  } catch {
    return reply.status(401).send({ error: 'sin_sesion' })
  }

  if (!session.checkoutId) return reply.status(400).send({ error: 'checkout no iniciado' })

  const { obtenerEstadoCheckout } = await import('./mercadona_checkout.js')

  try {
    const estado = await obtenerEstadoCheckout(session.customerId, session.checkoutId, session.accessToken, session.wh)
    console.log(`[Checkout/estado] checkoutId=${session.checkoutId} status=${estado.status} orderId=${estado.orderId}`)
    return estado
  } catch (err: any) {
    console.error(`[Checkout/estado] ERROR:`, err.message)
    return reply.status(502).send({ error: err.message })
  }
})

// ─────────────────────────────────────────────
// RUTA DEL AGENTE CONVERSACIONAL DEL CARRITO
// POST /api/agente/chat
//
// Flujo:
// 1. Recibe mensaje + historial + carrito actual
// 2. Claude decide si es nuevo pedido o modificación
// 3. Si hay nuevos productos → busca en Mercadona + guarda lista
// 4. Devuelve respuesta + acciones a aplicar
// ─────────────────────────────────────────────

app.post('/api/agente/chat', async (req, reply) => {
  const user = await verificarUsuario(req)
  const { mensaje, historial, carrito } = req.body as {
    mensaje: string
    historial: Array<{ role: 'user' | 'assistant'; content: string }>
    carrito: any[]
  }

  if (!mensaje?.trim()) return reply.status(400).send({ error: 'mensaje requerido' })

  const { chatConAgente } = await import('./agent/claude_agent.js')
  const resultado = await chatConAgente(mensaje, historial || [], carrito || [])

  // Si hay nuevos productos → enriquecer con Mercadona y guardar lista en BD
  if (resultado.accion === 'nuevo_pedido' && resultado.productosABuscar?.length) {
    const { buscarProductoMercadona } = await import('./mercadona.js')
    const enriquecidos = await Promise.all(
      resultado.productosABuscar.map(async (p: any) => ({
        ...p,
        mercadona: await buscarProductoMercadona(p.terminoBusqueda, user.codigo_postal || '28001')
      }))
    )
    resultado.productosABuscar = enriquecidos as any

    const nombre = 'Lista ' + new Date().toLocaleDateString('es', { day: 'numeric', month: 'short' })
    const [lista] = await db.insert(listasCompra).values({
      userId: user.id,
      nombre,
      items: enriquecidos,
      esRecurrente: false,
    }).returning()

    resultado.listaId = lista?.id ?? null
    resultado.listaNombre = lista?.nombre ?? null
  }

  return resultado
})

// ─────────────────────────────────────────────
// ARRANCAR EL SERVIDOR
// ─────────────────────────────────────────────

const PORT = Number(process.env.PORT ?? 3000)

app.listen({ port: PORT, host: '0.0.0.0' }, (err) => {
  if (err) { console.error(err); process.exit(1) }
  console.log(`\n🧺 Cesta AI corriendo en http://localhost:${PORT}`)
  console.log(`   Abre la app: http://localhost:${PORT}/app.html`)
  console.log(`   Health check: http://localhost:${PORT}/health\n`)
})
