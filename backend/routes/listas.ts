// ─────────────────────────────────────────────
// backend/routes/listas.ts — CRUD de listas de la compra
// ─────────────────────────────────────────────

import type { FastifyPluginAsync } from 'fastify'
import { eq, and } from 'drizzle-orm'
import { db, listasCompra } from '../database.js'
import { verificarUsuario } from '../auth.js'

export const listasRoutes: FastifyPluginAsync = async (app) => {

  // GET /api/listas — todas las listas del usuario
  app.get('/api/listas', async (req) => {
    const user = await verificarUsuario(req)
    return db.select().from(listasCompra).where(eq(listasCompra.userId, user.id))
  })

  // POST /api/listas — crear lista (con interpretación opcional via Claude)
  app.post('/api/listas', async (req, reply) => {
    const user = await verificarUsuario(req)
    const body = req.body as any

    let items = body.items || []
    if (body.pedidoLibre) {
      const { interpretarPedido } = await import('../agent/claude_agent.js')
      items = await interpretarPedido(body.pedidoLibre, user.codigo_postal || '28001')
    }

    const [nueva] = await db.insert(listasCompra).values({
      userId: user.id,
      nombre: body.nombre,
      items,
      esRecurrente: body.esRecurrente ?? false,
      frecuenciaDias: body.frecuenciaDias,
      notificarAntesDias: body.notificarAntesDias ?? 1,
      proximaEjecucion: body.proximaEjecucion ? new Date(body.proximaEjecucion) : undefined,
    }).returning()

    return reply.status(201).send(nueva)
  })

  // DELETE /api/listas/:id — eliminar lista propia
  app.delete('/api/listas/:id', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { id } = req.params as { id: string }

    const [eliminada] = await db.delete(listasCompra)
      .where(and(eq(listasCompra.id, id), eq(listasCompra.userId, user.id)))
      .returning()

    if (!eliminada) return reply.status(404).send({ error: 'Lista no encontrada' })
    return reply.status(204).send()
  })

  // PATCH /api/listas/:id — actualizar lista propia
  app.patch('/api/listas/:id', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { id } = req.params as { id: string }

    const [actualizada] = await db.update(listasCompra)
      .set(req.body as any)
      .where(and(eq(listasCompra.id, id), eq(listasCompra.userId, user.id)))
      .returning()

    if (!actualizada) return reply.status(404).send({ error: 'Lista no encontrada' })
    return actualizada
  })
}
