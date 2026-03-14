# 🧺 Cesta AI

Agente de IA que hace la compra del supermercado por ti.

## Estructura del proyecto

```
cesta-ai/
  backend/                 ← Código del servidor (TypeScript)
    server.ts              ← Servidor principal (Fastify)
    database.ts            ← Conexión a base de datos (Supabase)
    queue.ts               ← Cola de tareas (Redis + BullMQ)
    crypto.ts              ← Cifrado de credenciales (AES-256)
    types.ts               ← Tipos TypeScript
    agent/
      claude_agent.ts      ← Agente de IA (Claude de Anthropic)
  frontend/                ← Páginas web
    login.html             ← Pantalla de registro/login
    app.html               ← App principal
    desktop.html           ← Web-app de escritorio (pendiente)
  .credentials             ← Variables secretas (NO subir a GitHub)
  arrancar.sh              ← Script para arrancar todo
  package.json             ← Dependencias de Node.js
```

## Cómo arrancar

```bash
bash arrancar.sh
```

Luego abre: http://localhost:3000

## Stack técnico

- **Servidor**: Node.js + TypeScript + Fastify
- **Base de datos**: PostgreSQL en Supabase (Irlanda)
- **Auth**: Supabase Auth (email + Google)
- **IA**: Claude Sonnet (Anthropic)
- **Cola**: Redis + BullMQ
- **Frontend**: HTML/CSS/JS puro

## Variables en .credentials

| Variable | Para qué sirve |
|----------|---------------|
| DATABASE_URL | Conexión a PostgreSQL en Supabase |
| ANTHROPIC_API_KEY | Llamadas a Claude AI |
| SUPABASE_URL | URL del proyecto Supabase |
| SUPABASE_ANON_KEY | Key pública para el frontend |
| SUPABASE_SERVICE_KEY | Key privada para el backend |
| ENCRYPTION_KEY | Cifrar credenciales del supermercado |
| REDIS_HOST/PORT | Conexión a Redis local |
