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
 *
 * Welle H2: Die lesenden Domaenen (Library-Steckbrief, Index, Twin-Index,
 * Vorlagen, Modelle, Chats mit Fragen, Sterne) haben die dritte Umsetzung.
 * Vor der ersten Wahl je Library laedt die Wahlstelle einmal den gemerkten
 * Datenort (Neustart ohne Abruf).
 *
 * Welle H3: Schreiben ueber die dritte Umsetzung fuer Sterne, Chats, Fragen,
 * Twin-Index, Index mit Vektoren und Verbrauch. Was nicht gebaut ist, wirft
 * mit dem Namen der Welle, die es bringt (H3b Dateien, H4 Auftraege).
 */

import 'server-only'
import type { LibraryFaehigkeiten } from '@ks/contracts'
import type { FernRolle } from '@/lib/geraete/fern-typen'
import { datenortDerLibrary, faehigkeitenAmDatenort } from './datenort'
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
   * §6): Die Domaene schickt ihre Aufrufe an die Fern-Route der Web-Instanz
   * (`src/lib/verbindung/fern-lesen.ts`). Fehlt sie, wirft die Wahl fuer jede
   * verbundene Library.
   */
  webInstanz?: (ort: WebInstanzOrt) => T
}

/** Fuer welche Library gewaehlt wird; ohne Angabe gilt die eigene Datenbank. */
export interface UmsetzungFuer {
  libraryId: string
}

/** Laedt einmal je Prozess den gemerkten Datenort verbundener Libraries (Welle H2). */
async function datenortBereit(): Promise<void> {
  // Dynamisch: Die Verbindung liest die verschluesselte Ablage der App; auf
  // der Web-Instanz gibt es keine und der Aufruf kehrt sofort zurueck.
  await (await import('@/lib/verbindung/datenort-merken')).stelleDatenortBereit()
}

/**
 * Was mit der Library hier geht; die einzige Antwort auf „wo liegt sie“ fuer
 * die Oberflaeche. `rolle`: die Rolle der Person an der Web-Instanz, wie
 * `libraries.meine` sie meldet (nur fuer verbundene Libraries von Belang).
 */
export async function faehigkeitenFuerLibrary(libraryId: string, rolle?: FernRolle): Promise<Readonly<LibraryFaehigkeiten>> {
  await datenortBereit()
  return faehigkeitenAmDatenort(datenortDerLibrary(libraryId), rolle)
}

/**
 * Liefert die Umsetzung: fuer eine verbundene Library die dritte Umsetzung,
 * sonst nach `KS_DB_MODE`. Wirft, wenn der Modus fehlt oder unbekannt ist, und
 * wenn eine verbundene Library eine Domaene ohne dritte Umsetzung erreicht.
 */
export async function waehleUmsetzung<T>(umsetzungen: Umsetzungen<T>, fuer?: UmsetzungFuer): Promise<T> {
  if (fuer) {
    await datenortBereit()
    const ort = datenortDerLibrary(fuer.libraryId)
    switch (ort.art) {
      case 'eigene-datenbank':
        break
      case 'web-instanz':
        if (!umsetzungen.webInstanz) {
          throw new Error(
            `Die Library ${fuer.libraryId} liegt an der Web-Instanz ${ort.adresse}. ` +
              'Dieser Zugriff geht von hier aus noch nicht (Dateien, Archiv und Einstellungen kommen mit Welle H3b, ' +
              'Aufträge mit H4); ' +
              'bitte in der Web-Instanz im Browser.',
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
