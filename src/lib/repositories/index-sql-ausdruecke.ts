/**
 * @fileoverview JSON-Ausdruecke fuer die Galerie- und Facetten-Abfragen in SQL (Welle P6).
 *
 * Nachbildungen der MongoDB-Ausdruecke, die die Galerie benutzt:
 * - `feldWert`: Wert an einem Pfad mit Punkten (fehlt = SQL NULL).
 * - `wennNull`: `$ifNull: [a, b]` — a, ausser a fehlt oder ist null.
 * - `alsZahl`: `$convert: { to: 'double', onError: null, onNull: null }` —
 *   Zahl bleibt, Wahrheitswert wird 1/0, Text nur wenn er eine Dezimalzahl
 *   ist; alles andere NULL. Abweichung: MongoDB rechnet ein Datum in
 *   Millisekunden um; im SQL-Index steht ein Datum als ISO-Text und ergibt
 *   NULL (Plan §11.10).
 * - `alsJsonZahl`: dasselbe als JSON-Wert fuer Sortierschluessel.
 */

import 'server-only'
import { sql, type SQL } from 'drizzle-orm'
import { pfadText } from './index-filter-sql'

export function feldWert(basis: SQL, feld: string): SQL {
  return sql`(${basis} #> ${pfadText(feld)})`
}

export function wennNull(a: SQL, b: SQL): SQL {
  return sql`coalesce(nullif(${a}, 'null'::jsonb), ${b})`
}

const DEZIMALZAHL = '^[-+]?([0-9]+[.]?[0-9]*|[.][0-9]+)([eE][-+]?[0-9]+)?$'

export function alsZahl(v: SQL): SQL {
  return sql`(CASE jsonb_typeof(${v})
    WHEN 'number' THEN (${v})::float8
    WHEN 'boolean' THEN CASE WHEN (${v})::boolean THEN 1::float8 ELSE 0::float8 END
    WHEN 'string' THEN CASE WHEN (${v} #>> '{}') ~ ${DEZIMALZAHL} THEN (${v} #>> '{}')::float8 END
  END)`
}

export function alsJsonZahl(v: SQL): SQL {
  return sql`to_jsonb(${alsZahl(v)})`
}

/** `$toLower` nur auf Text, andere Werte unveraendert (Spalten-Sortierung). */
export function kleinWennText(v: SQL): SQL {
  return sql`(CASE WHEN jsonb_typeof(${v}) = 'string' THEN to_jsonb(lower(${v} #>> '{}')) ELSE ${v} END)`
}
