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
- "una docena" = cantidad 12
- "un par" = cantidad 2  
- "medio kilo" = cantidad 0.5, unidad "kg"
- Si no especifica cantidad, pon 1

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
