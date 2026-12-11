/**
 * @fileoverview Gruppierte Galerie in SQL: Gruppenschluessel und Gruppen-Filter (Welle P6).
 *
 * Nachbildung von `findDocsGrouped` (MongoDB): Schluessel ist `year` (sonst
 * `docMetaJson.year`), bei `category` `docMetaJson.category` (sonst
 * `handlungsfeld`), sonst das Feld oben (sonst in `docMetaJson`). Leere
 * Schluessel heissen „Ohne Jahrgang" / „Ohne Zuordnung" und stehen am Ende;
 * Jahre absteigend, alles andere aufsteigend. Die Mitglieder einer Gruppe
 * waehlt `gruppenFilter` nach derselben Regel wie der Schluessel, damit jedes
 * Dokument in genau einer Gruppe liegt (MongoDB: `$expr` auf den Schluessel).
 *
 * Abweichung (Plan §11.10): Ein Gruppenschluessel, der eine Liste oder ein
 * Objekt ist, laesst sich nicht als Filter-Wert beschreiben — Fehler statt
 * einer stillen leeren Gruppe.
 */

import 'server-only'
import { sql, type SQL } from 'drizzle-orm'
import { f, istIndexWert, type IndexFilter, type IndexWert } from './index-filter'
import type { SqlIndex } from './index-sql'
import { sortSchluessel } from './index-sql-hilfen'
import { feldWert, wennNull } from './index-sql-ausdruecke'
import { indexDokumente as t } from '@/lib/db/schema'

/** Die beiden Felder, aus denen der Schluessel kommt (erstes vor zweitem). */
export function gruppenFelder(groupBy: string): [string, string] {
  if (groupBy === 'year') return ['year', 'docMetaJson.year']
  if (groupBy === 'category') return ['docMetaJson.category', 'docMetaJson.handlungsfeld']
  return [groupBy, `docMetaJson.${groupBy}`]
}

/** Feld fehlt oder ist null — dann zaehlt das zweite Feld (wie `wennNull`). */
function ohneWert(feld: string): IndexFilter {
  return [f.oder([f.gleich(feld, null)], [f.vorhanden(feld, false)])]
}

/**
 * Mitglieder einer Gruppe — dieselbe Regel wie der Schluessel in
 * `gruppenSchluesselSql`: das erste Feld, wenn es einen Wert hat, sonst das
 * zweite; leer heisst „ohne Gruppe". Vorher galt „erstes ODER zweites Feld
 * passt", und ein Dokument konnte in zwei Gruppen landen (Befund 09.12.2026).
 */
export function gruppenFilter(groupBy: string, key: unknown, ohneGruppe: string): IndexFilter {
  const [a, b] = gruppenFelder(groupBy)
  if (key === ohneGruppe) {
    const zweitesLeer: IndexFilter = [f.oder(ohneWert(b), [f.gleich(b, '')])]
    return [f.oder([f.gleich(a, '')], [f.und(ohneWert(a), zweitesLeer)])]
  }
  if (!istIndexWert(key)) {
    throw new Error(`Galerie-Gruppe nach "${groupBy}": Schluessel ${JSON.stringify(key)} ist kein Einzelwert (unter postgres nicht unterstuetzt)`)
  }
  const wert: IndexWert = key
  return [f.oder([f.gleich(a, wert)], [f.und(ohneWert(a), [f.gleich(b, wert)])])]
}

export interface GruppenSeite {
  keys: Array<string | number>
  totalGroups: number
  totalDocs: number
}

export async function gruppenSchluesselSql(
  ix: SqlIndex,
  filter: IndexFilter,
  a: { groupBy: string; groupOffset: number; groupsLimit: number; ohneGruppe: string },
): Promise<GruppenSeite> {
  const [erstes, zweites] = gruppenFelder(a.groupBy)
  const d = sql`${t.daten}`
  const roh = wennNull(feldWert(d, erstes), feldWert(d, zweites))
  const schluessel: SQL = sql`(CASE WHEN ${roh} IS NULL OR ${roh} = 'null'::jsonb OR ${roh} = '""'::jsonb THEN to_jsonb(${a.ohneGruppe}::text) ELSE ${roh} END)`
  const richtung = a.groupBy === 'year' ? -1 : 1
  const basis = sql`SELECT DISTINCT ${schluessel} AS k FROM ${t} WHERE ${ix.wo([f.gleich('kind', 'meta'), ...filter])}`
  const ende = sql`CASE WHEN g.k = to_jsonb(${a.ohneGruppe}::text) THEN 1 ELSE 0 END`
  const [zeilen, [anzahl], totalDocs] = await Promise.all([
    ix.zeilen<{ k: string }>(
      sql`SELECT g.k::text AS k FROM (${basis}) AS g ORDER BY ${ende} ASC, ${sortSchluessel(sql`g.k`, richtung)} OFFSET ${a.groupOffset} LIMIT ${a.groupsLimit}`,
    ),
    ix.zeilen<{ n: string | number }>(sql`SELECT count(*) AS n FROM (${basis}) AS g`),
    ix.zaehle([f.gleich('kind', 'meta'), ...filter]),
  ])
  const keys = zeilen.map((z) => JSON.parse(z.k) as string | number)
  return { keys, totalGroups: Number(anzahl.n), totalDocs }
}
