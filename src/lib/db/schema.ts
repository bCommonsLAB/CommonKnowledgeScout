/**
 * @fileoverview Drizzle-Schema der PostgreSQL-Datenhaltung (ADR 0013).
 *
 * Je Domaene eine Datei unter `./schema/`. Jede Tabelle muss auf PostgreSQL 18
 * (Server) UND auf PGlite (Desktop, Tests) laufen. Welle P1: `templates`,
 * `llm_models`, `erschliessung_verbrauch` (Plan `library-lebenszyklus` §11).
 *
 * Migrationen erzeugen: `pnpm db:generate` (drizzle-kit, `drizzle.config.ts`).
 */
import { erschliessungVerbrauch } from './schema/erschliessung-verbrauch'
import { llmModels } from './schema/llm-models'
import { templates } from './schema/templates'

export { erschliessungVerbrauch, llmModels, templates }

export const schema = { erschliessungVerbrauch, llmModels, templates }

export type Schema = typeof schema
