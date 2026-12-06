/**
 * @fileoverview Tabelle `erschliessung_verbrauch` (Welle P1).
 *
 * In MongoDB eine Sammlung je Library (`erschliessung_verbrauch__<libraryId>`),
 * hier eine Tabelle mit Spalte `library_id`. Ein Eintrag je Job, Schritt und
 * Herkunft; `aufrufe` ist die JSON-Liste der Aufrufe (`VerbrauchAufruf[]`).
 * Zeitangaben bleiben ISO-Text wie in MongoDB: Filter `von`/`bis` vergleichen
 * dort Text, hier ebenso.
 */
import { index, jsonb, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

export const erschliessungVerbrauch = pgTable(
  'erschliessung_verbrauch',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    libraryId: text('library_id').notNull(),
    jobId: text('job_id').notNull(),
    schritt: text('schritt').notNull(),
    sourceItemId: text('source_item_id'),
    herkunft: text('herkunft').notNull(),
    nachtragLauf: text('nachtrag_lauf'),
    hochrechnung: jsonb('hochrechnung'),
    zeit: text('zeit').notNull(),
    aufrufe: jsonb('aufrufe').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('erschliessung_verbrauch_eintrag_unique').on(t.libraryId, t.jobId, t.schritt, t.herkunft),
    index('erschliessung_verbrauch_zeit').on(t.libraryId, t.zeit.desc()),
  ],
)
