-- Welle P0 (ADR 0013): Erweiterungen vor jedem Schema. drizzle-kit kennt sie
-- nicht, darum eine eigene Migration (drizzle-kit generate --custom).
-- Auf PGlite muessen sie zusaetzlich beim Oeffnen geladen sein
-- (src/lib/db/pglite.ts); auf dem Server bringt sie das Image
-- pgvector/pgvector:0.8.7-pg18-bookworm mit. PostGIS folgt erst, wenn eine
-- Tabelle es braucht.
CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS unaccent;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS citext;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS btree_gin;
