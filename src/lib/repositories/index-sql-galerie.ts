/**
 * @fileoverview Galerie-Abfrage auf `index_dokumente` mit Sternen und Kommentaren (Welle P6).
 *
 * Nachbildung von `findDocs` (MongoDB-Pipeline in `vector-repo.ts`):
 * Meta-Dokumente unter dem Filter, Sterne aus `source_user_states` (ADR 0012:
 * Mitglied → Zahl, Namen, `isFavorite`; Gast bei oeffentlicher Zahl → nur
 * Zahl; sonst nichts), Kommentar-Zahl aus `source_comments` (nur Mitglieder),
 * Sortierung wie MongoDB (inkl. Spalten-Sortierung mit leeren Werten am Ende),
 * dann Feldauswahl. Liefert Zeilen in derselben Form wie die Pipeline; die
 * Umwandlung in Karten macht `vector-repo` fuer beide Umsetzungen gleich.
 *
 * Abweichungen (Plan §11.10): Gleichstaende ordnet zusaetzlich die Kennung;
 * `favoriteVoters` steht nach Zeitpunkt des Sterns (MongoDB: natuerliche
 * Reihenfolge der Sammlung).
 */

import 'server-only'
import { sql, type SQL } from 'drizzle-orm'
import type { Document } from 'mongodb'
import { normalizeEmail } from '@/lib/auth/user-email'
import type { GalleryColumnSortSpec } from '@/lib/documents/column-sort'
import { indexDokumente as t, sourceComments as k, sourceUserStates as s } from '@/lib/db/schema'
import { f, type IndexFilter } from './index-filter'
import type { SqlIndex } from './index-sql'
import { datenAuswahl, sortSchluessel, type IndexProjektion } from './index-sql-hilfen'
import { alsJsonZahl, feldWert, kleinWennText, wennNull } from './index-sql-ausdruecke'

export interface GalerieSterne {
  userEmail?: string
  starCountsPublic?: boolean
}

export interface GalerieAbfrage {
  /** Ohne `kind: meta` — das setzt die Abfrage selbst. */
  filter: IndexFilter
  projektion: IndexProjektion
  sort?: Record<string, 1 | -1>
  columnSort?: GalleryColumnSortSpec
  skip?: number
  limit?: number
  sterne: GalerieSterne
}

interface Zusatz {
  favoriteCount: boolean
  voters: boolean
  comments: boolean
  email: string
}

/** Welche Felder die Abfrage anhaengt (wie `waehleSterneStages` + `buildCommentLookupStages`). */
function zusatzFuer(sterne: GalerieSterne): Zusatz {
  const email = sterne.userEmail ? normalizeEmail(sterne.userEmail) : ''
  if (sterne.userEmail) return { favoriteCount: email !== '', voters: email !== '', comments: email !== '', email }
  return { favoriteCount: sterne.starCountsPublic === true, voters: false, comments: false, email: '' }
}

function zusatzSpalten(ix: SqlIndex, z: Zusatz): SQL {
  const sterne = sql`FROM ${s} WHERE ${s.libraryId} = ${ix.libraryId} AND ${s.fileId} = ${t.fileId} AND ${s.state} = 'favorite'`
  const name = sql`CASE WHEN char_length(coalesce(${s.userDisplayName}, '')) > 0 THEN ${s.userDisplayName}
    WHEN strpos(${s.userEmail}, '@') > 1 THEN substr(${s.userEmail}, 1, strpos(${s.userEmail}, '@') - 1) ELSE ${s.userEmail} END`
  const teile = [
    z.favoriteCount ? sql`(SELECT count(*) ${sterne}) AS fc` : sql`NULL::bigint AS fc`,
    z.voters
      ? sql`(SELECT coalesce(jsonb_agg(jsonb_build_object('email', ${s.userEmail}, 'name', ${name}) ORDER BY ${s.createdAt}, ${s.userEmail}), '[]'::jsonb) ${sterne}) AS voters`
      : sql`NULL::jsonb AS voters`,
    z.voters ? sql`EXISTS (SELECT 1 ${sterne} AND ${s.userEmail} = ${z.email}) AS fav` : sql`NULL::boolean AS fav`,
    z.comments
      ? sql`(SELECT count(*) FROM ${k} WHERE ${k.libraryId} = ${ix.libraryId} AND ${k.fileId} = ${t.fileId} AND ${k.deletedAt} IS NULL) AS cc`
      : sql`NULL::bigint AS cc`,
  ]
  return sql.join(teile, sql`, `)
}

