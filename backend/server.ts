// ─────────────────────────────────────────────
// backend/server.ts — Punto de entrada del servidor
//
// Registra plugins y rutas; toda la lógica vive
// en backend/routes/ y backend/mercadona/.
// ─────────────────────────────────────────────

import Fastify from 'fastify'
import fastifyCors from '@fastify/cors'
import fastifyStatic from '@fastify/static'
import { join } from 'path'

import { listasRoutes }    from './routes/listas.js'
import { comprasRoutes }   from './routes/compras.js'
import { usuariosRoutes }  from './routes/usuarios.js'
import { agenteRoutes }    from './routes/agente.js'
import { mercadonaRoutes } from './routes/mercadona.js'

const app = Fastify({ logger: true })

// ── CORS ─────────────────────────────────────────────────────────────────────

app.register(fastifyCors, {
  origin: [
    'https://maisonmimoso.com',
    'https://www.maisonmimoso.com',
    'https://cesta-ai-delta.vercel.app',
    /\.vercel\.app$/,
    'http://localhost:5173',
  ],
  credentials: true,
})

// ── Archivos estáticos (build de Vite) ───────────────────────────────────────

app.register(fastifyStatic, {
  root: join(process.cwd(), 'dist'),
  wildcard: false,
})

// ── Form-urlencoded (banco envía 3DS callbacks con este Content-Type) ─────────

app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, _body, done) => {
  done(null, _body)
})

// ── Rutas ─────────────────────────────────────────────────────────────────────

app.register(listasRoutes)
app.register(comprasRoutes)
app.register(usuariosRoutes)
app.register(agenteRoutes)
app.register(mercadonaRoutes)

// ── Health check ──────────────────────────────────────────────────────────────

app.get('/health', async () => ({ ok: true, ts: new Date().toISOString(), version: '1.0.0' }))

// ── SPA catch-all: cualquier GET que no sea /api/ sirve index.html ────────────

app.setNotFoundHandler(async (req, reply) => {
  if (req.method === 'GET' && !req.url.startsWith('/api/') && !req.url.startsWith('/checkout/')) {
    return reply.sendFile('index.html')
  }
  return reply.status(404).send({ error: 'Not found' })
})

// ── Arrancar ──────────────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT ?? 3000)

app.listen({ port: PORT, host: '0.0.0.0' }, (err) => {
  if (err) { console.error(err); process.exit(1) }
  console.log(`\n🧺 Cesta AI corriendo en http://localhost:${PORT}`)
  console.log(`   Abre la app: http://localhost:${PORT}/app`)
  console.log(`   Health check: http://localhost:${PORT}/health\n`)
})
