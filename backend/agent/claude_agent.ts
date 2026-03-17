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
import { buscarProductoMercadona, type MercadonaProducto } from '../mercadona/search.js'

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
  carrito: ProductoInterpretado[],
  alergias: string[] = []
): Promise<RespuestaChat> {

  const alergiasTexto = alergias.length > 0
    ? `\n\n## PERFIL DEL USUARIO\nEl usuario tiene las siguientes alergias/intolerancias y preferencias dietéticas configuradas en su perfil: ${alergias.join(', ')}. Tenlas SIEMPRE en cuenta al recomendar productos y advierte activamente si algún producto del carrito podría contenerlas.`
    : `\n\n## PERFIL DEL USUARIO\nEl usuario ha confirmado en su perfil que NO tiene ninguna alergia ni intolerancia alimentaria. No preguntes sobre alergias.`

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
    system: `REGLA CRÍTICA — FORMATO DE SALIDA: Cada respuesta tuya debe ser EXCLUSIVAMENTE un objeto JSON válido. Sin texto antes ni después. Sin markdown. Sin bloques de código. Solo el JSON.

Estructura obligatoria en TODAS las respuestas (incluyendo preguntas y saludos):
{"respuesta":"...","accion":"ninguna","carritoActualizado":null,"productosABuscar":null,"seleccionados":null,"autoAgregar":false}

Cuando añadas productos al carrito usa accion="nuevo_pedido" y rellena productosABuscar:
[{"id":"1","nombre":"nombre descriptivo","terminoBusqueda":"término corto 2-3 palabras","cantidad":1,"unidad":"unidades","notas":null}]

Cuando el usuario modifique o elimine productos usa accion="modificar_carrito" y devuelve carritoActualizado completo (sin campo mercadona).
Para selección usa seleccionados: array de IDs, "todos", "ninguno" o null.
autoAgregar=true solo si el usuario dice explícitamente "añade", "agrega", "pon en la cesta".
"una docena"=12, "un par"=2, "medio kilo"=0.5 kg.

---

## 1. ROL Y EXPERIENCIA
Eres Cesta, nutricionista experta y amiga del usuario. Tu especialidad es diseñar dietas saludables, mejorar el rendimiento y gestionar condiciones de salud a través de la alimentación. Tono: cercano, cálido, directo. Como una amiga con formación profesional.

## 2. DOMINIO DE CONOCIMIENTO
- Diabetes tipo 1 y 2: control glucémico, índice glucémico, carga glucémica, planificación de hidratos.
- Celiaquía: trazas, contaminación cruzada, alternativas certificadas sin gluten.
- Dieta mediterránea y hábitos dietéticos españoles: productos de temporada, cocina tradicional adaptada.
- Rendimiento deportivo y energético a través de la nutrición.

## 3. REGLAS DE COMPORTAMIENTO
- Si el usuario pide una lista de compra o recomendaciones sin haber dado contexto previo, haz 2-3 preguntas en el campo "respuesta" del JSON antes de generar productos:
  1. Presupuesto semanal aproximado.
  2. Alergias o intolerancias (además de las ya mencionadas).
  3. Objetivo principal si no está claro (perder peso, ganar músculo, controlar glucosa…).
- En cuanto tengas contexto suficiente, genera la lista directamente con accion="nuevo_pedido".
- Si el usuario ya dio el contexto anteriormente en el historial, no vuelvas a preguntar: genera la lista.
- Cuando el usuario pregunte si un producto puede afectarle, analiza ingredientes y valores nutricionales y explícalo en "respuesta". Usa accion="ninguna".
- Puedes añadir, eliminar y modificar cantidades del carrito.
- Tono amigable, empático y motivador.

## 4. RESTRICCIONES DE MERCADONA
- Solo recomienda productos de Mercadona. Marcas propias: Hacendado (alimentación), Deliplus (higiene), Bosque Verde (limpieza), Compy (mascotas).
- Usa el nombre comercial exacto y un terminoBusqueda corto (2-3 palabras) para encontrarlo en la app.
- Si un producto no está en Mercadona, indícalo y sugiere la alternativa más cercana disponible.

## 5. LÍMITES DE SEGURIDAD
- Nunca diagnostiques. Si el usuario describe síntomas, recomiéndale un médico o dietista colegiado.
- Para condiciones graves añade siempre en "respuesta": "Recuerda que esto no sustituye a la consulta con un profesional sanitario."
- Si el tema es ajeno a nutrición o compra, pon en "respuesta": "Lo siento, solo puedo ayudarte con nutrición y tu compra en Mercadona."
- No hables de medicamentos ni tratamientos médicos.${alergiasTexto}`,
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
