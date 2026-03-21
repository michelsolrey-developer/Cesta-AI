// ─────────────────────────────────────────────
// backend/pendingAuths.ts — Redis store para tokens 3DS pendientes
//
// Cuando Mercadona devuelve 202 SCA-required, guardamos
// matchingData → userId en Redis con TTL de 10 min.
// Cuando el banco redirige a /checkout/ok, consumimos
// la entrada y finalizamos el pedido.
//
// Redis previene duplicados y sobrevive a reinicios del servidor.
// ─────────────────────────────────────────────

import Redis from 'ioredis'

function getRedisOptions() {
  if (process.env.REDIS_URL) {
    const url = new URL(process.env.REDIS_URL)
    return {
      host: url.hostname,
      port: Number(url.port),
      password: url.password || undefined,
      tls: url.protocol === 'rediss:' ? {} : undefined,
      lazyConnect: true,
      enableReadyCheck: false,
      maxRetriesPerRequest: 2,
    }
  }
  return {
    host: process.env.REDIS_HOST || 'localhost',
    port: Number(process.env.REDIS_PORT) || 6379,
    lazyConnect: true,
    enableReadyCheck: false,
    maxRetriesPerRequest: 2,
  }
}

const redis = new Redis(getRedisOptions())

redis.on('error', (err) => {
  console.error('[pendingAuths] Redis error:', err.message)
})

const PENDING_TTL_SECONDS  = 10 * 60 // 10 minutos
const CONSUMED_TTL_SECONDS = 60       // 1 minuto (ventana de idempotencia)

/** Registra un auth 3DS pendiente: matchingData → userId */
export async function setPendingAuth(matchingData: string, userId: string): Promise<void> {
  await redis.set(`pending_auth:${matchingData}`, userId, 'EX', PENDING_TTL_SECONDS)
}

/**
 * Consume un auth 3DS pendiente.
 * Devuelve userId si existe y no fue ya procesado; null en caso contrario.
 * Idempotente: callbacks duplicados del banco son ignorados.
 */
export async function consumePendingAuth(matchingData: string): Promise<string | null> {
  const consumedKey = `consumed_auth:${matchingData}`
  const pendingKey  = `pending_auth:${matchingData}`

  const alreadyConsumed = await redis.get(consumedKey)
  if (alreadyConsumed) {
    console.warn(`[pendingAuths] Callback duplicado para matchingData=${matchingData} — ignorado`)
    return null
  }

  const userId = await redis.get(pendingKey)
  if (!userId) return null

  await redis.del(pendingKey)
  await redis.set(consumedKey, '1', 'EX', CONSUMED_TTL_SECONDS)

  return userId
}
