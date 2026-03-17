import { describe, it, expect, vi } from 'vitest'
import {
  crearCheckout,
  obtenerDirecciones,
  seleccionarDireccion,
  obtenerSlots,
  actualizarEntrega,
  obtenerTarjetas,
  seleccionarTarjeta,
  confirmarPedido,
} from '../backend/mercadona/checkout.js'

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

function okFetch(body: unknown): typeof fetch {
  return vi.fn().mockResolvedValue({
    ok: true,
    json: async () => body,
    text: async () => JSON.stringify(body),
  }) as any
}

function errorFetch(status: number, bodyText = 'Internal Error'): typeof fetch {
  return vi.fn().mockResolvedValue({
    ok: false,
    status,
    json: async () => ({ error: bodyText }),
    text: async () => bodyText,
  }) as any
}

// ─────────────────────────────────────────────
// crearCheckout
// ─────────────────────────────────────────────

const mockCart = { id: 'cart-1', lines: [{ product_id: '10379', quantity: 1 }] }

describe('crearCheckout', () => {
  it('returns checkoutId and null address when no address in response', async () => {
    const fetchFn = okFetch({ id: 'chk-123' })
    const result = await crearCheckout('cust1', 'tok', 'mad1', mockCart, fetchFn)
    expect(result.checkoutId).toBe('chk-123')
    expect(result.address).toBeNull()
  })

  it('returns embedded address when present', async () => {
    const fetchFn = okFetch({ id: 'chk-123', address: { id: 1, address: 'Calle Mayor', address_detail: '1A', town: 'Madrid', postal_code: '28001', comments: 'Casa' } })
    const result = await crearCheckout('cust1', 'tok', 'mad1', mockCart, fetchFn)
    expect(result.checkoutId).toBe('chk-123')
    expect(result.address?.city).toBe('Madrid')
    expect(result.address?.postalCode).toBe('28001')
  })

  it('throws with status code when response not ok', async () => {
    const fetchFn = errorFetch(400, 'bad request')
    await expect(crearCheckout('cust1', 'tok', 'mad1', mockCart, fetchFn))
      .rejects.toThrow('400')
  })

  it('calls POST to the correct URL with Bearer auth', async () => {
    const fetchFn = okFetch({ id: 'chk-999' })
    await crearCheckout('cust42', 'mytoken', 'bcn1', mockCart, fetchFn)
    const [url, opts] = (fetchFn as any).mock.calls[0]
    expect(url).toContain('/customers/cust42/checkouts/')
    expect(url).toContain('wh=bcn1')
    expect(opts.method).toBe('POST')
    expect(opts.headers['Authorization']).toBe('Bearer mytoken')
  })

  it('parses available slots from checkout creation response', async () => {
    const fetchFn = okFetch({
      id: 'chk-123',
      slots: [
        {
          date: '2026-03-20',
          slots: [
            { id: 's1', time_from: '09:00', time_to: '11:00', is_available: true, delivery_fee: 0 },
            { id: 's2', time_from: '11:00', time_to: '13:00', is_available: false, delivery_fee: 0 },
          ],
        },
      ],
    })
    const result = await crearCheckout('cust1', 'tok', 'mad1', mockCart, fetchFn)
    expect(result.slots).toHaveLength(1)
    expect(result.slots[0]).toEqual({ id: 's1', date: '2026-03-20', timeFrom: '09:00', timeTo: '11:00', price: 0 })
  })

  it('returns empty slots array when no slots in response', async () => {
    const fetchFn = okFetch({ id: 'chk-123' })
    const result = await crearCheckout('cust1', 'tok', 'mad1', mockCart, fetchFn)
    expect(result.slots).toEqual([])
  })
})

// ─────────────────────────────────────────────
// obtenerDirecciones
// ─────────────────────────────────────────────

describe('obtenerDirecciones', () => {
  it('maps Mercadona /addresses/ response to DireccionEntrega', async () => {
    const fetchFn = okFetch({ results: [
      { id: 3997645, address: 'Carrer del Taulat, 57', address_detail: 'Bajo', town: 'Barcelona', comments: 'Es un bajo.', postal_code: '08005' },
    ]})
    const result = await obtenerDirecciones('cust1', 'tok', 'mad1', fetchFn)
    expect(result).toHaveLength(1)
    expect(result[0]).toEqual({
      id: '3997645',
      alias: 'Es un bajo.',
      street: 'Carrer del Taulat, 57, Bajo',
      city: 'Barcelona',
      postalCode: '08005',
    })
  })

  it('returns empty array for empty results', async () => {
    const fetchFn = okFetch({ results: [] })
    const result = await obtenerDirecciones('cust1', 'tok', 'mad1', fetchFn)
    expect(result).toEqual([])
  })

  it('throws on error response', async () => {
    const fetchFn = errorFetch(403, 'forbidden')
    await expect(obtenerDirecciones('cust1', 'tok', 'mad1', fetchFn))
      .rejects.toThrow('403')
  })
})

