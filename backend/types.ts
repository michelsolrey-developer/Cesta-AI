// ─────────────────────────────────────────────
// backend/types.ts — Tipos compartidos del backend
// ─────────────────────────────────────────────

// Payload que viaja por la cola de Redis cuando se encola una compra
export interface JobCompra {
  userId: string
  listaId: string
  supermercado: string
  codigoPostal: string
  modoEjecucion: 'manual' | 'automatica'
}

// Producto que devuelve Claude al interpretar un pedido en lenguaje natural
export interface ProductoInterpretado {
  id: string
  nombre: string
  terminoBusqueda: string
  cantidad: number
  unidad: string
  notas: string | null
}

export type SupermercadoId = 'mercadona' | 'carrefour' | 'alcampo' | 'eroski' | 'caprabo'

export type EstadoCompra = 'pendiente' | 'ejecutando' | 'completada' | 'error'

export type PlanUsuario = 'free' | 'pro' | 'familia'
