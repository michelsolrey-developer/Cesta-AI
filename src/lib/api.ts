import type {
  Lista,
  Perfil,
  ChatMessage,
  CartItem,
  ChatResponse,
  Direccion,
  Slot,
  Tarjeta,
  ConfirmarResult,
  EstadoResult,
  Compra,
} from '../types'

export type { Direccion, Slot }

/**
 * Extracts a human-readable error string from an API error body.
 *
 * Handles the Mercadona error shape:
 *   { "errors": [{ "detail": "Recuerda que el importe mínimo…", "code": "…" }] }
 * which may arrive top-level or embedded inside a string like:
 *   "crearCheckout (400): {\"errors\":[{…}]}"
 */
function parseErrorMsg(d: Record<string, unknown>, fallback: string): string {
  // 1. Top-level readable fields
  if (typeof d.detail === 'string') return d.detail
  if (Array.isArray(d.errors)) {
    const first = d.errors[0] as Record<string, unknown> | undefined
    const m = first?.detail ?? first?.message
    if (typeof m === 'string') return m
  }

  // 2. The server wraps Mercadona JSON inside d.message / d.error as a string
  const raw = (d.message ?? d.error) as string | undefined
  if (!raw || typeof raw !== 'string') return fallback

  // Find any JSON object or array embedded in the string (e.g. after "crearCheckout (400): ")
  const match = raw.match(/(\{[\s\S]*\}|\[[\s\S]*\])/)
  if (match) {
    try {
      const inner = JSON.parse(match[0]) as unknown
      const obj = (Array.isArray(inner) ? inner[0] : inner) as Record<string, unknown> | undefined
      if (obj && typeof obj === 'object') {
        if (Array.isArray(obj.errors)) {
          const first = obj.errors[0] as Record<string, unknown> | undefined
          const m = first?.detail ?? first?.message
          if (typeof m === 'string') return m
        }
        const m = obj.detail ?? obj.message ?? obj.error
        if (typeof m === 'string') return m
      }
    } catch {
      // not valid JSON — fall through
    }
  }

  return raw
}

const API_BASE = import.meta.env.VITE_API_URL ?? ''

async function request<T>(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(options.headers as Record<string, string> || {}),
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  const res = await fetch(`${API_BASE}${url}`, { ...options, headers })
  if (!res.ok) {
    let msg = `Error ${res.status}`
    try {
      const d = await res.json() as Record<string, unknown>
      msg = parseErrorMsg(d, msg)
    } catch {
      // ignore parse error
    }
    throw new Error(msg)
  }
  if (res.status === 204) return undefined as unknown as T
  return res.json() as Promise<T>
}

export async function getListas(token: string): Promise<Lista[]> {
  return request<Lista[]>('/api/listas', token)
}

export async function deleteLista(token: string, id: string): Promise<void> {
  return request<void>(`/api/listas/${id}`, token, { method: 'DELETE' })
}

export async function renameLista(token: string, id: string, nombre: string): Promise<Lista> {
  return request<Lista>(`/api/listas/${id}`, token, {
    method: 'PATCH',
    body: JSON.stringify({ nombre }),
  })
}

export async function deleteListas(token: string, ids: string[]): Promise<void> {
  await Promise.all(ids.map((id) => deleteLista(token, id)))
}

export async function getPerfil(token: string): Promise<Perfil> {
  return request<Perfil>('/api/usuarios/perfil', token)
}

export async function updatePerfil(token: string, data: Partial<Perfil>): Promise<void> {
  return request<void>('/api/usuarios/perfil', token, {
    method: 'PATCH',
    body: JSON.stringify(data),
  })
}

