/**
 * @fileoverview Tabellen `shadow_twins` und `transcript_segments` (Welle P5).
 *
 * In MongoDB je eine Sammlung je Library (`shadow_twins__<libraryId>`,
 * `transcript_segments__<libraryId>`), hier je eine Tabelle mit Spalte
 * `library_id`. Ein Twin je Quelle: Schluessel ist `(library_id, source_id)`,
 * eindeutig wie der Index in MongoDB. Die Quell-Kennung ist einfacher Text,
 * ohne Annahme, dass sie stabil bleibt (Befund Z2, 06.12.2026).
 *
 * Spalte wird, wonach gefiltert, sortiert oder eindeutig gehalten wird
 * (Ordner, Name, Inhalts-Kennung, Quellen einer Sammeldatei). Der Rest des
 * Twin-Dokuments bleibt JSON in der Form des MongoDB-Dokuments: `artifacts`
 * (Transkript, Transformationen je Vorlage und Sprache), `binary_fragments`,
 * `filesystem_sync`, `check_stand`, `source_frontmatter`. Zeitangaben bleiben
 * ISO-Text wie in MongoDB (Fingerabdruck-Tor vergleicht `updatedAt` als Text).
 *
 * Felder, die MongoDB fehlen lassen kann, sind hier nullbar (z. B. legt
 * `upsertShadowTwinBinaryFragment` ein Dokument ohne Namen an).
 */
import { bigint, index, jsonb, pgTable, primaryKey, text } from 'drizzle-orm/pg-core'

export const shadowTwins = pgTable(
  'shadow_twins',
  {
    libraryId: text('library_id').notNull(),
    sourceId: text('source_id').notNull(),
    sourceName: text('source_name'),
    parentId: text('parent_id'),
    userEmail: text('user_email'),
    artifacts: jsonb('artifacts'),
    binaryFragments: jsonb('binary_fragments'),
    filesystemSync: jsonb('filesystem_sync'),
    /** Storage-Ids der Quellen einer Sammeldatei (`compositeSources`). */
    compositeSources: text('composite_sources').array(),
    checkStand: jsonb('check_stand'),
    sourceContentHash: text('source_content_hash'),
    sourceSize: bigint('source_size', { mode: 'number' }),
    sourceHashedAt: text('source_hashed_at'),
    sourceFrontmatter: jsonb('source_frontmatter'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ name: 'shadow_twins_pk', columns: [t.libraryId, t.sourceId] }),
    index('shadow_twins_parent').on(t.libraryId, t.parentId),
    index('shadow_twins_name').on(t.libraryId, t.sourceName),
    index('shadow_twins_inhalt').on(t.libraryId, t.sourceContentHash),
    index('shadow_twins_sammeldatei').using('gin', t.compositeSources),
  ],
)

export const transcriptSegments = pgTable(
  'transcript_segments',
  {
    libraryId: text('library_id').notNull(),
    sourceId: text('source_id').notNull(),
    targetLanguage: text('target_language').notNull(),
    jobId: text('job_id').notNull(),
    llmModel: text('llm_model'),
    dataLanguage: text('data_language'),
    segments: jsonb('segments').notNull(),
    translatedChunks: jsonb('translated_chunks'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [primaryKey({ name: 'transcript_segments_pk', columns: [t.libraryId, t.sourceId] })],
)
