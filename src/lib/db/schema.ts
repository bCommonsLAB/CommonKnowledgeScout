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

// Welle P3 (Plan library-lebenszyklus §11.7): Sterne, Kommentare, Chats, Fragen,
// Story-Perspektiven, Erfassungs-Assistent. Nur angefuegt; die Repos lesen die
// Tabellen ueber diese Exporte (`db.select().from(...)`), nicht ueber `schema`.
export { sourceComments, sourceUserStates } from './schema/sterne-kommentare'
export { chats, queries } from './schema/chats-fragen'
export { userStoryPerspektiven, wizardSessions } from './schema/perspektiven-assistent'
// Welle P4: Auftraege des Workers (Plan library-lebenszyklus §11.8)
export { externalJobs, workerHeartbeats } from './schema/external-jobs'
// Welle P5: Twin-Index und Transkript-Abschnitte (Plan library-lebenszyklus §11.9).
export { shadowTwins, transcriptSegments } from './schema/shadow-twins'
// Welle P6: Index je Library (Plan library-lebenszyklus §11.10).
export { indexDokumente } from './schema/index-dokumente'
// Welle O4: Geraete-Schluessel der Web-Instanz (Plan offline-desktop, O4).
export { geraeteSchluessel } from './schema/geraete-schluessel'
