// ─────────────────────────────────────────────
// backend/agent/claude_agent.ts — Agente de IA
//
// Este archivo es el cerebro de Cesta AI.
// Recibe texto en lenguaje natural del usuario
// y usa Claude (Anthropic) para convertirlo en
// una lista estructurada de productos.
//
// Ejemplo:
// Input:  "necesito leche, pan y una docena de huevos"
// Output: [{nombre:"Leche entera", cantidad:1, unidad:"litro"...}, ...]
// ─────────────────────────────────────────────

import Anthropic from '@anthropic-ai/sdk'
import { buscarProductoMercadona, type MercadonaProducto } from '../mercadona.js'

// Inicializar el cliente de Anthropic
// La API key se carga desde .credentials
const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
})

// Tipo de un producto interpretado
export interface ProductoInterpretado {
  id: string
  nombre: string           // Nombre descriptivo: "Leche entera"
  terminoBusqueda: string  // Término corto para buscar: "leche entera"
  cantidad: number         // Número: 2
  unidad: string           // "litros", "unidades", "kg", "pack"
  notas: string | null     // Especificaciones extra o null
  mercadona: MercadonaProducto | null  // Producto real de Mercadona
}

// ─────────────────────────────────────────────
// FUNCIÓN PRINCIPAL: interpretarPedido
//
// Recibe el texto del usuario y devuelve
// un array de productos estructurados.
// ─────────────────────────────────────────────

export async function interpretarPedido(pedidoLibre: string, codigoPostal = '28001'): Promise<ProductoInterpretado[]> {

  const respuesta = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 1024,
    messages: [
      {
        role: 'user',
        content: `Eres un asistente de compras para supermercados españoles (Mercadona, Carrefour, etc).

El usuario quiere comprar: "${pedidoLibre}"

Extrae los productos e interpreta cantidades en lenguaje natural.
Devuelve ÚNICAMENTE un array JSON válido, sin texto adicional, sin markdown, sin explicaciones.

Reglas:
- "una docena" = interpretar que son 12 unidades en total del producto, pero no cantidad de items a añadir en la cesta.
- "un par" = interpretar que son 12 unidades en total del producto, pero no cantidad de items a añadir en la cesta. 
- "medio kilo" = cantidad 0.5, unidad "kg"
- Si no especifica cantidad, pregunta cuantas unidades quiere.

Formato exacto de cada producto:
{
  "id": "número correlativo como string",
  "nombre": "nombre descriptivo del producto",
  "terminoBusqueda": "término corto para buscar en el super (2-3 palabras)",
  "cantidad": número,
  "unidad": "unidades|litros|kg|gramos|pack|latas",
  "notas": "especificación extra o null"
}`
      }
    ]
  })

  // Extraer el texto de la respuesta
  let texto = respuesta.content[0].type === 'text' ? respuesta.content[0].text : '[]'

  // Limpiar markdown si Claude envuelve la respuesta en ```json ... ```
  texto = texto.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()

  // Parsear el JSON
  let productos: ProductoInterpretado[]
  try {
    const parsed = JSON.parse(texto)
    productos = Array.isArray(parsed) ? parsed : []
  } catch (error) {
    console.error('Error parseando respuesta de Claude:', error, texto)
    return []
  }

  // Enriquecer cada producto con datos reales de Mercadona
  console.log(`[Mercadona] Buscando ${productos.length} productos...`)
  const enriquecidos = await Promise.all(
    productos.map(async (p) => ({
      ...p,
      mercadona: await buscarProductoMercadona(p.terminoBusqueda, codigoPostal)
    }))
  )

  return enriquecidos
}

// ─────────────────────────────────────────────
// TIPOS para el agente conversacional del carrito
// ─────────────────────────────────────────────

export interface RespuestaChat {
  respuesta: string
  accion: 'ninguna' | 'modificar_carrito' | 'nuevo_pedido'
  carritoActualizado?: ProductoInterpretado[] | null
  productosABuscar?: Array<Omit<ProductoInterpretado, 'mercadona'>> | null
  seleccionados?: string[] | 'todos' | 'ninguno' | null
  autoAgregar?: boolean  // true = añadir al carrito automáticamente sin botón
  listaId?: string | null
  listaNombre?: string | null
}

// ─────────────────────────────────────────────
// FUNCIÓN: chatConAgente
//
// Agente conversacional con contexto del carrito.
// Maneja tanto nuevos pedidos como modificaciones
// del carrito existente usando historial multi-turno.
// ─────────────────────────────────────────────

export async function chatConAgente(
  mensaje: string,
  historial: Array<{ role: 'user' | 'assistant'; content: string }>,
  carrito: ProductoInterpretado[]
): Promise<RespuestaChat> {

  const carritoTexto = carrito.length > 0
    ? carrito.map((p) =>
        `[ID:${p.id}] ${p.nombre} — ${p.cantidad} ${p.unidad}` +
        (p.mercadona ? ` (${p.mercadona.nombre}, ${p.mercadona.precioStr || 'sin precio'})` : ' (no disponible en Mercadona)')
      ).join('\n')
    : '(vacío)'

  const mensajeConContexto = `Carrito actual:\n${carritoTexto}\n\nEl usuario dice: "${mensaje}"`

  const mensajes: Array<{ role: 'user' | 'assistant'; content: string }> = [
    ...historial,
    { role: 'user', content: mensajeConContexto }
  ]

  const respuesta = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 2048,
    system: `Eres el agente de la cesta de la compra de Cesta AI para supermercados españoles.

Ayudas al usuario a gestionar su carrito de la compra. Puedes:
- Interpretar nuevos pedidos en lenguaje natural para añadir productos
- Modificar cantidades de productos existentes en el carrito
- Eliminar productos del carrito
- Seleccionar/deseleccionar productos para el checkout

Responde SIEMPRE con un JSON válido sin texto adicional:
{
  "respuesta": "mensaje breve y amigable en español para el usuario",
  "accion": "ninguna" | "modificar_carrito" | "nuevo_pedido",
  "carritoActualizado": [array completo del carrito modificado] | null,
  "productosABuscar": [array de nuevos productos] | null,
  "seleccionados": ["id1","id2",...] | "todos" | "ninguno" | null,
  "autoAgregar": true | false
}

Reglas:
- Si el usuario pide NUEVOS productos → accion="nuevo_pedido", rellena "productosABuscar" con formato: {id, nombre, terminoBusqueda, cantidad, unidad, notas}
- Si el usuario modifica/elimina del carrito → accion="modificar_carrito", devuelve "carritoActualizado" con el array COMPLETO (mantén los IDs originales, sin el campo "mercadona")
- Para selección → "seleccionados": IDs a seleccionar, "todos" = todos, "ninguno" = ninguno, null = sin cambios
- "autoAgregar": pon true si el usuario pide EXPLÍCITAMENTE añadir al carrito (frases como "añade X al carrito", "agrega Y", "pon Z en la cesta", "mete también X"). Pon false si solo está describiendo una lista o explorando productos.
- "una docena" = 12 unidades, "un par" = 2, "medio kilo" = 0.5 kg
- Siempre responde en español, de forma concisa y útil`,
    messages: mensajes
  })

  let texto = respuesta.content[0].type === 'text' ? respuesta.content[0].text : '{}'
  texto = texto.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()

  try {
    return JSON.parse(texto) as RespuestaChat
  } catch {
    return { respuesta: 'Lo siento, no entendí bien. ¿Puedes repetirlo de otra forma?', accion: 'ninguna' }
  }
}
