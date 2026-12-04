/**
 * Test-Helfer der PostgreSQL-Datenhaltung (ADR 0013, Welle P0).
 *
 * - `pgliteTestDatenbank()`: PGlite im Arbeitsspeicher, Migrationen eingespielt.
 *   Laeuft im Testprozess, ohne Docker.
 * - `serverTestDatenbank(url)`: derselbe Aufbau gegen einen PostgreSQL-Server
 *   (in CI der Dienst pgvector/pgvector:0.8.7-pg18-bookworm).
 */
import { fileURLToPath } from 'node:url'
import { oeffneDatenbank, type DatenbankVerbindung } from '@/lib/db/postgres'
import { PGLITE_IM_SPEICHER } from '@/lib/db/pglite'

export const MIGRATIONEN = fileURLToPath(new URL('../../../drizzle', import.meta.url))

/** Variable, ueber die CI den PostgreSQL-Dienst an den Rauchtest gibt. */
export const SERVER_URL_VARIABLE = 'KS_TEST_POSTGRES_URL'

export async function pgliteTestDatenbank(): Promise<DatenbankVerbindung> {
  const verbindung = await oeffneDatenbank({ art: 'pglite', ordner: PGLITE_IM_SPEICHER })
  await verbindung.migrieren(MIGRATIONEN)
  return verbindung
}

export async function serverTestDatenbank(url: string): Promise<DatenbankVerbindung> {
  const verbindung = await oeffneDatenbank({ art: 'postgres', url })
  await verbindung.migrieren(MIGRATIONEN)
  return verbindung
}

/**
 * Zeilen aus `db.execute()`: postgres.js liefert ein Array, PGlite ein Objekt
 * mit `rows`. Anderes ist ein Fehler.
 */
export function zeilen<T>(ergebnis: unknown): T[] {
  if (Array.isArray(ergebnis)) return ergebnis as T[]
  const mitRows = ergebnis as { rows?: unknown }
  if (mitRows && Array.isArray(mitRows.rows)) return mitRows.rows as T[]
  throw new Error(`Unerwartetes Ergebnis von execute(): ${typeof ergebnis}`)
}
