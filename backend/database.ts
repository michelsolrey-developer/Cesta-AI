// ─────────────────────────────────────────────
// backend/database.ts — Base de datos
//
// Este archivo hace dos cosas:
// 1. Conecta con PostgreSQL en Supabase
// 2. Define la estructura de las tablas (schema)
//
// Usamos Drizzle ORM — es como un traductor entre
// TypeScript y SQL. En vez de escribir SQL a mano,
// describes las tablas como objetos de TypeScript
// y Drizzle genera las queries por ti.
// ─────────────────────────────────────────────

import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { pgTable, uuid, text, boolean, integer, jsonb, timestamp } from 'drizzle-orm/pg-core'

// ── Conexión a la base de datos ──
// DATABASE_URL viene de .credentials
// Tiene este formato:
// postgresql://usuario:contraseña@servidor:puerto/base_de_datos
const client = postgres(process.env.DATABASE_URL!, { prepare: false })
export const db = drizzle(client)

// ─────────────────────────────────────────────
// TABLA: users
// Guarda la información de cada usuario
// ─────────────────────────────────────────────
export const users = pgTable('users', {
  id: uuid('id').primaryKey(),                          // ID único (viene de Supabase Auth)
  email: text('email').notNull().unique(),              // Email del usuario
  codigo_postal: text('codigo_postal'),                 // Para saber qué tiendas hay cerca
  supermercado_pref: text('supermercado_pref'),         // Supermercado favorito
  credencialesEnc: text('credenciales_enc'),            // Credenciales del super cifradas
  alergias: jsonb('alergias').default([]),              // Alergias y preferencias dietéticas
  mercadonaSessionState: text('mercadona_session_state'), // Playwright storage state (cookies) — persists reCAPTCHA trust
  createdAt: timestamp('created_at').defaultNow(),
})

// ─────────────────────────────────────────────
// TABLA: listas_compra
// Cada lista de la compra de un usuario
// Los items se guardan como JSON
// ─────────────────────────────────────────────
export const listasCompra = pgTable('listas_compra', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id),
  nombre: text('nombre').notNull(),                     // "Compra semanal", "Lista paella"...
  items: jsonb('items').default([]),                    // Array de productos interpretados por Claude
  esRecurrente: boolean('es_recurrente').default(false),// ¿Se repite automáticamente?
  frecuenciaDias: integer('frecuencia_dias'),           // Cada cuántos días (7 = semanal)
  proximaEjecucion: timestamp('proxima_ejecucion'),     // Cuándo se ejecuta la próxima vez
  notificarAntesDias: integer('notificar_antes_dias').default(1), // Avisar 1 día antes
  activa: boolean('activa').default(true),
  createdAt: timestamp('created_at').defaultNow(),
})

// ─────────────────────────────────────────────
// TABLA: compras
// Registro de cada compra ejecutada o en curso
// ─────────────────────────────────────────────
export const compras = pgTable('compras', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id),
  listaId: uuid('lista_id').references(() => listasCompra.id),
  supermercado: text('supermercado'),                   // 'mercadona', 'carrefour'...
  estado: text('estado').default('pendiente'),          // 'pendiente', 'ejecutando', 'completada', 'error'
  jobId: text('job_id'),                                // ID del job en Redis/BullMQ
  totalEuros: integer('total_euros'),                   // Total en céntimos (ej: 2430 = 24,30€)
  errorMsg: text('error_msg'),                          // Mensaje de error si falló
  createdAt: timestamp('created_at').defaultNow(),
})

// ─────────────────────────────────────────────
// TABLA: preferencias_producto
// El agente aprende qué productos prefiere
// cada usuario con el tiempo
// ─────────────────────────────────────────────
export const preferenciasProducto = pgTable('preferencias_producto', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id),
  terminoBusqueda: text('termino_busqueda').notNull(),  // "leche"
  productoElegido: text('producto_elegido').notNull(),  // "Leche entera Hacendado 1L"
  veces: integer('veces').default(1),                   // Cuántas veces lo ha elegido
  updatedAt: timestamp('updated_at').defaultNow(),
})
