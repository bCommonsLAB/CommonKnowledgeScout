/**
 * @fileoverview Feldauswahl, Sortierung und Zeilen der Tabelle `index_dokumente` (Welle P6).
 *
 * - Feldauswahl wie MongoDB: `1` laedt nur die genannten Felder (Pfade mit
 *   Punkt, `_id` ausser bei `_id: 0`), `0` laesst sie weg. Im SQL gebaut, damit
 *   grosse Felder (`docMetaJson.markdown`, Vektor) nicht geladen werden.
 * - Sortierung wie MongoDB: fehlend/null < Zahl < Text < Objekt < Liste <
 *   Wahrheitswert; Text nach Bytes. Gleichstaende ordnet zusaetzlich die
 *   Kennung (MongoDB: natuerliche Reihenfolge, nicht festgelegt).
 */

import 'server-only'
import { sql, type SQL } from 'drizzle-orm'
import { indexDokumente as t } from '@/lib/db/schema'
import { pfadText } from './index-filter-sql'

export type IndexProjektion = Record<string, number>
export type IndexSortierung = Record<string, 1 | -1>
export type IndexDoc = Record<string, unknown>

/** Ausgewaehlte Zeile: `_id` (oder null), Dokument-Teil, Vektor (oder null). */
export interface RohZeile {
  id: string | null
  daten: IndexDoc | string
  embedding: string | null
}

const SPALTEN_FELDER: Record<string, SQL> = { _id: sql`${t.id}`, kind: sql`${t.kind}`, fileId: sql`${t.fileId}` }

/** Objekt aus Paaren, ohne fehlende Werte (SQL NULL); JSON `null` bleibt. */
function objektAus(paare: Array<[string, SQL]>): SQL {
  if (paare.length === 0) return sql`'{}'::jsonb`
  const werte = sql.join(paare.map(([k, v]) => sql`(${k}::text, ${v})`), sql`, `)
  return sql`(SELECT coalesce(jsonb_object_agg(p.k, p.v), '{}'::jsonb) FROM (VALUES ${werte}) AS p(k, v) WHERE p.v IS NOT NULL)`
}

function auswahl(basis: SQL, pfade: string[][]): SQL {
  const gruppen = new Map<string, string[][]>()
  for (const [kopf, ...rest] of pfade) {
    const liste = gruppen.get(kopf) ?? []
    liste.push(rest)
    gruppen.set(kopf, liste)
  }
  const paare: Array<[string, SQL]> = []
  for (const [kopf, reste] of gruppen) {
    const wert = sql`(${basis} -> ${kopf}::text)`
    if (reste.some((r) => r.length === 0)) paare.push([kopf, wert])
    else paare.push([kopf, sql`CASE WHEN jsonb_typeof(${wert}) = 'object' THEN ${auswahl(wert, reste)} END`])
  }
  return objektAus(paare)
}

/** SELECT-Teil fuer `id`, `daten`, `embedding` gemaess Feldauswahl. */
export function auswahlSql(projektion?: IndexProjektion): SQL {
  const eintraege = Object.entries(projektion ?? {})
  const einschluss = eintraege.some(([feld, v]) => feld !== '_id' && v === 1)
  const ohneId = projektion?._id === 0
  const id = ohneId ? sql`NULL::text` : sql`${t.id}`
  if (!einschluss) {
    const weg = eintraege.filter(([feld, v]) => v === 0 && feld !== '_id' && feld !== 'embedding').map(([feld]) => feld)
    const daten = weg.reduce<SQL>((d, feld) => sql`(${d} #- ${pfadText(feld)})`, sql`${t.daten}`)
    const mitVektor = projektion?.embedding !== 0
    return sql`${id} AS id, ${daten} AS daten, ${mitVektor ? sql`${t.embedding}::text` : sql`NULL::text`} AS embedding`
  }
  const mitVektor = projektion?.embedding === 1
  return sql`${id} AS id, ${datenAuswahl(sql`${t.daten}`, projektion ?? {})} AS daten, ${mitVektor ? sql`${t.embedding}::text` : sql`NULL::text`} AS embedding`
}

/** Dokument-Teil einer Einschluss-Auswahl (`1`) aus einem JSON-Ausdruck; `_id` und Vektor stehen in Spalten. */
export function datenAuswahl(basis: SQL, projektion: IndexProjektion): SQL {
  const felder = Object.entries(projektion)
    .filter(([feld, v]) => v === 1 && feld !== '_id' && feld !== 'embedding')
    .map(([feld]) => feld.split('.'))
  return auswahl(basis, felder)
}

/** Zeile → Dokument wie aus MongoDB (`_id` zuerst, Vektor als Zahlenliste). */
export function alsDoc(z: RohZeile): IndexDoc {
  const daten = typeof z.daten === 'string' ? (JSON.parse(z.daten) as IndexDoc) : z.daten
  const doc: IndexDoc = z.id === null ? {} : { _id: z.id }
  Object.assign(doc, daten)
  if (z.embedding !== null) doc.embedding = JSON.parse(z.embedding) as number[]
  return doc
}

/** Sortierschluessel eines JSON-Werts in der Reihenfolge von MongoDB. */
export function sortSchluessel(wert: SQL, richtung: 1 | -1): SQL {
  const r = richtung === 1 ? sql`ASC` : sql`DESC`
  const art = sql`jsonb_typeof(${wert})`
  return sql.join([
    sql`CASE ${art} WHEN 'number' THEN 2 WHEN 'string' THEN 3 WHEN 'object' THEN 4 WHEN 'array' THEN 5 WHEN 'boolean' THEN 6 ELSE 1 END ${r}`,
    sql`CASE WHEN ${art} = 'number' THEN (${wert})::numeric END ${r}`,
    sql`(CASE WHEN ${art} = 'string' THEN ${wert} #>> '{}' END) COLLATE "C" ${r}`,
    sql`CASE WHEN ${art} = 'boolean' THEN (${wert})::boolean END ${r}`,
  ], sql`, `)
}

/** ORDER BY fuer eine Sortierung; zuletzt die Kennung. */
export function sortSql(sortierung?: IndexSortierung): SQL {
  const teile = Object.entries(sortierung ?? {}).map(([feld, richtung]) => {
    const spalte = SPALTEN_FELDER[feld]
    if (spalte) return sql`${spalte} COLLATE "C" ${richtung === 1 ? sql`ASC` : sql`DESC`}`
    return sortSchluessel(sql`(${t.daten} #> ${pfadText(feld)})`, richtung)
  })
  return sql.join([...teile, sql`${t.id} COLLATE "C" ASC`], sql`, `)
}
