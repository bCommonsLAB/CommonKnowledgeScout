// SQL der Probe: Schema, Vektorabfrage nach Abschnitt 4.3 der Analyse,
// Facetten-Zaehlung nach Abschnitt 8 Punkt 4 (jsonb_array_elements_text +
// GROUP BY je Facette in einer UNION-ALL-Abfrage).
import { LIBRARY_ID } from './daten-erzeugen.mjs'

/** Drei Varianten fuer Entscheid E6 (Embedding-Dimension). */
export const VARIANTEN = {
  // Weg 1 der Analyse: Spalte ohne Typmod, Ausdrucks- und Teil-Index je Library.
  halfvec2048: { dim: 2048, spalte: 'halfvec', ausdruck: 'embedding::halfvec(2048)',
    param: '$1::halfvec(2048)', ops: 'halfvec_cosine_ops', teilIndex: true },
  // Weg 2 der Analyse: eine Spalte vector(1024), ein Index.
  vector1024: { dim: 1024, spalte: 'vector(1024)', ausdruck: 'embedding',
    param: '$1::vector(1024)', ops: 'vector_cosine_ops', teilIndex: false },
  // Zusatz: 1024 Dimensionen als halfvec (halber Platz von vector(1024)).
  halfvec1024: { dim: 1024, spalte: 'halfvec(1024)', ausdruck: 'embedding',
    param: '$1::halfvec(1024)', ops: 'halfvec_cosine_ops', teilIndex: false },
}

export function variante(name) {
  const v = VARIANTEN[name]
  if (!v) throw new Error(`Unbekannte Variante "${name}" (erlaubt: ${Object.keys(VARIANTEN).join(', ')})`)
  return v
}

export function schemaSql(v) {
  return `
    CREATE EXTENSION IF NOT EXISTS vector;
    CREATE EXTENSION IF NOT EXISTS btree_gin;
    DROP TABLE IF EXISTS doc_chunks;
    DROP TABLE IF EXISTS doc_meta;
    CREATE TABLE doc_meta (
      library_id text NOT NULL, file_id text NOT NULL, doc_meta_json jsonb NOT NULL,
      PRIMARY KEY (library_id, file_id));
    CREATE TABLE doc_chunks (
      id text PRIMARY KEY, library_id text NOT NULL, file_id text NOT NULL,
      kind text NOT NULL, chunk_index int NOT NULL, text text NOT NULL,
      heading_context text, embedding ${v.spalte}, doc_meta_json jsonb NOT NULL);`
}

export const GIN_SQL = {
  doc_meta: `CREATE INDEX IF NOT EXISTS doc_meta_gin ON doc_meta USING gin (library_id, doc_meta_json)`,
  doc_chunks: `CREATE INDEX IF NOT EXISTS doc_chunks_gin ON doc_chunks USING gin (library_id, doc_meta_json)`,
}

export function hnswSql(v) {
  const wo = v.teilIndex ? ` WHERE library_id = '${LIBRARY_ID}'` : ''
  return `CREATE INDEX doc_chunks_emb ON doc_chunks USING hnsw ((${v.ausdruck}) ${v.ops})${wo}`
}

/** Mehrzeiliges INSERT mit Parametern, wie es die Ingestion in Stapeln tun wuerde. */
export function einfuegeSql(v, anzahl) {
  const spalten = 9
  const werte = []
  for (let i = 0; i < anzahl; i++) {
    const b = i * spalten
    werte.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},` +
      `$${b + 8}::${v.spalte.replace(/\(.*\)/, '')},$${b + 9}::jsonb)`)
  }
  return `INSERT INTO doc_chunks (id, library_id, file_id, kind, chunk_index, text,
    heading_context, embedding, doc_meta_json) VALUES ${werte.join(',')}`
}

/** Abschnitt 4.3 der Analyse; ohne Filter entfaellt die JSONB-Bedingung. */
export function vektorSql(v, mitFilter) {
  return `SELECT id, file_id, kind, chunk_index, text, heading_context,
           1 - (${v.ausdruck} <=> ${v.param}) AS score
    FROM doc_chunks
    WHERE library_id = $2 AND kind IN ('chunk','chapterSummary')
      ${mitFilter ? 'AND doc_meta_json @> $4::jsonb' : ''}
    ORDER BY ${v.ausdruck} <=> ${v.param}
    LIMIT $3`
}

export function vektorParams(fragetext, topK, filter) {
  const p = [fragetext, LIBRARY_ID, topK]
  if (filter) p.push(JSON.stringify(filter))
  return p
}

/** Facetten-Zaehlung; auf doc_chunks zaehlt sie Dokumente (DISTINCT file_id). */
export function facettenSql(tabelle, mitFilter) {
  const zaehl = tabelle === 'doc_chunks' ? 'count(DISTINCT file_id)' : 'count(*)'
  return `WITH d AS (SELECT file_id, doc_meta_json AS j FROM ${tabelle} WHERE library_id = $1
      ${mitFilter ? 'AND doc_meta_json @> $2::jsonb' : ''})
    SELECT 'region' AS facette, v AS wert, ${zaehl} AS n FROM d, jsonb_array_elements_text(j->'region') v GROUP BY v
    UNION ALL SELECT 'tags', v, ${zaehl} FROM d, jsonb_array_elements_text(j->'tags') v GROUP BY v
    UNION ALL SELECT 'authors', v, ${zaehl} FROM d, jsonb_array_elements_text(j->'authors') v GROUP BY v
    UNION ALL SELECT 'docType', j->>'docType', ${zaehl} FROM d GROUP BY 2
    UNION ALL SELECT 'year', j->>'year', ${zaehl} FROM d GROUP BY 2`
}

export function median(zahlen) {
  const s = [...zahlen].sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)] : null
}

export function trefferquote(exakt, naeherung) {
  if (!exakt.length) return null
  const menge = new Set(exakt)
  return naeherung.filter((id) => menge.has(id)).length / exakt.length
}