export async function saveCredenciales(
  token: string,
  email: string,
  password: string
): Promise<void> {
  return request<void>('/api/usuarios/credenciales', token, {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

export async function getCredenciales(token: string): Promise<{ email: string; password: string }> {
  return request<{ email: string; password: string }>('/api/usuarios/credenciales', token)
}

export async function sendChat(
  token: string,
  mensaje: string,
  historial: ChatMessage[],
  carrito: CartItem[]
): Promise<ChatResponse> {
  return request<ChatResponse>('/api/agente/chat', token, {
    method: 'POST',
    body: JSON.stringify({ mensaje, historial, carrito }),
  })
}

export async function crearSesionMercadona(
  token: string,
  email: string,
  password: string,
  name?: string,
  lastName?: string,
): Promise<void> {
  return request<void>('/api/mercadona/sesion', token, {
    method: 'POST',
    body: JSON.stringify({ email, password, name, lastName }),
  })
}

export async function iniciarCheckout(
  token: string,
  productos: Array<{ product_id: string; quantity: number }>
): Promise<{ checkoutId: string; direcciones: Direccion[]; slots?: Slot[]; phoneSet: boolean }> {
  // First sync cart to Mercadona
  const cartRes = await fetch(`${API_BASE}/api/mercadona/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ productos }),
  })
  const cartData = await cartRes.json()

  if (cartRes.status === 401 && cartData.error === 'sin_sesion') {
    throw new Error('sin_sesion')
  }
  if (cartRes.status === 400 && cartData.error === 'sin_credenciales') {
    throw new Error('sin_credenciales')
  }
  if (!cartRes.ok) {
    throw new Error(parseErrorMsg(cartData as Record<string, unknown>, `Error ${cartRes.status}`))
  }

  // Then initiate checkout flow
  const iniRes = await fetch(`${API_BASE}/api/mercadona/checkout/iniciar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: '{}',
  })
  const iniData = await iniRes.json()

  if (iniRes.status === 401 && iniData.error === 'sin_sesion') {
    throw new Error('sin_sesion')
  }
  if (!iniRes.ok) {
    throw new Error(parseErrorMsg(iniData as Record<string, unknown>, `Error ${iniRes.status}`))
  }

  return iniData
}

export async function elegirDireccion(
  token: string,
  address: Direccion
): Promise<{ slots: Slot[] }> {
  return request<{ slots: Slot[] }>('/api/mercadona/checkout/direccion', token, {
    method: 'POST',
    body: JSON.stringify({ addressId: address.id, addressData: address }),
  })
}

export async function elegirSlot(
  token: string,
  slot: Slot
): Promise<{ tarjetas: Tarjeta[] }> {
  return request<{ tarjetas: Tarjeta[] }>('/api/mercadona/checkout/slot', token, {
    method: 'POST',
    body: JSON.stringify({ slotId: slot.id, date: slot.date, slotData: slot }),
  })
}

export async function establecerTelefono(
  token: string,
  phoneNationalNumber: string,
  phoneCountryCode = '34'
): Promise<void> {
  return request<void>('/api/mercadona/checkout/telefono', token, {
    method: 'POST',
    body: JSON.stringify({ phoneCountryCode, phoneNationalNumber }),
  })
}

export async function agregarTarjetaNueva(token: string): Promise<{ provider: string; authParams: Record<string, string> }> {
  return request<{ provider: string; authParams: Record<string, string> }>('/api/mercadona/checkout/nueva-tarjeta', token, {
    method: 'POST',
  })
}

export async function confirmarPedido(
  token: string,
  cardId: string | null
): Promise<ConfirmarResult> {
  const browser = {
    screenHeight: window.screen.height,
    screenWidth: window.screen.width,
    colorDepth: window.screen.colorDepth,
    tz: new Date().getTimezoneOffset(),
    language: navigator.language,
    javaEnabled: false,
  }
  return request<ConfirmarResult>('/api/mercadona/checkout/confirmar', token, {
    method: 'POST',
    body: JSON.stringify({ cardId, browser }),
  })
}

export async function getCheckoutEstado(token: string): Promise<EstadoResult> {
  return request<EstadoResult>('/api/mercadona/checkout/estado', token)
}

export async function getCompras(token: string): Promise<Compra[]> {
  return request<Compra[]>('/api/compras', token)
}

export async function checkHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(4000) })
    return res.ok
  } catch {
    return false
  }
}
