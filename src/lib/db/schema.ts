/**
 * @fileoverview Drizzle-Schema der PostgreSQL-Datenhaltung (ADR 0013).
 *
 * Je Domaene eine Datei unter `./schema/`. Jede Tabelle muss auf PostgreSQL 18
 * (Server) UND auf PGlite (Desktop, Tests) laufen. Welle P1: `templates`,
 * `llm_models`, `erschliessung_verbrauch`; Welle P2: `library_accounts`,
 * `libraries` (Plan `library-lebenszyklus` §11).
 *
 * Migrationen erzeugen: `pnpm db:generate` (drizzle-kit, `drizzle.config.ts`).
 */
import { erschliessungVerbrauch } from './schema/erschliessung-verbrauch'
import { libraries, libraryAccounts } from './schema/libraries'
import { llmModels } from './schema/llm-models'
import { templates } from './schema/templates'

export { erschliessungVerbrauch, libraries, libraryAccounts, llmModels, templates }

export const schema = { erschliessungVerbrauch, libraries, libraryAccounts, llmModels, templates }

export type Schema = typeof schema

// Welle P5: Twin-Index und Transkript-Abschnitte (Plan library-lebenszyklus §11.9).
export { shadowTwins, transcriptSegments } from './schema/shadow-twins'
