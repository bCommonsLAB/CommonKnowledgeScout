/**
 * @fileoverview Datenhaltung der Installation: MongoDB oder PostgreSQL (ADR 0013/0015, Welle P1).
 *
 * Der Modus kommt aus `KS_DB_MODE` und muss AUSDRUECKLICH gesetzt sein:
 * - `mongodb`: die Domaenen lesen und schreiben ueber `mongodb-service.ts`
 *   (Server bis nach Stufe 3, E12; heutige Desktop-App).
 * - `postgres`: die Domaenen mit SQL-Umsetzung gehen ueber `postgres.ts`; der
 *   Treiber (PostgreSQL-Server oder PGlite) folgt aus `DATABASE_URL`.
 *
 * Fehlt der Wert oder ist er unbekannt, wirft `getDbMode()` — kein stiller
 * Rueckfall auf `mongodb` (docs/contracts/no-silent-fallbacks.md). Vorbild
 * sind `src/lib/auth/mode.ts` (O1) und `src/lib/media/mode.ts` (O2).
 *
 * Domaenen ohne SQL-Umsetzung (Plan `library-lebenszyklus` §11) bleiben in
 * beiden Modi auf MongoDB, bis ihre Welle (P2–P6) sie umstellt.
 */

import 'server-only'

/** Name der Umgebungsvariable, die die Datenhaltung festlegt */
export const DB_MODE_ENV = 'KS_DB_MODE'

/** Erlaubte Modi der Datenhaltung */
export type DbMode = 'mongodb' | 'postgres'

const DB_MODES: ReadonlySet<string> = new Set<DbMode>(['mongodb', 'postgres'])

function isDbMode(value: string): value is DbMode {
  return DB_MODES.has(value)
}

/** Prueft einen Rohwert; wirft bei fehlendem oder unbekanntem Wert. */
export function parseDbMode(raw: string | undefined): DbMode {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (value === '') {
    throw new Error(
      `${DB_MODE_ENV} ist nicht gesetzt. Erlaubt sind "mongodb" (Server) und "postgres" ` +
        `(Treiber nach DATABASE_URL). Fuer den Server: ${DB_MODE_ENV}=mongodb.`
    )
  }
  if (!isDbMode(value)) {
    throw new Error(`${DB_MODE_ENV}="${value}" ist unbekannt. Erlaubt sind "mongodb" und "postgres".`)
  }
  return value
}

/** Modus dieser Installation, bei jedem Aufruf frisch aus der Umgebung gelesen. Nur Server. */
export function getDbMode(): DbMode {
  return parseDbMode(process.env.KS_DB_MODE)
}
