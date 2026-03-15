import { describe, it, expect } from 'vitest'

// ─────────────────────────────────────────────
// Profile validation utils
// Pure functions extracted from profile.html logic
// ─────────────────────────────────────────────

export function validarEmail(email: string): { ok: boolean; error?: string } {
  if (!email.trim()) return { ok: false, error: 'El email no puede estar vacío' }
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!re.test(email)) return { ok: false, error: 'Formato de email inválido' }
  return { ok: true }
}

export function validarCodigoPostal(cp: string): { ok: boolean; error?: string } {
  const trimmed = cp.trim()
  if (!trimmed) return { ok: false, error: 'El código postal no puede estar vacío' }
  if (!/^\d{5}$/.test(trimmed)) return { ok: false, error: 'El código postal debe tener exactamente 5 dígitos' }
  return { ok: true }
}

export function validarPassword(pass: string, confirm: string): { ok: boolean; error?: string } {
  if (!pass) return { ok: false, error: 'Escribe la nueva contraseña' }
  if (pass.length < 6) return { ok: false, error: 'Mínimo 6 caracteres' }
  if (pass !== confirm) return { ok: false, error: 'Las contraseñas no coinciden' }
  return { ok: true }
}

export function validarNombre(nombre: string): { ok: boolean; error?: string } {
  if (nombre.trim().length > 100) return { ok: false, error: 'El nombre no puede superar los 100 caracteres' }
  return { ok: true }
}

export function supermercadoValido(value: string): boolean {
  return ['mercadona', 'carrefour', 'lidl', 'dia', 'alcampo'].includes(value)
}

export function formatearTotal(centimos: number | null): string {
  if (!centimos) return ''
  return (centimos / 100).toLocaleString('es', { style: 'currency', currency: 'EUR' })
}

// ─────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────

describe('validarEmail', () => {
  it('acepta emails válidos', () => {
    expect(validarEmail('usuario@example.com').ok).toBe(true)
    expect(validarEmail('user+tag@domain.co.uk').ok).toBe(true)
  })

  it('rechaza email vacío', () => {
    const r = validarEmail('')
    expect(r.ok).toBe(false)
    expect(r.error).toContain('vacío')
  })

  it('rechaza email sin @', () => {
    expect(validarEmail('notanemail').ok).toBe(false)
  })

  it('rechaza email sin dominio', () => {
    expect(validarEmail('user@').ok).toBe(false)
  })

  it('rechaza email con espacios', () => {
    expect(validarEmail('user @example.com').ok).toBe(false)
  })
})

describe('validarCodigoPostal', () => {
  it('acepta códigos postales válidos', () => {
    expect(validarCodigoPostal('28001').ok).toBe(true)
    expect(validarCodigoPostal('08080').ok).toBe(true)
    expect(validarCodigoPostal('46001').ok).toBe(true)
  })

  it('rechaza código vacío', () => {
    const r = validarCodigoPostal('')
    expect(r.ok).toBe(false)
    expect(r.error).toContain('vacío')
  })

  it('rechaza código con menos de 5 dígitos', () => {
    expect(validarCodigoPostal('2800').ok).toBe(false)
  })

  it('rechaza código con más de 5 dígitos', () => {
    expect(validarCodigoPostal('280011').ok).toBe(false)
  })

  it('rechaza código con letras', () => {
    expect(validarCodigoPostal('2800A').ok).toBe(false)
  })

  it('ignora espacios al inicio y final', () => {
    expect(validarCodigoPostal(' 28001 ').ok).toBe(true)
  })
})

describe('validarPassword', () => {
  it('acepta contraseñas válidas que coinciden', () => {
    expect(validarPassword('securepass', 'securepass').ok).toBe(true)
  })

  it('rechaza contraseña vacía', () => {
    const r = validarPassword('', '')
    expect(r.ok).toBe(false)
    expect(r.error).toBe('Escribe la nueva contraseña')
  })

  it('rechaza contraseña menor de 6 caracteres', () => {
    const r = validarPassword('abc', 'abc')
    expect(r.ok).toBe(false)
    expect(r.error).toContain('6 caracteres')
  })

  it('rechaza cuando las contraseñas no coinciden', () => {
    const r = validarPassword('password1', 'password2')
    expect(r.ok).toBe(false)
    expect(r.error).toContain('no coinciden')
  })

  it('acepta contraseña de exactamente 6 caracteres', () => {
    expect(validarPassword('abc123', 'abc123').ok).toBe(true)
  })
})

describe('validarNombre', () => {
  it('acepta nombre vacío (campo opcional)', () => {
    expect(validarNombre('').ok).toBe(true)
  })

  it('acepta nombres normales', () => {
    expect(validarNombre('Michel Soler').ok).toBe(true)
  })

  it('rechaza nombres demasiado largos', () => {
    const r = validarNombre('A'.repeat(101))
    expect(r.ok).toBe(false)
    expect(r.error).toContain('100 caracteres')
  })
})

describe('supermercadoValido', () => {
  it('acepta supermercados soportados', () => {
    expect(supermercadoValido('mercadona')).toBe(true)
    expect(supermercadoValido('carrefour')).toBe(true)
    expect(supermercadoValido('lidl')).toBe(true)
    expect(supermercadoValido('dia')).toBe(true)
    expect(supermercadoValido('alcampo')).toBe(true)
  })

  it('rechaza valores desconocidos', () => {
    expect(supermercadoValido('amazon')).toBe(false)
    expect(supermercadoValido('')).toBe(false)
    expect(supermercadoValido('Mercadona')).toBe(false) // case-sensitive
  })
})

describe('formatearTotal', () => {
  it('devuelve cadena vacía para nulo', () => {
    expect(formatearTotal(null)).toBe('')
  })

  it('convierte céntimos a euros formateados', () => {
    const result = formatearTotal(2430)
    expect(result).toContain('24')
    expect(result).toContain('30')
  })

  it('formatea correctamente importes redondos', () => {
    const result = formatearTotal(1000)
    expect(result).toContain('10')
  })
})
