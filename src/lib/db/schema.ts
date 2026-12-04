/**
 * @fileoverview Drizzle-Schema der PostgreSQL-Datenhaltung (ADR 0013).
 *
 * Welle P0 legt nur das Fundament: noch keine Tabelle, nur die Erweiterungen
 * in der ersten Migration (`drizzle/0000_erweiterungen.sql`). Die Domaenen
 * ziehen ab Welle P1 hierher um; jede Tabelle muss auf PostgreSQL 18 (Server)
 * UND auf PGlite (Desktop, Tests) laufen.
 *
 * Migrationen erzeugen: `pnpm db:generate` (drizzle-kit, `drizzle.config.ts`).
 */

export const schema = {}

export type Schema = typeof schema
