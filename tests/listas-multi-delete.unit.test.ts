import { describe, it, expect, vi } from 'vitest'
import Fastify from 'fastify'

// ─────────────────────────────────────────────
// Shared test-server factory (same pattern as listas-delete.unit.test.ts)
// ─────────────────────────────────────────────

function buildTestApp(opts: {
  mockUser?: { id: string }
  /** Map of listaId → rows returned ([] = not found) */
  deleteResultsById?: Record<string, Array<{ id: string }>>
}) {
  const app = Fastify({ logger: false })

  const mockUser = opts.mockUser ?? { id: 'user-1' }
  const deleteResultsById = opts.deleteResultsById ?? {}

  const verificarUsuario = vi.fn(async () => mockUser)

  const mockReturning = vi.fn(async (id: string) =>
    deleteResultsById[id] ?? [{ id }]
  )
  const mockWhere = vi.fn((id: string) => ({ returning: () => mockReturning(id) }))
  const mockDelete = vi.fn(() => ({ where: mockWhere }))

  app.delete('/api/listas/:id', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { id } = req.params as { id: string }

    // Pass id through so mockWhere can route to correct result
    const [eliminada] = await mockDelete({})
      .where(id)
      .returning()

    if (!eliminada) return reply.status(404).send({ error: 'Lista no encontrada' })
    return reply.status(204).send()
  })

  return { app, mockDelete, mockReturning, verificarUsuario }
}

// ─────────────────────────────────────────────
// Batch-delete behaviour (simulated via N concurrent requests)
// ─────────────────────────────────────────────

describe('eliminarSeleccionadas — parallel DELETE semantics', () => {
  it('sends one DELETE per selected list id', async () => {
    const { app, mockDelete } = buildTestApp({
      deleteResultsById: {
        'id-a': [{ id: 'id-a' }],
        'id-b': [{ id: 'id-b' }],
        'id-c': [{ id: 'id-c' }],
      },
    })

    const ids = ['id-a', 'id-b', 'id-c']
    const results = await Promise.all(
      ids.map(id => app.inject({ method: 'DELETE', url: `/api/listas/${id}` }))
    )

    expect(mockDelete).toHaveBeenCalledTimes(3)
    results.forEach(r => expect(r.statusCode).toBe(204))
  })

  it('all succeed independently — one missing list does not affect others', async () => {
    const { app } = buildTestApp({
      deleteResultsById: {
        'id-ok': [{ id: 'id-ok' }],
        'id-missing': [],           // this one will 404
        'id-ok2': [{ id: 'id-ok2' }],
      },
    })

    const [r1, r2, r3] = await Promise.all([
      app.inject({ method: 'DELETE', url: '/api/listas/id-ok' }),
      app.inject({ method: 'DELETE', url: '/api/listas/id-missing' }),
      app.inject({ method: 'DELETE', url: '/api/listas/id-ok2' }),
    ])

    expect(r1.statusCode).toBe(204)
    expect(r2.statusCode).toBe(404)
    expect(r3.statusCode).toBe(204)
  })

  it('returns 204 with empty body for each successful delete', async () => {
    const { app } = buildTestApp({
      deleteResultsById: { 'x': [{ id: 'x' }] },
    })

    const res = await app.inject({ method: 'DELETE', url: '/api/listas/x' })

    expect(res.statusCode).toBe(204)
    expect(res.body).toBe('')
  })

  it('verifies auth on every request in the batch', async () => {
    const { app, verificarUsuario } = buildTestApp({
      deleteResultsById: {
        'a': [{ id: 'a' }],
        'b': [{ id: 'b' }],
      },
    })

    await Promise.all([
      app.inject({ method: 'DELETE', url: '/api/listas/a' }),
      app.inject({ method: 'DELETE', url: '/api/listas/b' }),
    ])

    expect(verificarUsuario).toHaveBeenCalledTimes(2)
  })

  it('returns 404 JSON body when list is not found', async () => {
    const { app } = buildTestApp({ deleteResultsById: { 'ghost': [] } })

    const res = await app.inject({ method: 'DELETE', url: '/api/listas/ghost' })

    expect(res.statusCode).toBe(404)
    expect(JSON.parse(res.body)).toHaveProperty('error')
  })
})

// ─────────────────────────────────────────────
// seleccionIds set — pure logic unit tests
// (mirrors the browser JS without a DOM dependency)
// ─────────────────────────────────────────────

describe('selection set logic', () => {
  function makeSelectionState() {
    const ids = new Set<string>()

    function toggle(id: string) {
      if (ids.has(id)) ids.delete(id)
      else ids.add(id)
    }

    function selectAll(all: string[]) {
      ids.clear()
      all.forEach(id => ids.add(id))
    }

    function deselectAll() { ids.clear() }

    return { ids, toggle, selectAll, deselectAll }
  }

  it('toggle adds an id that was not selected', () => {
    const { ids, toggle } = makeSelectionState()
    toggle('list-1')
    expect(ids.has('list-1')).toBe(true)
  })

  it('toggle removes an id that was already selected', () => {
    const { ids, toggle } = makeSelectionState()
    toggle('list-1')
    toggle('list-1')
    expect(ids.has('list-1')).toBe(false)
  })

  it('selectAll adds every id', () => {
    const { ids, selectAll } = makeSelectionState()
    selectAll(['a', 'b', 'c'])
    expect(ids.size).toBe(3)
    expect([...ids]).toEqual(expect.arrayContaining(['a', 'b', 'c']))
  })

  it('selectAll replaces previous selection', () => {
    const { ids, toggle, selectAll } = makeSelectionState()
    toggle('old')
    selectAll(['a', 'b'])
    expect(ids.has('old')).toBe(false)
    expect(ids.size).toBe(2)
  })

  it('deselectAll clears everything', () => {
    const { ids, selectAll, deselectAll } = makeSelectionState()
    selectAll(['x', 'y'])
    deselectAll()
    expect(ids.size).toBe(0)
  })

  it('indeterminate state: some but not all selected', () => {
    const total = 3
    const { ids, toggle } = makeSelectionState()
    toggle('a')
    toggle('b')
    const isIndeterminate = ids.size > 0 && ids.size < total
    expect(isIndeterminate).toBe(true)
  })

  it('checked state: all selected', () => {
    const all = ['a', 'b', 'c']
    const { ids, selectAll } = makeSelectionState()
    selectAll(all)
    const isAllChecked = ids.size === all.length
    expect(isAllChecked).toBe(true)
  })
})
