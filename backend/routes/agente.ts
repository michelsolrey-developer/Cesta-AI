// ─────────────────────────────────────────────
// backend/routes/agente.ts — Chat conversacional con el agente IA
//
// POST /api/agente/chat
//
// Flujo:
//  1. Claude interpreta el mensaje y decide la acción
//  2. Si hay productos nuevos → los busca en Mercadona via Algolia
//  3. Guarda la lista en BD y devuelve los productos enriquecidos
// ─────────────────────────────────────────────

import type { FastifyPluginAsync } from 'fastify'
import { db, listasCompra } from '../database.js'
import { verificarUsuario } from '../auth.js'

export const agenteRoutes: FastifyPluginAsync = async (app) => {

  app.post('/api/agente/chat', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { mensaje, historial, carrito } = req.body as {
      mensaje: string
      historial: Array<{ role: 'user' | 'assistant'; content: string }>
      carrito: any[]
    }

    if (!mensaje?.trim()) return reply.status(400).send({ error: 'mensaje requerido' })

    const { chatConAgente } = await import('../agent/claude_agent.js')
    const alergias = Array.isArray((user as any).alergias) ? ((user as any).alergias as string[]) : []
    const resultado = await chatConAgente(mensaje, historial || [], carrito || [], alergias)

    if (resultado.accion === 'nuevo_pedido' && resultado.productosABuscar?.length) {
      const { buscarProductoMercadona } = await import('../mercadona/search.js')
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
}
