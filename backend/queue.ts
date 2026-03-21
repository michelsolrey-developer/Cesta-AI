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

import { Queue } from 'bullmq'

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

// ── Note on Upstash compatibility ──────────────────────────────────────────
// BullMQ requires blocking Redis commands (BRPOPLPUSH, Lua scripts) that
// Upstash does not support. The Worker is therefore not started here.
// When the purchase queue is implemented it will need a standard Redis
// instance (e.g. Render Redis or Railway Redis), not Upstash.
//
// REDIS_URL (Upstash) is still used by pendingAuths.ts for 3DS token
// storage, which only needs GET/SET/DEL — fully supported by Upstash.
// ───────────────────────────────────────────────────────────────────────────

let _compraQueue: Queue | null = null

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
