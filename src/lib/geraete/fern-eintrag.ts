/**
 * @fileoverview Form eines Eintrags in `FERN_AUFRUFE` (Welle H2).
 *
 * Jeder Aufruf nennt sein Recht; die Fern-Route prueft es VOR dem Aufruf,
 * bei jedem Aufruf neu. Ein Eintrag ohne Recht laesst sich nicht schreiben
 * (Pflichtfeld), und ein Waechter-Test geht jeden Eintrag durch.
 *
 * - `person`: nur die Person selbst, ohne Library (eigene Liste, Modelle).
 * - `geraet`: das Geraet selbst (Trennen).
 * - `library-lesen`: `argumente.libraryId` ist Pflicht; die Person muss die
 *   Library an der Web-Instanz lesen duerfen — dieselbe Pruefung wie jede
 *   Route (`LibraryService.getLibrary`: eigene Library, Mitgliedschaft oder
 *   freigegebene Zugriffsanfrage). Der Aufruf bekommt die Library der
 *   Web-Instanz, nie eine vom Geraet.
 */
import 'server-only'
import type { Library } from '@/types/library'

export const FERN_RECHTE = ['person', 'geraet', 'library-lesen'] as const
export type FernRecht = (typeof FERN_RECHTE)[number]

/** Wer ueber die Fern-Route handelt. */
export interface FernPerson {
  userEmail: string
  kennung: string
}

export interface FernKontext {
  person: FernPerson
  /** Gesetzt genau bei `library-lesen`: die Library an der Web-Instanz, Recht geprueft. */
  library: Library | null
  /** Die geprueften Argumente ohne `libraryId`. */
  argumente: Record<string, unknown>
}

export interface FernEintrag {
  recht: FernRecht
  ausfuehren: (kontext: FernKontext) => Promise<unknown>
}

/** Library aus dem Kontext; fehlt sie, ist der Eintrag falsch eingetragen. */
export function libraryAus(kontext: FernKontext): Library {
  if (!kontext.library) throw new Error('Fern-Aufruf ohne geprüfte Library (Recht library-lesen fehlt).')
  return kontext.library
}
