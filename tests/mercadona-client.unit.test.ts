import { describe, it, expect, vi } from 'vitest'

// ─────────────────────────────────────────────
// Pure logic extracted from frontend/mercadona-client.js
// for unit testing. Keep in sync with the source file.
// ─────────────────────────────────────────────

function mercadonaQuantity(cantidad: number | null, unidad: string | null): number {
  const weightUnits = ['gramos', 'g', 'gr', 'kg', 'kilogramo', 'kilogramos']
  const volumeUnits = ['ml', 'cl', 'mililitros', 'centilitros']
  const unit = (unidad || '').toLowerCase().trim()
  if (weightUnits.includes(unit) || volumeUnits.includes(unit)) return 1
  return Math.max(1, Math.round(cantidad || 1))
}

const ALMACEN_POR_PROVINCIA: Record<string, string> = {
  '03': 'alc1',
  '08': 'bcn1',
  '15': 'lco1',
  '28': 'mad1',
  '29': 'agm1',
  '30': 'mur1',
  '41': 'sev1',
  '46': 'vlc1',
  '48': 'bil1',
}

function almacenDesdePostal(codigoPostal: string): string {
  const provincia = (codigoPostal || '').slice(0, 2)
  return ALMACEN_POR_PROVINCIA[provincia] || 'mad1'
}

// ─────────────────────────────────────────────
// Minimal typed wrappers around fetch — mirrors
// the real functions in mercadona-client.js
// ─────────────────────────────────────────────

interface AuthResult { access_token: string; customer_id: string }

async function autenticarMercadonaCliente(
  email: string,
  password: string,
  wh: string,
  fetchFn: typeof fetch = fetch,
): Promise<AuthResult> {
  const res = await fetchFn(
    `https://tienda.mercadona.es/api/auth/tokens/?lang=es&wh=${wh}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ username: email, password, recaptcha_token: '' }),
    },
  )
  if (!res.ok) throw new Error(`Credenciales de Mercadona incorrectas (${res.status}). Revísalas en tu perfil.`)
  const data = await res.json()
  return {
    access_token: data.access_token,
    customer_id: String(data.customer_id ?? data.customer_uuid ?? ''),
  }
}

async function ponerEnCarritoMercadonaCliente(
  customerId: string,
  accessToken: string,
  wh: string,
  lineas: Array<{ product_id: string | number; quantity: number }>,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  const res = await fetchFn(
    `https://tienda.mercadona.es/api/customers/${customerId}/cart/?lang=es&wh=${wh}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      credentials: 'include',
      body: JSON.stringify({
        id: customerId,
        version: 1,
        lines: lineas.map(l => ({
          quantity: l.quantity,
          product_id: String(l.product_id),
          sources: ['+NA'],
        })),
      }),
    },
  )
  if (!res.ok) throw new Error(`Error al añadir productos al carrito de Mercadona (${res.status})`)
}

// ─────────────────────────────────────────────
// Tests — almacenDesdePostal (pure, no network)
// ─────────────────────────────────────────────

describe('almacenDesdePostal', () => {
  it('maps known province prefixes to their warehouse', () => {
    expect(almacenDesdePostal('28001')).toBe('mad1') // Madrid
    expect(almacenDesdePostal('08080')).toBe('bcn1') // Barcelona
    expect(almacenDesdePostal('46001')).toBe('vlc1') // Valencia
    expect(almacenDesdePostal('41001')).toBe('sev1') // Sevilla
    expect(almacenDesdePostal('29001')).toBe('agm1') // Málaga
    expect(almacenDesdePostal('03001')).toBe('alc1') // Alicante
    expect(almacenDesdePostal('48001')).toBe('bil1') // Bilbao
    expect(almacenDesdePostal('15001')).toBe('lco1') // A Coruña
    expect(almacenDesdePostal('30001')).toBe('mur1') // Murcia
  })

  it('falls back to mad1 for unknown province', () => {
    expect(almacenDesdePostal('99999')).toBe('mad1')
    expect(almacenDesdePostal('00000')).toBe('mad1')
  })

  it('falls back to mad1 for empty string', () => {
    expect(almacenDesdePostal('')).toBe('mad1')
  })

  it('falls back to mad1 for undefined-like input', () => {
    expect(almacenDesdePostal(null as unknown as string)).toBe('mad1')
  })

  it('only reads the first 2 characters (ignores rest of postal code)', () => {
    // 28XXX → mad1 regardless of last 3 digits
    expect(almacenDesdePostal('28999')).toBe('mad1')
    expect(almacenDesdePostal('28000')).toBe('mad1')
  })
})