// ─────────────────────────────────────────────
// seleccionarDireccion
// ─────────────────────────────────────────────

describe('seleccionarDireccion', () => {
  it('calls PUT with correct body { address_id }', async () => {
    const fetchFn = okFetch({})
    await seleccionarDireccion('cust1', 'chk1', 'addr-7', 'tok', 'mad1', fetchFn)
    const [url, opts] = (fetchFn as any).mock.calls[0]
    expect(opts.method).toBe('PUT')
    expect(url).toContain('/delivery-address/')
    const body = JSON.parse(opts.body)
    expect(body).toEqual({ address_id: 'addr-7' })
  })

  it('throws on error response', async () => {
    const fetchFn = errorFetch(500, 'server error')
    await expect(seleccionarDireccion('c', 'chk', 'addr', 'tok', 'wh', fetchFn))
      .rejects.toThrow('500')
  })
})

// ─────────────────────────────────────────────
// obtenerSlots
// ─────────────────────────────────────────────

describe('obtenerSlots', () => {
  it('filters out unavailable slots (available: false)', async () => {
    const fetchFn = okFetch({ results: [
      { id: 's1', start: '2026-03-20T09:00:00Z', end: '2026-03-20T10:00:00Z', timezone: 'Europe/Madrid', price: '0', available: true, open: true },
      { id: 's2', start: '2026-03-20T10:00:00Z', end: '2026-03-20T11:00:00Z', timezone: 'Europe/Madrid', price: '0', available: false, open: true },
    ]})
    const result = await obtenerSlots('cust1', 'addr-1', 'tok', 'mad1', fetchFn)
    expect(result).toHaveLength(1)
    expect(result[0].id).toBe('s1')
  })

  it('maps start/end ISO timestamps to date + timeFrom/timeTo in Europe/Madrid', async () => {
    const fetchFn = okFetch({ results: [
      { id: 'slot-99', start: '2026-03-21T12:00:00Z', end: '2026-03-21T13:00:00Z', timezone: 'Europe/Madrid', price: '1.5', available: true, open: true },
    ]})
    const result = await obtenerSlots('cust1', 'addr-1', 'tok', 'mad1', fetchFn)
    expect(result[0].id).toBe('slot-99')
    expect(result[0].date).toBe('2026-03-21')
    expect(result[0].price).toBe(1.5)
  })

  it('returns empty array if no available slots', async () => {
    const fetchFn = okFetch({ results: [
      { id: 'x', start: '2026-03-22T10:00:00Z', end: '2026-03-22T11:00:00Z', timezone: 'Europe/Madrid', price: '0', available: false, open: true },
    ]})
    const result = await obtenerSlots('cust1', 'addr-1', 'tok', 'mad1', fetchFn)
    expect(result).toEqual([])
  })

  it('throws on error response', async () => {
    const fetchFn = errorFetch(502, 'bad gateway')
    await expect(obtenerSlots('c', 'addr-1', 'tok', 'wh', fetchFn))
      .rejects.toThrow('502')
  })
})

// ─────────────────────────────────────────────
// obtenerTarjetas
// ─────────────────────────────────────────────

describe('obtenerTarjetas', () => {
  it('maps /payment-cards/ results to MetodoPago[]', async () => {
    const fetchFn = okFetch({ results: [
      { id: 3424688, credit_card_type: 1, credit_card_number: '1189', default_card: true, ui_content: { icon: { content_description: 'Visa' } } },
      { id: 3378691, credit_card_type: 1, credit_card_number: '9553', default_card: false, ui_content: { icon: { content_description: 'Visa' } } },
    ]})
    const result = await obtenerTarjetas('cust1', 'tok', 'bcn1', fetchFn)
    expect(result).toHaveLength(2)
    expect(result[0]).toEqual({ id: '3424688', type: '1', last4: '1189', brand: 'Visa', isDefault: true })
    expect(result[1].isDefault).toBe(false)
  })

  it('throws on error response', async () => {
    const fetchFn = errorFetch(401, 'unauthorized')
    await expect(obtenerTarjetas('c', 'tok', 'wh', fetchFn))
      .rejects.toThrow('401')
  })
})

