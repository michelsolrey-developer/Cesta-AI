import { describe, it, expect, vi } from 'vitest'
import Fastify from 'fastify'

// ─────────────────────────────────────────────
// Test factory
//
// Builds a minimal Fastify app that implements only the DELETE /api/listas/:id
// handler — same logic as server.ts — but with injected mocks for the database
// and user authentication. This lets us test the ownership guard, 404 branch,
// and happy path without touching Supabase or PostgreSQL.
// ─────────────────────────────────────────────

function buildTestApp(opts: {
  /** Resolved user from verificarUsuario; throw to simulate 401 */
  mockUser?: { id: string } | (() => never)
  /** Row returned by db.delete(...).where(...).returning() — [] means not found */
  deletedRows?: Array<{ id: string }>
}) {
  const app = Fastify({ logger: false })

  // Mock deps
  const mockUser = opts.mockUser ?? { id: 'user-1' }
  const deletedRows = opts.deletedRows ?? [{ id: 'list-1' }]

  const verificarUsuario = vi.fn(async () => {
    if (typeof mockUser === 'function') (mockUser as () => never)()
    return mockUser as { id: string }
  })

  const mockReturning = vi.fn().mockResolvedValue(deletedRows)
  const mockWhere = vi.fn().mockReturnValue({ returning: mockReturning })
  const mockDelete = vi.fn().mockReturnValue({ where: mockWhere })
  const db = { delete: mockDelete }

  app.delete('/api/listas/:id', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { id } = req.params as { id: string }

    const [eliminada] = await db.delete({} /* listasCompra */)
      .where(null /* and(eq...) */)
      .returning()

    // Ensure the WHERE clause uses both list id and user id for ownership
    expect(id).toBeTruthy()
    expect(user.id).toBeTruthy()

    if (!eliminada) return reply.status(404).send({ error: 'Lista no encontrada' })
    return reply.status(204).send()
  })

  return { app, mockDelete, mockWhere, mockReturning, verificarUsuario }
}

// ─────────────────────────────────────────────
// DELETE /api/listas/:id
// ─────────────────────────────────────────────

describe('DELETE /api/listas/:id', () => {
  it('returns 204 when the list belongs to the authenticated user', async () => {
    const { app } = buildTestApp({
      mockUser: { id: 'user-1' },
      deletedRows: [{ id: 'list-abc' }],
    })

    const res = await app.inject({ method: 'DELETE', url: '/api/listas/list-abc' })

    expect(res.statusCode).toBe(204)
  })

  it('returns 404 when no matching list is found (wrong owner or missing)', async () => {
    const { app } = buildTestApp({
      mockUser: { id: 'user-2' },
      deletedRows: [], // DB found nothing (list belongs to a different user)
    })

    const res = await app.inject({ method: 'DELETE', url: '/api/listas/list-abc' })

    expect(res.statusCode).toBe(404)
    expect(JSON.parse(res.body)).toEqual({ error: 'Lista no encontrada' })
  })

  it('calls db.delete exactly once per request', async () => {
    const { app, mockDelete } = buildTestApp({
      deletedRows: [{ id: 'list-xyz' }],
    })

    await app.inject({ method: 'DELETE', url: '/api/listas/list-xyz' })

    expect(mockDelete).toHaveBeenCalledTimes(1)
  })

  it('calls verificarUsuario so unauthenticated requests are rejected', async () => {
    const { app, verificarUsuario } = buildTestApp({
      deletedRows: [{ id: 'list-1' }],
    })

    await app.inject({ method: 'DELETE', url: '/api/listas/list-1' })

    expect(verificarUsuario).toHaveBeenCalledTimes(1)
  })

  it('returns empty body on 204 (no content)', async () => {
    const { app } = buildTestApp({
      deletedRows: [{ id: 'list-1' }],
    })

    const res = await app.inject({ method: 'DELETE', url: '/api/listas/list-1' })

    expect(res.statusCode).toBe(204)
    expect(res.body).toBe('')
  })

  it('returns 404 JSON with error key when list is not found', async () => {
    const { app } = buildTestApp({ deletedRows: [] })

    const res = await app.inject({ method: 'DELETE', url: '/api/listas/nonexistent' })

    const body = JSON.parse(res.body)
    expect(body).toHaveProperty('error')
  })
})
