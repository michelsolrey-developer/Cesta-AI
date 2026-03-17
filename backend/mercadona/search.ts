// ─────────────────────────────────────────────
// backend/mercadona/search.ts — Integración con Mercadona vía Algolia
//
// Mercadona usa Algolia como motor de búsqueda interno.
// Credenciales obtenidas inspeccionando las peticiones
// de red de tienda.mercadona.es.
//
// Índice: products_prod_{wh}_{lang}
// ─────────────────────────────────────────────

const ALGOLIA_APP_ID = '7UZJKL1DJ0'
const ALGOLIA_API_KEY = '9d8f2e39e90df472b4f2e559a116fe17'
const ALGOLIA_HOST = `https://${ALGOLIA_APP_ID}-dsn.algolia.net`

// Mapa código postal (primeros 2 dígitos) → almacén Mercadona
const ALMACEN_POR_PROVINCIA: Record<string, string> = {
  '08': 'bcn1', // Barcelona
  '28': 'mad1', // Madrid
  '29': 'agm1', // Málaga
  '41': 'sev1', // Sevilla
  '46': 'vlc1', // Valencia
  '03': 'alc1', // Alicante
  '48': 'bil1', // Bilbao
  '15': 'lco1', // A Coruña
  '30': 'mur1', // Murcia
}

export function almacenDesdePostal(codigoPostal: string): string {
  const provincia = codigoPostal?.slice(0, 2) || ''
  return ALMACEN_POR_PROVINCIA[provincia] || 'mad1'
}

export interface MercadonaProducto {
  id: string | number
  slug: string
  nombre: string
  precio: number
  precioStr: string
  precioUnidad: string
  imagen: string | null
  url: string
}

export async function buscarProductoMercadona(
  query: string,
  codigoPostal = '28001'
): Promise<MercadonaProducto | null> {
  try {
    const wh = almacenDesdePostal(codigoPostal)
    const index = `products_prod_${wh}_es`
    const url = `${ALGOLIA_HOST}/1/indexes/${index}/query`

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-algolia-api-key': ALGOLIA_API_KEY,
        'x-algolia-application-id': ALGOLIA_APP_ID,
      },
      body: JSON.stringify({ query, hitsPerPage: 5 }),
    })

    if (!res.ok) {
      console.error(`[Mercadona] Algolia HTTP ${res.status} para "${query}"`)
      return null
    }

    const data = await res.json() as any
    const hits: any[] = data.hits || []
    if (hits.length === 0) return null

    // Filter out non-food products (cleaning, hygiene) unless the query explicitly targets them.
    // Mercadona's Algolia index mixes food and household items; a generic term like "vinagre"
    // would otherwise return "Vinagre de Limpieza" (Bosque Verde) before rice vinegar.
    const CLEANING_BRANDS = ['bosque verde', 'deliplus', 'compy']
    const isCleaningQuery = /limpi|fregasuelo|lej[ií]a|detergent|desengras|suavizante|amoniaco|desinfect/i.test(query)
    const isFoodQuery = !isCleaningQuery

    const foodHits = isFoodQuery
      ? hits.filter((h: any) => {
          const brand = (h.brand || '').toLowerCase()
          const name = (h.display_name || '').toLowerCase()
          const isHousehold = CLEANING_BRANDS.some(b => brand.includes(b)) ||
            /limpi|fregasuelo|lej[ií]a|detergent|desengras|suavizante/i.test(name)
          return !isHousehold
        })
      : hits

    const p = (foodHits.length > 0 ? foodHits[0] : hits[0])
    const id = p.id ?? p.objectID
    const slug = p.slug || ''
    const precio = parseFloat(p.price_instructions?.unit_price || '0')

    return {
      id,
      slug,
      nombre: p.display_name,
      precio,
      precioStr: precio.toFixed(2) + ' €',
      precioUnidad: p.price_instructions?.unit_size || '',
      imagen: p.thumbnail || null,
      url: `https://tienda.mercadona.es/product/${id}/${slug}`,
    }
  } catch(e) {
    console.error(`[Mercadona] Error buscando "${query}":`, e)
    return null
  }
}
