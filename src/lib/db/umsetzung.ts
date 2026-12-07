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

/**
 * Fuer Domaenen ohne SQL-Umsetzung (Plan `library-lebenszyklus` §11.2 „nein“,
 * z. B. `library_members`): Unter `postgres` ein Fehler statt eines stillen
 * Weges nach MongoDB oder eines leeren Ergebnisses (no-silent-fallbacks).
 * Wer sie erreicht, haette vorher eine Faehigkeit fragen muessen (§11.3).
 */
export function verlangeMongoDb(domaene: string): void {
  const modus = getDbMode()
  switch (modus) {
    case 'mongodb':
      return
    case 'postgres':
      throw new Error(
        `Die Domaene ${domaene} hat keine SQL-Umsetzung (Plan library-lebenszyklus §11.2) ` +
          `und ist unter KS_DB_MODE=postgres nicht erreichbar.`,
      )
    default: {
      const unbekannt: never = modus
      throw new Error(`Unbekannte Datenhaltung: ${String(unbekannt)}`)
    }
  }
}

/**
 * Ob ein Repo die MongoDB-Form seines Ortes braucht (z. B. den Sammlungsnamen
 * des Index, `index-ort.ts`): nur unter `mongodb`. Unter `postgres` traegt eine
 * neu angelegte Library ihn nicht und braucht ihn nicht (Welle O3).
 */
export function brauchtMongoForm(): boolean {
  const modus = getDbMode()
  switch (modus) {
    case 'mongodb':
      return true
    case 'postgres':
      return false
    default: {
      const unbekannt: never = modus
      throw new Error(`Unbekannte Datenhaltung: ${String(unbekannt)}`)
    }
  }
}