// ─────────────────────────────────────────────
// Tests — mercadonaQuantity (pure, no network)
// ─────────────────────────────────────────────

describe('mercadonaQuantity', () => {
  it('returns 1 for gramos — weight describes the package, not how many to buy', () => {
    expect(mercadonaQuantity(500, 'gramos')).toBe(1)
    expect(mercadonaQuantity(250, 'gramos')).toBe(1)
  })

  it('returns 1 for g and gr abbreviations', () => {
    expect(mercadonaQuantity(100, 'g')).toBe(1)
    expect(mercadonaQuantity(200, 'gr')).toBe(1)
  })

  it('returns 1 for kg — "medio kilo de carne" is still 1 package', () => {
    expect(mercadonaQuantity(0.5, 'kg')).toBe(1)
    expect(mercadonaQuantity(1, 'kg')).toBe(1)
  })

  it('returns 1 for ml and cl', () => {
    expect(mercadonaQuantity(330, 'ml')).toBe(1)
    expect(mercadonaQuantity(25, 'cl')).toBe(1)
  })

  it('is case-insensitive for unit names', () => {
    expect(mercadonaQuantity(500, 'Gramos')).toBe(1)
    expect(mercadonaQuantity(500, 'GRAMOS')).toBe(1)
    expect(mercadonaQuantity(1, 'KG')).toBe(1)
  })

  it('passes through count-based units as-is', () => {
    expect(mercadonaQuantity(3, 'unidades')).toBe(3)
    expect(mercadonaQuantity(2, 'pack')).toBe(2)
    expect(mercadonaQuantity(4, 'latas')).toBe(4)
  })

  it('passes through litros since you can buy multiple 1L bottles', () => {
    expect(mercadonaQuantity(2, 'litros')).toBe(2)
    expect(mercadonaQuantity(1, 'litros')).toBe(1)
  })

  it('rounds fractional count quantities and floors to minimum 1', () => {
    expect(mercadonaQuantity(2.7, 'unidades')).toBe(3)
    expect(mercadonaQuantity(0.2, 'unidades')).toBe(1) // Math.round(0.2)=0 → clamped to 1
  })

  it('returns 1 when cantidad is null or 0', () => {
    expect(mercadonaQuantity(null, 'unidades')).toBe(1)
    expect(mercadonaQuantity(0, 'pack')).toBe(1)
  })

  it('returns 1 when unidad is null or empty', () => {
    expect(mercadonaQuantity(3, null)).toBe(3)
    expect(mercadonaQuantity(3, '')).toBe(3)
  })
})

// ─────────────────────────────────────────────
// Tests — autenticarMercadonaCliente (mocked fetch)
// ─────────────────────────────────────────────

