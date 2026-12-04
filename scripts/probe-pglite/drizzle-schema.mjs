// Kleines Drizzle-Schema fuer doc_chunks nach Abschnitt 9 der Analyse.
// Teil 3 der Probe: dasselbe Schema und dieselben Abfragen auf PGlite
// (drizzle-orm/pglite) und auf einem PostgreSQL-Server (drizzle-orm/postgres-js).
import { sql } from 'drizzle-orm'
import { customType, index, integer, jsonb, pgTable, text, vector } from 'drizzle-orm/pg-core'

// Drizzles halfvec() verlangt eine feste Dimension. Die Analyse (4.1, Weg 1)
// will die Spalte OHNE Typmod, damit jede Library ihre Dimension behaelt.
// Darum ein eigener Typ; gelesen wird die Textform '[0.1,0.2,…]'.
export const halfvecFrei = customType({
  dataType: () => 'halfvec',
  toDriver: (werte) => `[${werte.join(',')}]`,
  fromDriver: (text) => JSON.parse(String(text)),
})

/** Weg 1: halfvec ohne Typmod, HNSW als Ausdrucks- und Teil-Index je Library. */
export const docChunks = pgTable('doc_chunks', {
  id: text('id').primaryKey(),
  libraryId: text('library_id').notNull(),
  fileId: text('file_id').notNull(),
  kind: text('kind').notNull(),
  chunkIndex: integer('chunk_index').notNull(),
  text: text('text').notNull(),
  headingContext: text('heading_context'),
  embedding: halfvecFrei('embedding'),
  docMetaJson: jsonb('doc_meta_json').notNull(),
}, (t) => [
  index('doc_chunks_lib_file').on(t.libraryId, t.fileId),
  // btree_gin: library_id (Text) und doc_meta_json (JSONB) in einem GIN-Index.
  index('doc_chunks_gin').using('gin', t.libraryId, t.docMetaJson),
  index('doc_chunks_emb_lib_probe')
    .using('hnsw', sql`(${t.embedding}::halfvec(2048)) halfvec_cosine_ops`)
    .where(sql`library_id = 'lib-probe'`),
])

/** Weg 2: feste Dimension 1024, ein Index fuer alle Libraries. */
export const docChunks1024 = pgTable('doc_chunks_1024', {
  id: text('id').primaryKey(),
  libraryId: text('library_id').notNull(),
  fileId: text('file_id').notNull(),
  kind: text('kind').notNull(),
  chunkIndex: integer('chunk_index').notNull(),
  text: text('text').notNull(),
  embedding: vector('embedding', { dimensions: 1024 }),
  docMetaJson: jsonb('doc_meta_json').notNull(),
}, (t) => [
  index('doc_chunks_1024_gin').using('gin', t.libraryId, t.docMetaJson),
  index('doc_chunks_1024_emb').using('hnsw', t.embedding.op('vector_cosine_ops')),
])
