/**
 * @fileoverview Textumfang je Dokument aus den Abschnitten, SQL-Fassung (Welle P6).
 *
 * Gleiche Rechnung wie `indexUmfangPipeline` (MongoDB): je Abschnitt das
 * Groessere aus Zeichenspanne (`endChar - startChar`, nur wenn beide Zahlen
 * sind und die Spanne positiv ist) und Textlaenge in Zeichen; Summe je Datei.
 * Liefert dieselbe Zeilenform (`_id` = fileId, `zeichen`, `chunks`).
 */

import 'server-only'
import { sql } from 'drizzle-orm'
import type { Document } from 'mongodb'
import { indexDokumente as t } from '@/lib/db/schema'
import { f, type IndexFilter } from './index-filter'
import type { SqlIndex } from './index-sql'

export async function indexUmfangSql(ix: SqlIndex, fileIds: ReadonlyArray<string> | null): Promise<Document[]> {
  const filter: IndexFilter = [f.gleich('kind', 'chunk')]
  if (fileIds !== null) filter.push(f.einer('fileId', [...fileIds]))
  const d = sql`${t.daten}`
  const spanne = sql`CASE WHEN jsonb_typeof(${d} -> 'startChar') = 'number' AND jsonb_typeof(${d} -> 'endChar') = 'number'
    AND (${d} ->> 'endChar')::numeric > (${d} ->> 'startChar')::numeric
    THEN (${d} ->> 'endChar')::numeric - (${d} ->> 'startChar')::numeric ELSE 0 END`
  const laenge = sql`CASE WHEN jsonb_typeof(${d} -> 'text') = 'string' THEN char_length(${d} ->> 'text') ELSE 0 END`
  const zeilen = await ix.zeilen<{ id: string; zeichen: string | number; chunks: string | number }>(
    sql`SELECT ${t.fileId} AS id, sum(greatest(${spanne}, ${laenge})) AS zeichen, count(*) AS chunks
        FROM ${t} WHERE ${ix.wo(filter)} GROUP BY ${t.fileId}`,
  )
  return zeilen.map((z) => ({ _id: z.id, zeichen: Number(z.zeichen), chunks: Number(z.chunks) }))
}