describe('autenticarMercadonaCliente', () => {
  it('returns access_token and customer_id on success', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'tok_abc', customer_id: 'cust_123' }),
    })

    const result = await autenticarMercadonaCliente('user@example.com', 'pass', 'mad1', mockFetch as any)

    expect(result.access_token).toBe('tok_abc')
    expect(result.customer_id).toBe('cust_123')
  })

  it('handles customer_uuid field as fallback for customer_id', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'tok_xyz', customer_uuid: 'uuid-999' }),
    })

    const result = await autenticarMercadonaCliente('user@example.com', 'pass', 'mad1', mockFetch as any)

    expect(result.customer_id).toBe('uuid-999')
  })

  it('throws a user-friendly error on 401', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 401, text: async () => '' })

    await expect(
      autenticarMercadonaCliente('bad@user.com', 'wrong', 'mad1', mockFetch as any),
    ).rejects.toThrow('Credenciales de Mercadona incorrectas (401)')
  })

  it('throws on any non-ok HTTP status', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 500, text: async () => '' })

    await expect(
      autenticarMercadonaCliente('user@example.com', 'pass', 'mad1', mockFetch as any),
    ).rejects.toThrow('500')
  })

  it('calls the correct Mercadona endpoint with the warehouse code', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 't', customer_id: 'c' }),
    })

    await autenticarMercadonaCliente('u@u.com', 'p', 'bcn1', mockFetch as any)

    expect(mockFetch).toHaveBeenCalledWith(
      'https://tienda.mercadona.es/api/auth/tokens/?lang=es&wh=bcn1',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    )
  })

  it('sends username + password + empty recaptcha_token in request body', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 't', customer_id: 'c' }),
    })

    await autenticarMercadonaCliente('michel@test.com', 's3cret', 'mad1', mockFetch as any)

    const body = JSON.parse((mockFetch.mock.calls[0][1] as any).body)
    expect(body.username).toBe('michel@test.com')
    expect(body.password).toBe('s3cret')
    expect(body.recaptcha_token).toBe('')
  })
})

// ─────────────────────────────────────────────
// Tests — ponerEnCarritoMercadonaCliente (mocked fetch)
// ─────────────────────────────────────────────

describe('ponerEnCarritoMercadonaCliente', () => {
  const lineas = [
    { product_id: '101', quantity: 2 },
    { product_id: 202, quantity: 1 },
  ]

  it('resolves without error on success', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true })

    await expect(
      ponerEnCarritoMercadonaCliente('cust_1', 'tok_abc', 'mad1', lineas, mockFetch as any),
    ).resolves.toBeUndefined()
  })

  it('calls the correct cart endpoint with customer_id and warehouse', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true })

    await ponerEnCarritoMercadonaCliente('cust_42', 'tok', 'vlc1', lineas, mockFetch as any)

    expect(mockFetch).toHaveBeenCalledWith(
      'https://tienda.mercadona.es/api/customers/cust_42/cart/?lang=es&wh=vlc1',
      expect.objectContaining({ method: 'PUT' }),
    )
  })

  it('sends Authorization Bearer header', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true })

    await ponerEnCarritoMercadonaCliente('cust_1', 'my_token', 'mad1', lineas, mockFetch as any)

    const headers = (mockFetch.mock.calls[0][1] as any).headers
    expect(headers['Authorization']).toBe('Bearer my_token')
  })

  it('coerces numeric product_id to string in request body', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true })

    await ponerEnCarritoMercadonaCliente('cust_1', 'tok', 'mad1', [{ product_id: 999, quantity: 3 }], mockFetch as any)

    const body = JSON.parse((mockFetch.mock.calls[0][1] as any).body)
    expect(typeof body.lines[0].product_id).toBe('string')
    expect(body.lines[0].product_id).toBe('999')
  })

  it('maps lines with the correct shape including sources', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true })

    await ponerEnCarritoMercadonaCliente('cust_1', 'tok', 'mad1', lineas, mockFetch as any)

    const body = JSON.parse((mockFetch.mock.calls[0][1] as any).body)
    expect(body.lines).toHaveLength(2)
    expect(body.lines[0]).toMatchObject({ product_id: '101', quantity: 2, sources: ['+NA'] })
    expect(body.lines[1]).toMatchObject({ product_id: '202', quantity: 1, sources: ['+NA'] })
  })

  it('throws a user-friendly error on non-ok status', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 400 })

    await expect(
      ponerEnCarritoMercadonaCliente('cust_1', 'tok', 'mad1', lineas, mockFetch as any),
    ).rejects.toThrow('Error al añadir productos al carrito de Mercadona (400)')
  })
})
