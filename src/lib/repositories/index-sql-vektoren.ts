/**
 * @fileoverview Vektorsuche auf `index_dokumente` mit pgvector (Welle P6, Teil B).
 *
 * Exakte Suche nach Kosinus-Abstand, ohne ANN-Index (Plan §11.10, Probe O0):
 * Die Spalte `embedding` traegt keine feste Dimension, weil Libraries
 * verschiedene Modelle nutzen; ein HNSW-Index braucht eine feste Dimension
 * (und hoechstens 2.000 Werte bei `vector`). Gemessene Grenze: §11.10.
 *
 * Gleiche Bedeutung wie `$vectorSearch` in `queryVectors`:
 * - Ohne `kind`-Bedingung werden nur Abschnitte und Kapitel gesucht.
 * - Score wie Atlas bei `cosine`: (1 + Kosinus) / 2 = 1 - Abstand / 2.
 * - Rueckgabe ohne Vektor, mit `score`.
 * Laut statt still: Hat die Anfrage eine andere Laenge als die Library oder
 * liegen Vektoren anderer Laenge im Index, ist das ein Fehler.
 */

import 'server-only'
import { sql } from 'drizzle-orm'
import type { Document } from 'mongodb'
import { indexDokumente as t } from '@/lib/db/schema'
import { f, type IndexFilter } from './index-filter'
import type { SqlIndex } from './index-sql'

function mitArt(filter: IndexFilter): IndexFilter {
  const hatArt = filter.some((b) => 'feld' in b && b.feld === 'kind')
  return hatArt ? filter : [f.einer('kind', ['chunk', 'chapterSummary']), ...filter]
}

export async function vektorSucheSql(
  ix: SqlIndex,
  anfrage: number[],
  topK: number,
  filter: IndexFilter,
  dimension: number,
): Promise<Document[]> {
  if (anfrage.length !== dimension) {
    throw new Error(`Vektorsuche: Anfrage hat ${anfrage.length} Werte, die Library erwartet ${dimension}`)
  }
  if (!anfrage.every((v) => Number.isFinite(v))) throw new Error('Vektorsuche: Anfrage enthaelt keine endlichen Zahlen')
  const wo = ix.wo(mitArt(filter))
  const fremd = await ix.zeilen<{ d: number }>(
    sql`SELECT ${t.dimension} AS d FROM ${t} WHERE ${wo} AND ${t.embedding} IS NOT NULL AND ${t.dimension} <> ${dimension} LIMIT 1`,
  )
  if (fremd.length > 0) {
    throw new Error(
      `Vektorsuche: Im Index der Library ${ix.libraryId} liegen Vektoren mit ${fremd[0].d} Werten, ` +
        `die Anfrage hat ${dimension} — Index mit einem Modell neu aufbauen`,
    )
  }
  const q = sql`${`[${anfrage.join(',')}]`}::vector`
  const zeilen = await ix.zeilen<{ id: string; daten: Document | string; score: number | string }>(sql`
    SELECT ${t.id} AS id, ${t.daten} AS daten, 1 - ((${t.embedding} <=> ${q}) / 2) AS score
    FROM ${t} WHERE ${wo} AND ${t.embedding} IS NOT NULL
    ORDER BY ${t.embedding} <=> ${q}, ${t.id} COLLATE "C" LIMIT ${topK}`)
  return zeilen.map((z) => {
    const daten = typeof z.daten === 'string' ? (JSON.parse(z.daten) as Document) : z.daten
    return { _id: z.id, ...daten, score: Number(z.score) }
  })
}