const VOLL = sql`b.volle`
const STERNE_ZAHL = sql`to_jsonb(b.fc)`

/** Sortierwert eines Schluessels in der inneren Abfrage `b`. */
function schluesselWert(feld: string): SQL {
  return feld === 'favoriteCount' ? STERNE_ZAHL : feldWert(VOLL, feld)
}

function ordnung(a: GalerieAbfrage): SQL {
  const teile: SQL[] = []
  const cs = a.columnSort
  if (cs) {
    const roh = cs.source === 'top'
      ? feldWert(VOLL, cs.field)
      : cs.source === 'favorites' ? STERNE_ZAHL : wennNull(feldWert(VOLL, `docMetaJson.${cs.field}`), feldWert(VOLL, cs.field))
    const wert = cs.numeric ? alsJsonZahl(roh) : kleinWennText(roh)
    teile.push(sql`CASE WHEN ${wert} IS NULL OR ${wert} = 'null'::jsonb OR ${wert} = '""'::jsonb THEN 1 ELSE 0 END ASC`)
    teile.push(sortSchluessel(wert, cs.dir), sortSchluessel(feldWert(VOLL, 'year'), -1), sortSchluessel(feldWert(VOLL, 'upsertedAt'), -1))
  } else {
    for (const [feld, richtung] of Object.entries(a.sort ?? {})) {
      teile.push(feld === '_id' ? sql`b.id COLLATE "C" ${richtung === 1 ? sql`ASC` : sql`DESC`}` : sortSchluessel(schluesselWert(feld), richtung))
    }
  }
  teile.push(sql`b.id COLLATE "C" ASC`)
  return sql.join(teile, sql`, `)
}

interface GalerieZeile {
  id: string
  daten: Record<string, unknown> | string
  fc: string | number | null
  voters: unknown
  fav: boolean | null
  cc: string | number | null
}

function alsZeile(r: GalerieZeile, z: Zusatz, mitId: boolean): Document {
  const daten = typeof r.daten === 'string' ? (JSON.parse(r.daten) as Document) : r.daten
  const doc: Document = mitId ? { _id: r.id, ...daten } : { ...daten }
  if (z.favoriteCount) doc.favoriteCount = Number(r.fc)
  if (z.voters) {
    doc.favoriteVoters = typeof r.voters === 'string' ? JSON.parse(r.voters) : r.voters
    doc.isFavorite = r.fav === true
  }
  if (z.comments) doc.commentCount = Number(r.cc)
  return doc
}

/** Zeilen der Galerie (Seite) in Pipeline-Form. */
export async function galerieZeilenSql(ix: SqlIndex, a: GalerieAbfrage): Promise<Document[]> {
  const z = zusatzFuer(a.sterne)
  const grenze = a.limit !== undefined && a.limit > 0 ? sql`LIMIT ${a.limit}` : sql``
  const ab = a.skip !== undefined && a.skip > 0 ? sql`OFFSET ${a.skip}` : sql``
  const innen = sql`SELECT ${t.id} AS id, ${t.daten} AS volle, ${zusatzSpalten(ix, z)} FROM ${t} WHERE ${ix.wo([f.gleich('kind', 'meta'), ...a.filter])}`
  const zeilen = await ix.zeilen<GalerieZeile>(
    sql`SELECT b.id, ${datenAuswahl(VOLL, a.projektion)} AS daten, b.fc, b.voters, b.fav, b.cc FROM (${innen}) AS b ORDER BY ${ordnung(a)} ${grenze} ${ab}`,
  )
  return zeilen.map((r) => alsZeile(r, z, a.projektion._id !== 0))
}

/**
 * `fileId` der Meta-Dokumente, deren `shortTitle` (oben) GENAU diese Liste
 * ist — Nachbildung von `findDocs(…, { shortTitle: [...] })` in
 * `convertShortTitleToFileIds` (Gleichheit mit der ganzen Liste), neueste zuerst.
 */
export async function kurztitelListeSql(ix: SqlIndex, titel: string[], grenze: number): Promise<string[]> {
  const zeilen = await ix.zeilen<{ id: string }>(sql`
    SELECT ${t.fileId} AS id FROM ${t}
    WHERE ${ix.wo([f.gleich('kind', 'meta')])} AND (${t.daten} -> 'shortTitle') = ${JSON.stringify(titel)}::jsonb
    ORDER BY ${sortSchluessel(sql`(${t.daten} -> 'upsertedAt')`, -1)}, ${t.id} COLLATE "C" LIMIT ${grenze}`)
  return zeilen.map((z) => z.id).filter((id) => id.length > 0)
}
