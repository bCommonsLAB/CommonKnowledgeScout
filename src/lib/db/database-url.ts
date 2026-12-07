/**
 * @fileoverview Liest DATABASE_URL und bestimmt daraus den Datenbank-Treiber.
 *
 * ADR 0013: Ein Schema, zwei Treiber. Der Treiber folgt allein aus dem Format
 * von DATABASE_URL:
 * - `postgres://…` oder `postgresql://…` → PostgreSQL-Server (postgres.js)
 * - `pglite:<ordner>` → PGlite im Prozess, Daten in `<ordner>`
 *   (`pglite:memory://` haelt die Daten nur im Arbeitsspeicher)
 *
 * Ein unbekanntes Format ist ein Fehler, kein Rueckfall (no-silent-fallbacks).
 * Die Fehlermeldung nennt nur das Schema-Praefix, nie die ganze Adresse, weil
 * diese ein Passwort enthalten kann.
 */

import 'server-only'

/** Ziel auf einem PostgreSQL-Server, angesprochen ueber postgres.js. */
export interface PostgresZiel {
  art: 'postgres'
  url: string
}

/** Ziel in PGlite (PostgreSQL als WebAssembly im eigenen Prozess). */
export interface PgliteZiel {
  art: 'pglite'
  /** Datenordner oder `memory://` fuer eine fluechtige Datenbank. */
  ordner: string
}

export type DatenbankZiel = PostgresZiel | PgliteZiel

const PGLITE_PRAEFIX = 'pglite:'
const POSTGRES_PRAEFIXE = ['postgres://', 'postgresql://'] as const

/**
 * Bestimmt Treiber und Ziel aus dem Wert von DATABASE_URL.
 * Wirft bei fehlendem, leerem oder unbekanntem Wert.
 */
export function leseDatenbankZiel(wert: string | undefined): DatenbankZiel {
  if (wert === undefined || wert.trim() === '') {
    throw new Error(
      'DATABASE_URL fehlt. Erwartet: postgres://… (Server) oder pglite:<ordner> (Desktop, Tests).'
    )
  }
  const url = wert.trim()

  if (POSTGRES_PRAEFIXE.some((p) => url.startsWith(p))) {
    return { art: 'postgres', url }
  }

  if (url.startsWith(PGLITE_PRAEFIX)) {
    const ordner = url.slice(PGLITE_PRAEFIX.length)
    if (ordner === '') {
      throw new Error('DATABASE_URL "pglite:" ohne Ordner. Erwartet: pglite:<ordner> oder pglite:memory://')
    }
    return { art: 'pglite', ordner }
  }

  const doppelpunkt = url.indexOf(':')
  const praefix = doppelpunkt > 0 ? url.slice(0, doppelpunkt + 1) : '(ohne Schema)'
  throw new Error(
    `Unbekanntes Format von DATABASE_URL: "${praefix}". Erlaubt: postgres://, postgresql://, pglite:<ordner>.`
  )
}
