// ─────────────────────────────────────────────
// backend/routes/compras.ts — Ejecución e historial de compras
// ─────────────────────────────────────────────

import type { FastifyPluginAsync } from 'fastify'
import { eq, and } from 'drizzle-orm'
import { db, listasCompra, compras } from '../database.js'
import { getCompraQueue } from '../queue.js'
import { verificarUsuario } from '../auth.js'
import type { JobCompra } from '../types.js'

export const comprasRoutes: FastifyPluginAsync = async (app) => {

  // POST /api/compras — encolar una compra
  app.post('/api/compras', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { listaId } = req.body as { listaId: string }

    const [lista] = await db.select()
      .from(listasCompra)
      .where(and(eq(listasCompra.id, listaId), eq(listasCompra.userId, user.id)))
    if (!lista) return reply.status(404).send({ error: 'Lista no encontrada' })

    const job = await getCompraQueue().add('ejecutar-compra', {
      userId: user.id,
      listaId,
      supermercado: user.supermercado_pref ?? 'mercadona',
      codigoPostal: user.codigo_postal ?? '',
      modoEjecucion: 'manual',
    } satisfies JobCompra)

    await db.insert(compras).values({
      userId: user.id,
      listaId,
      supermercado: user.supermercado_pref,
      estado: 'pendiente',
      jobId: job.id,
    })

    return reply.status(202).send({ jobId: job.id, estado: 'pendiente' })
  })

  // GET /api/compras — historial de compras del usuario
  app.get('/api/compras', async (req) => {
    const user = await verificarUsuario(req)
    return db.select().from(compras).where(eq(compras.userId, user.id))
  })

  // GET /api/compras/:jobId — estado de una compra concreta
  app.get('/api/compras/:jobId', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { jobId } = req.params as { jobId: string }

    const [compra] = await db.select()
      .from(compras)
      .where(and(eq(compras.jobId, jobId), eq(compras.userId, user.id)))

    if (!compra) return reply.status(404).send({ error: 'Compra no encontrada' })
    return compra
  })
}
