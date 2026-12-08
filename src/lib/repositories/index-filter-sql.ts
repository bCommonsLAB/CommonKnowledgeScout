/**
 * @fileoverview Filter-Beschreibung → SQL auf `index_dokumente` (Welle P6).
 *
 * Bildet die MongoDB-Bedeutung nach, soweit die Index-Abfragen sie nutzen:
 * Pfade mit Punkten laufen in `daten` (JSON); ein Listenfeld erfuellt eine
 * Bedingung, wenn ein Element sie erfuellt (`lax $.a.b[*]`); „gleich null"
 * trifft auch fehlende Felder; Vergleiche nur innerhalb einer Art (Text nach
 * Bytes wie MongoDB, Zahl nach Wert). `_id`, `kind`, `fileId`, `libraryId`
 * sind eigene Spalten (beim Schreiben geprueft, `index-sql-zeile.ts`).
 *
 * Bewusste Abweichung: Suchmuster sind regulaere Ausdruecke von PostgreSQL
 * (`~*`), nicht PCRE; fuer Woerter und einfache Muster gleich.
 */

import 'server-only'
import { sql, type SQL } from 'drizzle-orm'
import { indexDokumente as t } from '@/lib/db/schema'
import type { IndexBedingung, IndexFilter, IndexWert } from './index-filter'

/** Spalten, die ein Feld des Dokuments direkt tragen. */
const SPALTEN: Record<string, SQL> = {
  _id: sql`${t.id}`,
  kind: sql`${t.kind}`,
  fileId: sql`${t.fileId}`,
  libraryId: sql`${t.libraryId}`,
}

function schluessel(teil: string): string {
  return `"${teil.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

/** JSON-Pfad zu `feld`; `mitElementen` packt Listen aus (ein Wert je Element). */
export function jsonPfad(feld: string, mitElementen: boolean): string {
  const pfad = `lax $.${feld.split('.').map(schluessel).join('.')}`
  return mitElementen ? `${pfad}[*]` : pfad
}

/** Text-Pfad fuer `#>` / `#>>` (`{docMetaJson,region}`). */
export function pfadText(feld: string): SQL {
  return sql`${`{${feld.split('.').map((teil) => `"${teil.replace(/"/g, '\\"')}"`).join(',')}}`}::text[]`
}

function json(wert: unknown): SQL {
  return sql`${JSON.stringify(wert)}::jsonb`
}

/** Es gibt einen Wert (ein Element) `w`, fuer den `bedingung(w)` gilt. */
function einWert(feld: string, bedingung: (w: SQL) => SQL): SQL {
  return sql`EXISTS (SELECT 1 FROM jsonb_path_query(${t.daten}, ${jsonPfad(feld, true)}::jsonpath) AS w(v) WHERE ${bedingung(sql`w.v`)})`
}

function vorhanden(feld: string): SQL {
  return sql`jsonb_path_exists(${t.daten}, ${jsonPfad(feld, false)}::jsonpath)`
}

function gleich(feld: string, wert: IndexWert): SQL {
  const spalte = SPALTEN[feld]
  if (spalte) return typeof wert === 'string' ? sql`${spalte} = ${wert}` : sql`false`
  if (wert === null) return sql`(NOT ${vorhanden(feld)} OR ${einWert(feld, (w) => sql`${w} = 'null'::jsonb`)})`
  return einWert(feld, (w) => sql`${w} = ${json(wert)}`)
}

function einer(feld: string, werte: IndexWert[]): SQL {
  if (werte.length === 0) return sql`false`
  const spalte = SPALTEN[feld]
  if (spalte) {
    const texte = werte.filter((w): w is string => typeof w === 'string')
    return texte.length === 0 ? sql`false` : sql`${spalte} IN (SELECT jsonb_array_elements_text(${json(texte)}))`
  }
  const ohneNull = werte.filter((w) => w !== null)
  const treffer = ohneNull.length === 0
    ? sql`false`
    : einWert(feld, (w) => sql`${w} IN (SELECT jsonb_array_elements(${json(ohneNull)}))`)
  return werte.includes(null) ? sql`(${treffer} OR ${gleich(feld, null)})` : treffer
}

function groesser(feld: string, wert: string | number): SQL {
  const spalte = SPALTEN[feld]
  if (typeof wert === 'string') {
    if (spalte) return sql`${spalte} COLLATE "C" > ${wert}`
    return einWert(feld, (w) => sql`jsonb_typeof(${w}) = 'string' AND (${w} #>> '{}') COLLATE "C" > ${wert}`)
  }
  if (spalte) return sql`false`
  return einWert(feld, (w) => sql`jsonb_typeof(${w}) = 'number' AND (${w})::numeric > ${wert}`)
}

function muster(feld: string, ausdruck: string, ohneGross: boolean): SQL {
  const spalte = SPALTEN[feld]
  const vergleich = (text: SQL) => (ohneGross ? sql`${text} ~* ${ausdruck}` : sql`${text} ~ ${ausdruck}`)
  if (spalte) return vergleich(spalte)
  return einWert(feld, (w) => sql`jsonb_typeof(${w}) = 'string' AND ${vergleich(sql`(${w} #>> '{}')`)}`)
}

function bedingung(b: IndexBedingung): SQL {
  switch (b.art) {
    case 'gleich': return gleich(b.feld, b.wert)
    case 'ungleich': return sql`NOT ${gleich(b.feld, b.wert)}`
    case 'einer': return einer(b.feld, b.werte)
    case 'keiner': return sql`NOT ${einer(b.feld, b.werte)}`
    case 'vorhanden': {
      if (b.feld === 'embedding') return b.ja ? sql`${t.embedding} IS NOT NULL` : sql`${t.embedding} IS NULL`
      const da = SPALTEN[b.feld] ? sql`true` : vorhanden(b.feld)
      return b.ja ? da : sql`NOT ${da}`
    }
    case 'groesser': return groesser(b.feld, b.wert)
    case 'istListe':
      if (b.feld === 'embedding') return sql`${t.embedding} IS NOT NULL`
      if (SPALTEN[b.feld]) return sql`false`
      return sql`jsonb_typeof(${t.daten} #> ${pfadText(b.feld)}) = 'array'`
    case 'muster': return muster(b.feld, b.muster, b.ohneGross)
    case 'musterAlsText': {
      const text = SPALTEN[b.feld] ?? sql`coalesce(${t.daten} #>> ${pfadText(b.feld)}, '')`
      return sql`${text} ~* ${b.muster}`
    }
    case 'oder':
      if (b.zweige.length === 0) throw new Error('Filter: "oder" ohne Zweige')
      return sql`(${sql.join(b.zweige.map(filterSql), sql` OR `)})`
    case 'und':
      if (b.teile.length === 0) throw new Error('Filter: "und" ohne Teile')
      return sql`(${sql.join(b.teile.map(filterSql), sql` AND `)})`
    default: {
      const unbekannt: never = b
      throw new Error(`Unbekannte Filter-Bedingung: ${JSON.stringify(unbekannt)}`)
    }
  }
}

/** Alle Bedingungen als ein SQL-Ausdruck; leer = `true`. */
export function filterSql(filter: IndexFilter): SQL {
  if (filter.length === 0) return sql`true`
  return sql`(${sql.join(filter.map(bedingung), sql` AND `)})`
}
