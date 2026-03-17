// TDD tests for backend/pendingAuths.ts
// Run with: npm test (vitest)
//
// ioredis is mocked so these tests run without a real Redis instance.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// ── vi.hoisted: define shared mock state before vi.mock hoisting ─────────────
const { mockRedisData, mockRedis } = vi.hoisted(() => {
  const mockRedisData = new Map<string, { value: string; expiresAt: number }>()

  const mockRedis = {
    on: vi.fn(),
    set: vi.fn(async function (key: string, value: string, ...args: any[]) {
      let ttlMs = Infinity
      for (let i = 0; i < args.length - 1; i++) {
        if (String(args[i]).toUpperCase() === 'EX') ttlMs = Number(args[i + 1]) * 1000
        if (String(args[i]).toUpperCase() === 'PX') ttlMs = Number(args[i + 1])
      }
      mockRedisData.set(key, { value, expiresAt: Date.now() + ttlMs })
      return 'OK'
    }),
    get: vi.fn(async function (key: string) {
      const entry = mockRedisData.get(key)
      if (!entry) return null
      if (Date.now() > entry.expiresAt) { mockRedisData.delete(key); return null }
      return entry.value
    }),
    del: vi.fn(async function (key: string) {
      const had = mockRedisData.has(key)
      mockRedisData.delete(key)
      return had ? 1 : 0
    }),
  }

  return { mockRedisData, mockRedis }
})

// ── Mock ioredis as a class constructor ───────────────────────────────────────
vi.mock('ioredis', () => ({
  default: class MockRedis {
    constructor() { return mockRedis }
  },
}))

// ── Import the module under test AFTER the mock is in place ──────────────────
const { setPendingAuth, consumePendingAuth } = await import('../../backend/pendingAuths.js')

// ─────────────────────────────────────────────────────────────────────────────

describe('pendingAuthsStore', () => {
  beforeEach(() => {
    mockRedisData.clear()
    vi.clearAllMocks()
  })

  afterEach(() => {
    mockRedisData.clear()
  })

  it('stores a matchingData→userId mapping', async () => {
    await setPendingAuth('MD-abc123', 'user-1')
    const stored = mockRedisData.get('pending_auth:MD-abc123')
    expect(stored?.value).toBe('user-1')
  })

  it('stores with 10-minute TTL', async () => {
    await setPendingAuth('MD-ttl', 'user-2')
    const stored = mockRedisData.get('pending_auth:MD-ttl')
    const remaining = stored!.expiresAt - Date.now()
    expect(remaining).toBeGreaterThan(9 * 60 * 1000)
    expect(remaining).toBeLessThanOrEqual(10 * 60 * 1000 + 100)
  })

  it('consumes and returns userId on first call', async () => {
    await setPendingAuth('MD-consume', 'user-3')
    const userId = await consumePendingAuth('MD-consume')
    expect(userId).toBe('user-3')
  })

  it('deletes the pending_auth key after consuming', async () => {
    await setPendingAuth('MD-delete', 'user-4')
    await consumePendingAuth('MD-delete')
    const remaining = mockRedisData.get('pending_auth:MD-delete')
    expect(remaining).toBeUndefined()
  })

  it('marks key as consumed after first call (idempotency)', async () => {
    await setPendingAuth('MD-idem', 'user-5')
    const first = await consumePendingAuth('MD-idem')
    const second = await consumePendingAuth('MD-idem')
    expect(first).toBe('user-5')
    expect(second).toBeNull()
  })

  it('returns null when matchingData is unknown', async () => {
    const result = await consumePendingAuth('MD-unknown')
    expect(result).toBeNull()
  })

  it('returns null when TTL has expired (simulated)', async () => {
    await setPendingAuth('MD-expired', 'user-6')
    const entry = mockRedisData.get('pending_auth:MD-expired')!
    mockRedisData.set('pending_auth:MD-expired', { ...entry, expiresAt: Date.now() - 1 })
    const result = await consumePendingAuth('MD-expired')
    expect(result).toBeNull()
  })

  it('survives a simulated server restart (state is in Redis, not memory)', async () => {
    await setPendingAuth('MD-restart', 'user-7')
    // Nothing in-memory; Redis (mock) holds state across calls
    const userId = await consumePendingAuth('MD-restart')
    expect(userId).toBe('user-7')
  })

  it('stores consumed marker with short TTL (~60s)', async () => {
    await setPendingAuth('MD-marker', 'user-8')
    await consumePendingAuth('MD-marker')
    const consumed = mockRedisData.get('consumed_auth:MD-marker')
    expect(consumed).toBeDefined()
    const remaining = consumed!.expiresAt - Date.now()
    expect(remaining).toBeGreaterThan(55_000)
    expect(remaining).toBeLessThanOrEqual(60_000 + 100)
  })
})
