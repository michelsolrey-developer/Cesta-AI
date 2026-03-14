// ─────────────────────────────────────────────
// backend/crypto.ts — Cifrado de credenciales
//
// Cuando un usuario guarda sus credenciales
// del supermercado (email + contraseña de
// Mercadona, por ejemplo), no las guardamos
// en texto plano en la base de datos.
//
// Las ciframos con AES-256-GCM, el mismo
// algoritmo que usa la banca online.
//
// La ENCRYPTION_KEY del .credentials es la
// llave maestra. Sin ella, los datos cifrados
// son completamente ilegibles.
//
// Importante: cada usuario tiene su propio
// "salt" basado en su userId, así que aunque
// dos usuarios tuviesen la misma contraseña,
// los datos cifrados serían distintos.
// ─────────────────────────────────────────────

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto'

// ── Función auxiliar: derivar clave ──
// Combina la ENCRYPTION_KEY global con el userId
// para crear una clave única por usuario
function derivarClave(userId: string): Buffer {
  const masterKey = process.env.ENCRYPTION_KEY || 'clave_por_defecto_cambiar_en_produccion'
  return scryptSync(masterKey, userId, 32) // 32 bytes = 256 bits
}

// ─────────────────────────────────────────────
// CIFRAR credenciales
// Input:  { email: 'user@mercadona.com', password: '1234' }
// Output: string cifrado en formato 'iv:datos_cifrados'
// ─────────────────────────────────────────────
export function cifrarCredenciales(
  credenciales: { email: string; password: string },
  userId: string
): string {
  const clave = derivarClave(userId)
  const iv = randomBytes(16) // Vector de inicialización aleatorio

  const cipher = createCipheriv('aes-256-gcm', clave, iv)
  const datos = JSON.stringify(credenciales)

  const cifrado = Buffer.concat([
    cipher.update(datos, 'utf8'),
    cipher.final()
  ])
  const authTag = cipher.getAuthTag()

  // Guardamos iv + authTag + datos cifrados en base64
  return [
    iv.toString('hex'),
    authTag.toString('hex'),
    cifrado.toString('hex')
  ].join(':')
}

// ─────────────────────────────────────────────
// DESCIFRAR credenciales
// Input:  string en formato 'iv:authTag:datos'
// Output: { email: '...', password: '...' }
// ─────────────────────────────────────────────
export function descifrarCredenciales(
  cifrado: string,
  userId: string
): { email: string; password: string } {
  const [ivHex, authTagHex, datosHex] = cifrado.split(':')
  const clave = derivarClave(userId)
  const iv = Buffer.from(ivHex, 'hex')
  const authTag = Buffer.from(authTagHex, 'hex')
  const datos = Buffer.from(datosHex, 'hex')

  const decipher = createDecipheriv('aes-256-gcm', clave, iv)
  decipher.setAuthTag(authTag)

  const descifrado = Buffer.concat([
    decipher.update(datos),
    decipher.final()
  ])

  return JSON.parse(descifrado.toString('utf8'))
}
