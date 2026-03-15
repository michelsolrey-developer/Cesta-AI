# CESTA AI — Agent Context

## WHY — What is this project?

Cesta AI is an AI agent that automates grocery shopping for Spanish supermarkets (starting with Mercadona).
Users describe what they need in natural language → Claude interprets the order → the agent searches products, builds the cart, and triggers checkout.

## WHAT — Stack & Structure

**Runtime:** Node.js with TypeScript (`tsx` for dev, `node --loader tsx` for prod)
**Framework:** Fastify 5 (HTTP server, port 3000)
**Database:** PostgreSQL via Drizzle ORM + Supabase (auth + DB hosting)
**Queue:** BullMQ + Redis (async job processing for purchases)
**AI:** Anthropic SDK (`@anthropic-ai/sdk`) — Claude interprets natural language orders

```
backend/
  server.ts          — HTTP routes + auth middleware
  database.ts        — Drizzle schema (users, listasCompra, compras)
  definiciones.ts    — TypeScript types (JobCompra, ProductoInterpretado, etc.)
  queue.ts           — BullMQ queue setup
  crypto.ts          — AES-256 encryption for Mercadona credentials
  mercadona.ts       — Mercadona product search API
  mercadona_cart.ts  — Mercadona auth + cart replacement
  agent/
    claude_agent.ts  — Claude tool-use agent for order interpretation
frontend/
  landing.html       — Public landing page
  login.html         — Auth with Supabase
  app.html           — Main SPA
```

## HOW — Working on this project

**Start dev server:**
```bash
npm run dev
```

**Push DB schema changes:**
```bash
npm run db:push
```

**Health check:**
```
GET http://localhost:3000/health
```

**Auth pattern:** Every API route calls `verificarUsuario(req)` which validates a Supabase JWT from `Authorization: Bearer <token>`.

## Key conventions

- All API routes live in `backend/server.ts` — look there first for request/response shapes
- Credentials are always AES-256 encrypted via `backend/crypto.ts` before storage — never stored in plaintext
- The queue in `backend/queue.ts` handles async purchase execution — POST `/api/compras` enqueues, GET `/api/compras/:jobId` polls status
- Types are in `backend/definiciones.ts` — check there before defining new interfaces

## Additional context (read when relevant)

When working on specific areas, read these files before making changes:

| Topic | File |
|-------|------|
| DB schema / tables | `backend/database.ts` |
| Mercadona product search | `backend/mercadona.ts` |
| Cart / checkout flow | `backend/mercadona_cart.ts` |
| Claude agent / tool use | `backend/agent/claude_agent.ts` |
| Job types / TS interfaces | `backend/definiciones.ts` |
