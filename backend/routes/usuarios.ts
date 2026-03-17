// ─────────────────────────────────────────────
// backend/routes/usuarios.ts — Perfil y credenciales del usuario
// ─────────────────────────────────────────────

import type { FastifyPluginAsync } from 'fastify'
import { eq } from 'drizzle-orm'
import { db, users } from '../database.js'
import { cifrarCredenciales, descifrarCredenciales } from '../crypto.js'
import { verificarUsuario } from '../auth.js'

export const usuariosRoutes: FastifyPluginAsync = async (app) => {

  // GET /api/usuarios/perfil — datos del perfil
  app.get('/api/usuarios/perfil', async (req) => {
    const user = await verificarUsuario(req)
    return {
      id: user.id,
      email: user.email,
      codigo_postal: user.codigo_postal,
      supermercado_pref: user.supermercado_pref,
      alergias: (user.alergias as string[]) || [],
      createdAt: user.createdAt,
      tieneCredenciales: !!user.credencialesEnc,
    }
  })

  // PATCH /api/usuarios/perfil — actualizar código postal y supermercado
  app.patch('/api/usuarios/perfil', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { codigo_postal, supermercado_pref, alergias } = req.body as any

    const updates: Record<string, unknown> = {}
    if (codigo_postal !== undefined) updates.codigo_postal = String(codigo_postal).trim()
    if (supermercado_pref !== undefined) updates.supermercado_pref = String(supermercado_pref).trim()
    if (alergias !== undefined) updates.alergias = Array.isArray(alergias) ? alergias : []

    if (Object.keys(updates).length === 0)
      return reply.status(400).send({ error: 'Nada que actualizar' })

    const [updated] = await db.update(users)
      .set(updates)
      .where(eq(users.id, user.id))
      .returning()

    return { ok: true, user: updated }
  })

  // POST /api/usuarios/credenciales — guardar credenciales cifradas
  app.post('/api/usuarios/credenciales', async (req, reply) => {
    const user = await verificarUsuario(req)
    const { email, password } = req.body as { email: string; password: string }

    if (!email || !password)
      return reply.status(400).send({ error: 'email y password requeridos' })

    const credencialesEnc = cifrarCredenciales({ email, password }, user.id)
    await db.update(users).set({ credencialesEnc }).where(eq(users.id, user.id))

    return { ok: true, mensaje: 'Credenciales guardadas de forma segura' }
  })

  // GET /api/usuarios/credenciales — obtener credenciales descifradas
  app.get('/api/usuarios/credenciales', async (req, reply) => {
    const user = await verificarUsuario(req)
    if (!user.credencialesEnc)
      return reply.status(404).send({ error: 'sin_credenciales' })

    const creds = descifrarCredenciales(user.credencialesEnc, user.id)
    return { email: creds.email, password: creds.password }
  })
}
