/**
 * @fileoverview Tabelle `llm_models` (Welle P1): globale Liste der Sprachmodelle.
 *
 * Spalten wie `LlmModelAdmin`. `id` ist die Kennung aus MongoDB (`_id`, meist
 * gleich `modelId`); Schluessel der Verwaltung ist `model_id`. Zeitangaben
 * bleiben ISO-Text wie in MongoDB, damit sie unveraendert zurueckkommen.
 */
import { boolean, index, integer, jsonb, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core'

export const llmModels = pgTable(
  'llm_models',
  {
    id: text('id').primaryKey(),
    modelId: text('model_id').notNull(),
    name: text('name').notNull(),
    provider: text('provider').notNull(),
    /** Sprachen als JSON-Liste (`TargetLanguage[]`). */
    supportedLanguages: jsonb('supported_languages').notNull(),
    strengths: text('strengths').notNull(),
    url: text('url'),
    isActive: boolean('is_active').notNull(),
    /** Sortierreihenfolge (`order` in MongoDB; ORDER ist in SQL ein Schluesselwort). */
    sortOrder: integer('sort_order').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    /** Ergebnis der letzten Probe (`ModellProbe`), nur Verwaltung. */
    probe: jsonb('probe'),
    /** E-Mail der letzten Aenderung, nur Verwaltung. */
    updatedBy: text('updated_by'),
  },
  (t) => [
    uniqueIndex('llm_models_model_id_unique').on(t.modelId),
    index('llm_models_active_order').on(t.isActive, t.sortOrder),
  ],
)
