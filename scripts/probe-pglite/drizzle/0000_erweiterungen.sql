-- Erweiterungen vor dem Schema (drizzle-kit erzeugt sie nicht selbst).
-- Auf PGlite muessen sie zusaetzlich beim Start geladen sein (extensions-Option).
CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS btree_gin;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS unaccent;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS citext;
