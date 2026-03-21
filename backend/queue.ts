// ─────────────────────────────────────────────
// backend/queue.ts — Sistema de colas
//
// Cuando un usuario pide ejecutar una compra,
// no la ejecutamos en el momento (tardaría
// 2-3 minutos y el navegador esperaría colgado).
//
// En su lugar, añadimos la compra a una COLA
// en Redis. Un worker (proceso separado) va
// cogiendo tareas de la cola y ejecutándolas
// en segundo plano.
//
// Es como el sistema de tickets de un banco:
// el cajero (servidor) te da el número y sigues
// con tu vida. Cuando te llaman, ya está hecho.
//
// Librería: BullMQ (la más usada con Redis)
// ─────────────────────────────────────────────

import { Queue, Worker } from 'bullmq'

// Configuración de Redis
// Soporta Upstash (REDIS_URL=rediss://...) o Redis local
function getRedisConnection() {
  if (process.env.REDIS_URL) {
    const url = new URL(process.env.REDIS_URL)
    return {
      host: url.hostname,
      port: Number(url.port),
      password: url.password || undefined,
      tls: url.protocol === 'rediss:' ? {} : undefined,
    }
  }
  return {
    host: process.env.REDIS_HOST || 'localhost',
    port: Number(process.env.REDIS_PORT) || 6379,
  }
}

// ── Lazy initialization ──
// Queue and Worker are only created when Redis is actually available.
// If REDIS_URL is missing the server still starts — queued purchases
// will fail gracefully instead of crashing on startup.

let _compraQueue: Queue | null = null
let _compraWorker: Worker | null = null

function isRedisConfigured(): boolean {
  return !!(process.env.REDIS_URL || process.env.REDIS_HOST)
}

export function getCompraQueue(): Queue {
  if (!_compraQueue) {
    if (!isRedisConfigured()) throw new Error('REDIS_URL no configurado — añádelo en las variables de entorno de Render')
    _compraQueue = new Queue('compras', { connection: getRedisConnection() })
  }
  return _compraQueue
}

function initWorker() {
  if (_compraWorker || !isRedisConfigured()) return
  _compraWorker = new Worker('compras', async (job) => {
    console.log(`\n🤖 Ejecutando compra #${job.id}`)
    console.log(`   Usuario: ${job.data.userId}`)
    console.log(`   Supermercado: ${job.data.supermercado}`)
    console.log(`   Lista: ${job.data.listaId}`)

    // TODO: Aquí llamaremos al agente browser
    // cuando implementemos Playwright
    // await ejecutarCompraConBrowser(job.data)

    console.log(`✅ Compra #${job.id} completada\n`)
    return { ok: true }
  }, {
    connection: getRedisConnection(),
    concurrency: 3,
  })

  _compraWorker.on('completed', (job) => console.log(`✅ Job ${job.id} completado`))
  _compraWorker.on('failed', (job, err) => console.error(`❌ Job ${job?.id} falló:`, err.message))
}

// Start worker only if Redis is available
if (isRedisConfigured()) {
  initWorker()
} else {
  console.warn('[queue] REDIS_URL no configurado — cola de compras desactivada. Añade REDIS_URL en Render para activarla.')
}
