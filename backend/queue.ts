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
const conexionRedis = getRedisConnection()

// ── La cola de compras ──
// Aquí se añaden los jobs cuando un usuario pide ejecutar una compra
export const compraQueue = new Queue('compras', {
  connection: conexionRedis,
})

// ── El worker ──
// Este proceso coge un job de la cola y lo ejecuta
// Cuando lleguemos al agente browser (Playwright),
// aquí es donde llamaremos a browser.ts
export const compraWorker = new Worker('compras', async (job) => {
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
  connection: conexionRedis,
  concurrency: 3, // Máximo 3 compras simultáneas
})

// Eventos del worker para logging
compraWorker.on('completed', (job) => {
  console.log(`✅ Job ${job.id} completado`)
})

compraWorker.on('failed', (job, err) => {
  console.error(`❌ Job ${job?.id} falló:`, err.message)
})
