// ─────────────────────────────────────────────
// backend/types.ts — Tipos TypeScript
//
// TypeScript es JavaScript con tipos.
// Los tipos son como contratos: definen
// exactamente qué forma tienen los datos.
//
// Si en algún sitio intentas pasar un dato
// con la forma incorrecta, TypeScript te
// avisa antes de que llegues a ejecutarlo.
//
// Es como tener un revisor automático de
// errores que trabaja mientras programas.
// ─────────────────────────────────────────────

// ── Tipo: JobCompra ──
// La forma exacta del mensaje que se envía
// a la cola de Redis cuando se pide una compra.
// El worker lo recibe con exactamente esta forma.
export interface JobCompra {
  userId: string          // ID del usuario que pidió la compra
  listaId: string         // ID de la lista que se va a comprar
  supermercado: string    // 'mercadona', 'carrefour', 'alcampo', 'eroski', 'caprabo'
  codigoPostal: string    // Para encontrar la tienda más cercana
  modoEjecucion: 'manual' | 'automatica'  // ¿Lo pidió el usuario o fue programado?
}

// ── Tipo: ProductoInterpretado ──
// Lo que devuelve Claude al interpretar
// un pedido en lenguaje natural
export interface ProductoInterpretado {
  id: string
  nombre: string           // "Leche entera"
  terminoBusqueda: string  // "leche entera" (para buscar en el super)
  cantidad: number         // 2
  unidad: string           // "litros", "unidades", "kg", "pack"
  notas: string | null     // "sin lactosa", "marca Hacendado", etc.
}

// ── Tipo: SupermercadoId ──
// Los supermercados disponibles en Cesta AI
export type SupermercadoId = 'mercadona' | 'carrefour' | 'alcampo' | 'eroski' | 'caprabo'

// ── Tipo: EstadoCompra ──
// Los estados por los que pasa una compra
export type EstadoCompra = 
  | 'pendiente'    // Añadida a la cola, esperando
  | 'ejecutando'   // El agente browser está comprando ahora mismo
  | 'completada'   // Compra finalizada con éxito
  | 'error'        // Algo fue mal, ver errorMsg

// ── Tipo: PlanUsuario ──
export type PlanUsuario = 'free' | 'pro' | 'familia'
