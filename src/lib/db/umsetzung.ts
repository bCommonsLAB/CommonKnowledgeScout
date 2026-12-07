/**
 * @fileoverview Treiberwahl fuer Repos mit zwei Umsetzungen (Welle P1).
 *
 * Ein Repo unter `src/lib/repositories/` haelt seine Schnittstelle fest und
 * fragt hier, welche Umsetzung gilt. Einzige Stelle neben `modus.ts`, die den
 * Modus auswertet — Aufrufer der Repos fragen ihn nie selbst ab.
 *
 * Welle O4 (H0): Die Wahl kann je Library antworten. Eine Library an einer
 * verbundenen Web-Instanz (`datenort.ts`) geht an die dritte Umsetzung
 * `webInstanz`; alle anderen wie bisher nach `KS_DB_MODE`.
 */

import 'server-only'
import { datenortDerLibrary } from './datenort'
import { getDbMode } from './modus'
import { getDatenbank, type Datenbank } from './postgres'

/** Ort einer verbundenen Library, wie ihn die dritte Umsetzung bekommt (Welle O4). */
export interface WebInstanzOrt {
  adresse: string
  libraryId: string
}

export interface Umsetzungen<T> {
  mongodb: () => T
  postgres: (db: Datenbank) => T
  /**
   * Dritte Umsetzung „ueber die Web-Instanz“ (Weg (ii), helfer-schnittstelle-pruefung
   * §6): Die Domaene schickt ihre Aufrufe an die Fern-Route der Web-Instanz.
   * Noch keine Domaene hat sie (H2–H4); fehlt sie, wirft die Wahl fuer jede
   * verbundene Library.
   */
  webInstanz?: (ort: WebInstanzOrt) => T
}

/** Fuer welche Library gewaehlt wird; ohne Angabe gilt die eigene Datenbank. */
export interface UmsetzungFuer {
  libraryId: string
}

/**
 * Liefert die Umsetzung: fuer eine verbundene Library die dritte Umsetzung,
 * sonst nach `KS_DB_MODE`. Wirft, wenn der Modus fehlt oder unbekannt ist, und
 * wenn eine verbundene Library eine Domaene ohne dritte Umsetzung erreicht.
 */
export async function waehleUmsetzung<T>(umsetzungen: Umsetzungen<T>, fuer?: UmsetzungFuer): Promise<T> {
  if (fuer) {
    const ort = datenortDerLibrary(fuer.libraryId)
    switch (ort.art) {
      case 'eigene-datenbank':
        break
      case 'web-instanz':
        if (!umsetzungen.webInstanz) {
          throw new Error(
            `Die Library ${fuer.libraryId} liegt an der Web-Instanz ${ort.adresse}. ` +
              'Diese Daten lassen sich von dort noch nicht lesen (kommt mit Welle H2).',
          )
        }
        return umsetzungen.webInstanz({ adresse: ort.adresse, libraryId: fuer.libraryId })
      default: {
        const unbekannt: never = ort
        throw new Error(`Unbekannter Datenort: ${JSON.stringify(unbekannt)}`)
      }
    }
  }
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
