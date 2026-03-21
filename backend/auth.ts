// ─────────────────────────────────────────────
// backend/auth.ts — Verificación de usuario via Supabase JWT
//
// Todas las rutas protegidas llaman a verificarUsuario(req).
// Si el token es válido devuelve el usuario de la BD;
// si no, lanza un error con statusCode 401 que Fastify
// convierte automáticamente en una respuesta 401.
// ─────────────────────────────────────────────

import { createClient } from '@supabase/supabase-js'
import { eq } from 'drizzle-orm'
import { db, users } from './database.js'

export async function verificarUsuario(req: any) {
  const auth = req.headers.authorization
  if (!auth) throw { statusCode: 401, message: 'No autorizado - falta el token' }

  const token = auth.replace('Bearer ', '')

  const supabase = createClient(
    process.env.SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_KEY || ''
  )
  const { data: { user }, error } = await supabase.auth.getUser(token)
  if (error || !user) {
    console.error('[auth] getUser error:', error?.message, '| SUPABASE_URL:', process.env.SUPABASE_URL?.slice(0, 40))
    throw { statusCode: 401, message: 'Token inválido o expirado' }
  }

  // Buscar en BD por id o email
  let [dbUser] = await db.select().from(users).where(eq(users.id, user.id))
  if (!dbUser) {
    [dbUser] = await db.select().from(users).where(eq(users.email, user.email!))
  }

  // Crear automáticamente si es la primera vez
  if (!dbUser) {
    const [nuevo] = await db.insert(users).values({
      id: user.id,
      email: user.email!,
      codigo_postal: '',
      supermercado_pref: 'mercadona',
    } as any).onConflictDoNothing().returning()
    dbUser = nuevo
  }

  return dbUser
}
