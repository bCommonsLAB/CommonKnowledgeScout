// drizzle-kit: Migrationen der PostgreSQL-Datenhaltung erzeugen (ADR 0013).
//   pnpm db:generate                 Schema-Aenderung aus src/lib/db/schema.ts
//   pnpm db:generate --custom --name <name>   eigene SQL-Migration (z. B. Erweiterungen)
// Eingespielt werden die Migrationen ueber migrieren() aus src/lib/db/postgres.ts,
// auf beiden Treibern (PostgreSQL 18 und PGlite).
import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/lib/db/schema.ts',
  out: './drizzle',
})
