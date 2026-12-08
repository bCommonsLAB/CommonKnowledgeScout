/**
 * @fileoverview Form eines Eintrags in `FERN_AUFRUFE` (Wellen H2, H3).
 *
 * Jeder Aufruf nennt sein Recht; die Fern-Route prueft es VOR dem Aufruf,
 * bei jedem Aufruf neu (`fern-rechte.ts`). Ein Eintrag ohne Recht laesst sich
 * nicht schreiben (Pflichtfeld), und ein Waechter-Test geht jeden Eintrag durch.
 *
 * - `person`: nur die Person selbst, ohne Library (eigene Liste, Modelle).
 * - `geraet`: das Geraet selbst (Trennen).
 * - `library-lesen`: `argumente.libraryId` ist Pflicht; die Person muss die
 *   Library an der Web-Instanz lesen duerfen — dieselbe Pruefung wie jede
 *   Route (`LibraryService.getLibrary`: eigene Library, Mitgliedschaft oder
 *   freigegebene Zugriffsanfrage).
 * - `library-eigenes` (H3): wie `library-lesen`, und der Aufruf schreibt NUR
 *   Eigenes der Person (Chats, Fragen). Das ist die Stufe „Eigenes“ aus
 *   ADR 0011: Wer lesen darf, darf auch fragen; fremde Eintraege bleiben zu.
 * - `library-mitgestalten` (H3): schreibt Gemeinsames der Library (Twins,
 *   Index, Verbrauch, Sterne). Nur Besitzerin oder aktive Co-Creator — die
 *   Rollen, die `libraries.meine` und die Galerie-Sterne kennen (ADR 0011
 *   „Mitgestalten“, ADR 0012 „bewerten bleibt Mitgliedern vorbehalten“).
 *
 * Fuer alle drei Library-Rechte bekommt der Aufruf die Library der
 * Web-Instanz, nie eine vom Geraet.
 */
import 'server-only'
import type { Library } from '@/types/library'

export const FERN_RECHTE = ['person', 'geraet', 'library-lesen', 'library-eigenes', 'library-mitgestalten'] as const
export type FernRecht = (typeof FERN_RECHTE)[number]

/** Rechte, die an eine Library gebunden sind (Pflichtargument `libraryId`). */
export const LIBRARY_RECHTE: ReadonlySet<FernRecht> = new Set(['library-lesen', 'library-eigenes', 'library-mitgestalten'])

/** Rechte schreibender Aufrufe (Welle H3). */
export const SCHREIB_RECHTE: ReadonlySet<FernRecht> = new Set(['library-eigenes', 'library-mitgestalten'])

/** Wer ueber die Fern-Route handelt. */
export interface FernPerson {
  userEmail: string
  kennung: string
}

export interface FernKontext {
  person: FernPerson
  /** Gesetzt genau bei einem Library-Recht: die Library an der Web-Instanz, Recht geprueft. */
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
  if (!kontext.library) throw new Error('Fern-Aufruf ohne geprüfte Library (Library-Recht fehlt).')
  return kontext.library
}
