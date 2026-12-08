/**
 * @fileoverview Dritte Umsetzung der Library-Suche: Steckbrief von der Web-Instanz (Welle H2).
 *
 * Fuer eine verbundene Library liefert `library.lesen` den Steckbrief, wie
 * ihn der Browser einer angemeldeten Person bekommt (Geheimnisse maskiert).
 * Die Web-Instanz prueft dabei das Leserecht; ein Steckbrief kommt also nur,
 * wenn die Person die Library dort lesen darf. Gesucht wird nur nach der
 * Kennung; Suchen ueber alle Libraries (oeffentliche, Slugs) betreffen die
 * eigene Datenbank und kommen hier nicht an.
 */
import 'server-only'
import type { Library } from '@/types/library'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { fernLesen, WebInstanzFehler } from '@/lib/verbindung/fern-lesen'
import type { LibrarySucheSpeicher } from './libraries-speicher'

/** Steckbrief aus der Antwort auf `library.lesen`; eine andere Form ist ein Fehler. */
export function steckbriefAus(roh: unknown, libraryId: string): Library {
  const library = (roh as { library?: unknown } | null)?.library as Record<string, unknown> | undefined
  if (!library || library.id !== libraryId || typeof library.label !== 'string' || typeof library.config !== 'object') {
    throw new WebInstanzFehler('fehler', `Antwort der Web-Instanz auf „library.lesen“ für ${libraryId} hat eine unbekannte Form.`)
  }
  return library as unknown as Library
}

function nurNachKennung(): never {
  throw new Error('Suchen über alle Libraries betreffen die eigene Datenbank, nicht eine verbundene Library.')
}

export function webLibrarySuche(ort: WebInstanzOrt): LibrarySucheSpeicher {
  return {
    oeffentlicheLibraries: async () => nurNachKennung(),
    async ersteLibrary(suche) {
      if (suche.nach !== 'id' || suche.libraryId !== ort.libraryId) nurNachKennung()
      return steckbriefAus(await fernLesen(ort, 'library.lesen'), ort.libraryId)
    },
    slugBelegung: async () => nurNachKennung(),
    oeffentlicherSlugVergeben: async () => nurNachKennung(),
  }
}
