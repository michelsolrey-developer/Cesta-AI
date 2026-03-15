import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  isSessionValid,
  getSession,
  patchSession,
  clearSession,
  _clearAllSessions,
  _setSession,
  SESSION_TTL_MS,
  type MercadonaSession,
} from '../backend/mercadona_session_store.js'

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

function makeSession(overrides: Partial<MercadonaSession> = {}): MercadonaSession {
  return {
    accessToken: 'tok_abc',
    customerId: 'cust-uuid',
    wh: 'mad1',
    expiresAt: Date.now() + SESSION_TTL_MS,
    cartVersion: 3,
    cartId: 'cart-uuid',
    checkoutId: null,
    selectedAddressId: null,
    selectedSlotId: null,
    selectedDeliveryDate: null,
    selectedCardId: null,
    credsEnc: 'iv:tag:data',
    ...overrides,
  }
}

// ─────────────────────────────────────────────
// isSessionValid
// ─────────────────────────────────────────────

describe('isSessionValid', () => {
  it('returns true when expiresAt is in the future', () => {
    const session = makeSession({ expiresAt: Date.now() + 60_000 })
    expect(isSessionValid(session)).toBe(true)
  })

  it('returns false when expiresAt is in the past', () => {
    const session = makeSession({ expiresAt: Date.now() - 1 })
    expect(isSessionValid(session)).toBe(false)
  })

  it('returns false when expiresAt equals Date.now() exactly', () => {
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now)
    const session = makeSession({ expiresAt: now })
    expect(isSessionValid(session)).toBe(false)
    vi.restoreAllMocks()
  })
})

// ─────────────────────────────────────────────
// getSession / _setSession / clearSession
// ─────────────────────────────────────────────

describe('getSession', () => {
  beforeEach(() => _clearAllSessions())

  it('returns undefined for unknown userId', () => {
    expect(getSession('unknown')).toBeUndefined()
  })

  it('returns the session that was injected', () => {
    const session = makeSession()
    _setSession('user_1', session)
    expect(getSession('user_1')).toEqual(session)
  })

  it('isolates sessions by userId', () => {
    _setSession('user_a', makeSession({ wh: 'mad1' }))
    _setSession('user_b', makeSession({ wh: 'bcn1' }))
    expect(getSession('user_a')?.wh).toBe('mad1')
    expect(getSession('user_b')?.wh).toBe('bcn1')
  })
})

describe('clearSession', () => {
  beforeEach(() => _clearAllSessions())

  it('removes the session for userId', () => {
    _setSession('user_1', makeSession())
    clearSession('user_1')
    expect(getSession('user_1')).toBeUndefined()
  })

  it('is a no-op for unknown userId', () => {
    expect(() => clearSession('ghost')).not.toThrow()
  })
})

// ─────────────────────────────────────────────
// patchSession
// ─────────────────────────────────────────────

describe('patchSession', () => {
  beforeEach(() => _clearAllSessions())

  it('merges updates into the existing session', () => {
    _setSession('user_1', makeSession({ cartVersion: 2 }))
    patchSession('user_1', { cartVersion: 5 })
    expect(getSession('user_1')?.cartVersion).toBe(5)
  })

  it('does not overwrite unrelated fields', () => {
    _setSession('user_1', makeSession({ wh: 'mad1', cartVersion: 1 }))
    patchSession('user_1', { cartVersion: 2 })
    expect(getSession('user_1')?.wh).toBe('mad1')
  })

  it('can set checkoutId', () => {
    _setSession('user_1', makeSession())
    patchSession('user_1', { checkoutId: 'checkout-uuid-123' })
    expect(getSession('user_1')?.checkoutId).toBe('checkout-uuid-123')
  })

  it('throws when userId has no session', () => {
    expect(() => patchSession('ghost', { cartVersion: 1 })).toThrow()
  })
})

// ─────────────────────────────────────────────
// SESSION_TTL_MS sanity check
// ─────────────────────────────────────────────

describe('SESSION_TTL_MS', () => {
  it('is 55 minutes in milliseconds', () => {
    expect(SESSION_TTL_MS).toBe(55 * 60 * 1000)
  })

  it('is shorter than 1 hour (Mercadona token lifetime)', () => {
    expect(SESSION_TTL_MS).toBeLessThan(60 * 60 * 1000)
  })
})
