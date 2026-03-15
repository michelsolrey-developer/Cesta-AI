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