// ─────────────────────────────────────────────
// seleccionarTarjeta
// ─────────────────────────────────────────────

describe('seleccionarTarjeta', () => {
  it('calls PUT /payment-method/ with { payment_method: { id } } as number', async () => {
    const fetchFn = okFetch({})
    await seleccionarTarjeta('cust1', 'chk1', '3424688', 'tok', 'bcn1', fetchFn)
    const [url, opts] = (fetchFn as any).mock.calls[0]
    expect(opts.method).toBe('PUT')
    expect(url).toContain('/payment-method/')
    const body = JSON.parse(opts.body)
    expect(body).toEqual({ payment_method: { id: 3424688 } })
  })

  it('throws on error response', async () => {
    const fetchFn = errorFetch(422, 'unprocessable')
    await expect(seleccionarTarjeta('c', 'chk', '999', 'tok', 'wh', fetchFn))
      .rejects.toThrow('422')
  })
})

// ─────────────────────────────────────────────
// actualizarEntrega
// ─────────────────────────────────────────────

describe('actualizarEntrega', () => {
  it('calls PUT /delivery-info/ with { address: {id}, slot: {id} }', async () => {
    const fetchFn = okFetch({ id: 'chk-1', payment_method: null })
    await actualizarEntrega('cust1', 'chk1', '3997645', 'slot-5', 'tok', 'mad1', fetchFn)
    const [url, opts] = (fetchFn as any).mock.calls[0]
    expect(opts.method).toBe('PUT')
    expect(url).toContain('/delivery-info/')
    const body = JSON.parse(opts.body)
    expect(body).toEqual({ address: { id: 3997645 }, slot: { id: 'slot-5' } })
  })

  it('throws on error response', async () => {
    const fetchFn = errorFetch(409, 'conflict')
    await expect(actualizarEntrega('c', 'chk', 'addr', 'sid', 'tok', 'wh', fetchFn))
      .rejects.toThrow('409')
  })
})

// ─────────────────────────────────────────────
// confirmarPedido
// ─────────────────────────────────────────────

describe('confirmarPedido', () => {
  const OK_URL = 'http://localhost:3000/app.html?checkout_ok=1'
  const KO_URL = 'http://localhost:3000/app.html?checkout_ko=1'

  it('returns { confirmed: true, orderId } on HTTP 201', async () => {
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true, status: 201,
      json: async () => ({ order_id: 'ord-555' }),
      text: async () => JSON.stringify({ order_id: 'ord-555' }),
    }) as any
    const result = await confirmarPedido('cust1', 'chk1', 'tok', 'mad1', OK_URL, KO_URL, fetchFn)
    expect(result.confirmed).toBe(true)
    expect(result.orderId).toBe('ord-555')
  })

  it('returns { authRequired: true, authParams } on HTTP 202', async () => {
    const authUuid = 'test-uuid-123'
    const fetchFn = vi.fn()
      .mockResolvedValueOnce({
        ok: true, status: 202,
        json: async () => ({ authentication_uuid: authUuid }),
      })
      .mockResolvedValueOnce({
        ok: true, status: 200,
        json: async () => ({ authentication_uuid: authUuid, params: { URL_Base: 'https://bank.example/', token: 'abc' } }),
      }) as any
    const result = await confirmarPedido('cust1', 'chk1', 'tok', 'mad1', OK_URL, KO_URL, fetchFn)
    expect(result.authRequired).toBe(true)
    expect(result.authParams?.URL_Base).toBe('https://bank.example/')
  })

  it('throws on error response', async () => {
    const fetchFn = errorFetch(503, 'service unavailable')
    await expect(confirmarPedido('c', 'chk', 'tok', 'wh', OK_URL, KO_URL, fetchFn))
      .rejects.toThrow('503')
  })

  it('calls POST to the correct confirm URL', async () => {
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true, status: 201,
      json: async () => ({ order_id: 'o1' }),
    }) as any
    await confirmarPedido('cust99', 'chk99', 'tok', 'bcn1', OK_URL, KO_URL, fetchFn)
    const [url, opts] = (fetchFn as any).mock.calls[0]
    expect(url).toContain('/customers/cust99/checkouts/chk99/confirm/')
    expect(url).toContain('wh=bcn1')
    expect(opts.method).toBe('POST')
  })
})
