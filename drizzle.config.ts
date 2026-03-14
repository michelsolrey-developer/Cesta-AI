import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema: './backend/database.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
})
