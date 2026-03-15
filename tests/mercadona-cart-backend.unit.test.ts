import { describe, it, expect, vi } from 'vitest'
import {
  autenticarMercadona,
  getCarritoMercadona,
  patchCarritoMercadona,
  MERCADONA_BASE,
} from '../backend/mercadona_cart.js'

// ─────────────────────────────────────────────
// autenticarMercadona
// ─────────────────────────────────────────────

describe('autenticarMercadona', () => {
  it('returns access_token and customer_id on success', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'tok_abc', customer_id: 'cust_123' }),
      text: async () => '',
    })

    const result = await autenticarMercadona('user@test.com', 'pass', 'mad1', mockFetch as any)

    expect(result.access_token).toBe('tok_abc')
    expect(result.customer_id).toBe('cust_123')
  })

  it('falls back to customer_uuid when customer_id is absent', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'tok', customer_uuid: 'uuid-999' }),
      text: async () => '',
    })

    const result = await autenticarMercadona('u@t.com', 'p', 'mad1', mockFetch as any)
    expect(result.customer_id).toBe('uuid-999')
  })

  it('sends email field (not username)', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 't', customer_id: 'c' }),
      text: async () => '',
    })

    await autenticarMercadona('michel@test.com', 's3cret', 'mad1', mockFetch as any)

    const body = JSON.parse((mockFetch.mock.calls[0][1] as any).body)
    expect(body.email).toBe('michel@test.com')
    expect((body as any).username).toBeUndefined()
    expect(body.password).toBe('s3cret')
    expect(body.recaptcha_token).toBe('')
  })

  it('uses the correct warehouse in the URL', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 't', customer_id: 'c' }),
      text: async () => '',
    })

    await autenticarMercadona('u@u.com', 'p', 'bcn1', mockFetch as any)

    expect(mockFetch).toHaveBeenCalledWith(
      `${MERCADONA_BASE}/auth/tokens/?lang=es&wh=bcn1`,
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('throws recaptcha_blocked when response body contains "recaptcha"', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => JSON.stringify({ error: 'recaptcha validation failed' }),
    })

    await expect(autenticarMercadona('u@u.com', 'p', 'mad1', mockFetch as any))
      .rejects.toThrow('recaptcha_blocked')
  })

  it('throws a user-friendly message for wrong credentials (401)', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => '{}',
    })

    await expect(autenticarMercadona('bad@user.com', 'wrong', 'mad1', mockFetch as any))
      .rejects.toThrow('401')
  })
})

// ─────────────────────────────────────────────
// getCarritoMercadona
// ─────────────────────────────────────────────

describe('getCarritoMercadona', () => {
  const mockCart = {
    id: 'cart-uuid',
    version: 5,
    lines: [
      { product_id: '10012345', quantity: 2, sources: ['+NA'] },
    ],
    summary: { total: 10.5 },
  }

  it('returns id, version and normalised lines', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockCart,
    })

    const result = await getCarritoMercadona('cust_1', 'tok', 'mad1', mockFetch as any)

    expect(result.id).toBe('cart-uuid')
    expect(result.version).toBe(5)
    expect(result.lines).toHaveLength(1)
    expect(result.lines[0]).toEqual({ product_id: '10012345', quantity: 2 })
  })

  it('sends Authorization Bearer header', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockCart,
    })

    await getCarritoMercadona('cust_1', 'my_token', 'mad1', mockFetch as any)

    const headers = (mockFetch.mock.calls[0][1] as any).headers
    expect(headers['Authorization']).toBe('Bearer my_token')
  })

  it('returns empty lines array when cart has no lines', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'c', version: 0 }), // no lines key
    })

    const result = await getCarritoMercadona('cust_1', 'tok', 'mad1', mockFetch as any)
    expect(result.lines).toEqual([])
  })

  it('throws on non-ok status', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false, status: 401, text: async () => '',
    })

    await expect(getCarritoMercadona('c', 't', 'mad1', mockFetch as any))
      .rejects.toThrow('401')
  })
})

// ─────────────────────────────────────────────
// patchCarritoMercadona
// ─────────────────────────────────────────────

describe('patchCarritoMercadona', () => {
  const lineas = [
    { product_id: '101', quantity: 2 },
    { product_id: '202', quantity: 1 },
  ]

  it('uses PATCH method (not PUT)', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: 6 }),
    })

    await patchCarritoMercadona('cust_1', 'tok', 'mad1', lineas, 5, mockFetch as any)

    expect((mockFetch.mock.calls[0][1] as any).method).toBe('PATCH')
  })

  it('sends current version in the body', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: 7 }),
    })

    await patchCarritoMercadona('cust_1', 'tok', 'mad1', lineas, 6, mockFetch as any)

    const body = JSON.parse((mockFetch.mock.calls[0][1] as any).body)
    expect(body.version).toBe(6)
  })

  it('returns the new version from the response', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: 9 }),
    })

    const result = await patchCarritoMercadona('cust_1', 'tok', 'mad1', lineas, 8, mockFetch as any)
    expect(result.newVersion).toBe(9)
  })

  it('coerces numeric product_id to string', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: 2 }),
    })

    await patchCarritoMercadona('cust_1', 'tok', 'mad1', [{ product_id: '999', quantity: 3 }], 1, mockFetch as any)

    const body = JSON.parse((mockFetch.mock.calls[0][1] as any).body)
    expect(typeof body.lines[0].product_id).toBe('string')
    expect(body.lines[0].product_id).toBe('999')
  })

  it('includes sources ["+NA"] on each line', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: 2 }),
    })

    await patchCarritoMercadona('cust_1', 'tok', 'mad1', lineas, 1, mockFetch as any)

    const body = JSON.parse((mockFetch.mock.calls[0][1] as any).body)
    expect(body.lines[0].sources).toEqual(['+NA'])
  })

  it('throws a user-friendly error on non-ok status', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false, status: 409, text: async () => '',
    })

    await expect(patchCarritoMercadona('c', 't', 'mad1', lineas, 5, mockFetch as any))
      .rejects.toThrow('409')
  })
})
