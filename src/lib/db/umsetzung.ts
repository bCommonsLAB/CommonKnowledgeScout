/**
 * @fileoverview Treiberwahl fuer Repos mit zwei Umsetzungen (Welle P1).
 *
 * Ein Repo unter `src/lib/repositories/` haelt seine Schnittstelle fest und
 * fragt hier, welche Umsetzung gilt. Einzige Stelle neben `modus.ts`, die den
 * Modus auswertet — Aufrufer der Repos fragen ihn nie selbst ab.
 */
import { getDbMode } from './modus'
import { getDatenbank, type Datenbank } from './postgres'

export interface Umsetzungen<T> {
  mongodb: () => T
  postgres: (db: Datenbank) => T
}

/** Liefert die Umsetzung nach `KS_DB_MODE`; wirft, wenn der Modus fehlt oder unbekannt ist. */
export async function waehleUmsetzung<T>(umsetzungen: Umsetzungen<T>): Promise<T> {
  const modus = getDbMode()
  switch (modus) {
    case 'mongodb':
      return umsetzungen.mongodb()
    case 'postgres':
      return umsetzungen.postgres((await getDatenbank()).db)
    default: {
      const unbekannt: never = modus
      throw new Error(`Unbekannte Datenhaltung: ${String(unbekannt)}`)
    }
  }
}
