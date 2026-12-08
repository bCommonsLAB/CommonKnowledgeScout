/**
 * @fileoverview Facetten, Typen und Summen der Galerie in SQL (Welle P6).
 *
 * Nachbildungen der MongoDB-Pipelines in `vector-repo.ts` (`aggregateFacets`,
 * `distinctViewTypes`) und `vector-repo-sums.ts`:
 * - Facetten: je Feld der Wert oben, sonst in `docMetaJson` (`$ifNull`);
 *   fehlend/null zaehlt nicht; Listen-Facetten zaehlen je Element
 *   (`$unwind`); Werte in MongoDB-Reihenfolge, als Text. Beim Zaehlen einer
 *   Facette gelten alle Auswahlen ausser der eigenen (disjunktiv).
 * - Typen: `detailViewType` oben, sonst in `docMetaJson`, nur Text ungleich leer.
 * - Summen: Wert in `docMetaJson`, sonst oben, als Zahl (`alsZahl`).
 */

import 'server-only'
import { sql } from 'drizzle-orm'
import { indexDokumente as t } from '@/lib/db/schema'
import { f, type IndexAuswahl, type IndexFilter } from './index-filter'
import type { SqlIndex } from './index-sql'
import { sortSchluessel } from './index-sql-hilfen'
import { alsZahl, feldWert, wennNull } from './index-sql-ausdruecke'

const META = f.gleich('kind', 'meta')
const D = sql`${t.daten}`

export interface FacettenDef {
  metaKey: string
  type: string
}

/** Auswahl je Feld als Bedingungen (`{ feld: { $in: werte } }`), ohne das genannte Feld. */
function andereAuswahlen(auswahl: IndexAuswahl, ohne: string): IndexFilter {
  return Object.entries(auswahl).filter(([feld]) => feld !== ohne).map(([feld, werte]) => f.einer(feld, werte))
}

async function eineFacette(ix: SqlIndex, filter: IndexFilter, auswahl: IndexAuswahl, d: FacettenDef) {
  const wert = wennNull(feldWert(D, d.metaKey), feldWert(D, `docMetaJson.${d.metaKey}`))
  const werte = d.type === 'string[]'
    ? sql`jsonb_array_elements(CASE WHEN jsonb_typeof(${wert}) = 'array' THEN ${wert} ELSE jsonb_build_array(${wert}) END)`
    : sql`(SELECT ${wert})`
  const wo = ix.wo([META, ...filter, ...andereAuswahlen(auswahl, d.metaKey)])
  const zeilen = await ix.zeilen<{ v: string; n: string | number }>(sql`
    SELECT g.v::text AS v, g.n FROM (
      SELECT e.v, count(*) AS n FROM ${t}, LATERAL ${werte} AS e(v)
      WHERE ${wo} AND ${wert} IS NOT NULL AND ${wert} <> 'null'::jsonb
      GROUP BY e.v
    ) AS g ORDER BY ${sortSchluessel(sql`g.v`, 1)}`)
  return zeilen
    .map((z) => ({ value: String(JSON.parse(z.v) as unknown), count: Number(z.n) || 0 }))
    .filter((x) => x.value.length > 0)
}

export async function facettenSql(
  ix: SqlIndex,
  filter: IndexFilter,
  defs: FacettenDef[],
  auswahl: IndexAuswahl,
): Promise<Record<string, Array<{ value: string; count: number }>>> {
  const mitSchluessel = defs.filter((d) => d.metaKey)
  const ergebnisse = await Promise.all(mitSchluessel.map((d) => eineFacette(ix, filter, auswahl, d)))
  const out: Record<string, Array<{ value: string; count: number }>> = {}
  mitSchluessel.forEach((d, i) => {
    out[d.metaKey] = ergebnisse[i]
  })
  return out
}

export async function ansichtsTypenSql(ix: SqlIndex): Promise<string[]> {
  const typ = wennNull(feldWert(D, 'detailViewType'), feldWert(D, 'docMetaJson.detailViewType'))
  const zeilen = await ix.zeilen<{ v: string }>(sql`
    SELECT DISTINCT (${typ} #>> '{}') COLLATE "C" AS v FROM ${t}
    WHERE ${ix.wo([META])} AND jsonb_typeof(${typ}) = 'string' AND ${typ} <> '""'::jsonb
    ORDER BY 1`)
  return zeilen.map((z) => z.v).filter((v) => v.length > 0)
}

export interface SummenZeile {
  total: number
  felder: Record<string, { sum: number; count: number }>
}

export async function feldSummenSql(ix: SqlIndex, filter: IndexFilter, fields: string[]): Promise<SummenZeile> {
  const spalten = fields.map((feld, i) => {
    const zahl = alsZahl(wennNull(feldWert(D, `docMetaJson.${feld}`), feldWert(D, feld)))
    return sql`coalesce(sum(${zahl}), 0) AS ${sql.raw(`s${i}`)}, count(${zahl}) AS ${sql.raw(`c${i}`)}`
  })
  const [z] = await ix.zeilen<Record<string, string | number | null>>(
    sql`SELECT count(*) AS total, ${sql.join(spalten, sql`, `)} FROM ${t} WHERE ${ix.wo([META, ...filter])}`,
  )
  const felder: SummenZeile['felder'] = {}
  fields.forEach((feld, i) => {
    felder[feld] = { sum: Number(z[`s${i}`]), count: Number(z[`c${i}`]) }
  })
  return { total: Number(z.total), felder }
}
