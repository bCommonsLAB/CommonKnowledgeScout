/**
 * @fileoverview Library-Datei nach einer Aenderung der Einstellungen fortschreiben (Server).
 *
 * @description
 * Jede Route und jedes Werkzeug, das die Einstellungen einer Library speichert,
 * ruft danach `libraryDateiNachSpeichern`. Die Einstellungen sind zu diesem
 * Zeitpunkt in der Datenbank der Instanz gespeichert; scheitert das Schreiben
 * der Datei (Speicher nicht verbunden, kein Schreibrecht), bleibt das Speichern
 * gueltig, aber das Ergebnis sagt es (`geschrieben: false` mit Grund) und es
 * steht im Log. Der Abstand ist danach pruefbar (`pruefeLibraryDatei`:
 * `veraltet` / `fehlt`) — kein stilles Auslassen.
 *
 * @module library/library-datei-nachziehen
 */

import { FileLogger } from '@/lib/debug/logger'
import { LibraryService } from '@/lib/services/library-service'
import { getServerProvider } from '@/lib/storage/server-provider'
import { FremdeLibraryDatei, LIBRARY_DATEI_PFAD, pruefeLibraryDatei, schreibeLibraryDatei, type LibraryDateiAktion, type LibraryDateiStand } from './library-datei'

export type LibraryDateiErgebnis =
  | { geschrieben: true; aktion: LibraryDateiAktion; pfad: string; ersetztUnlesbar?: string }
  /** `fremdeKennung`: Im Ordner liegt die Datei einer anderen Library; sie bleibt (kein Fehler des Speichers). */
  | { geschrieben: false; pfad: string; fehler: string; fremdeKennung?: string }

/** Schreibt die Library-Datei aus dem gespeicherten Stand. Wirft bei jedem Fehler. */
export async function schreibeLibraryDateiFuer(userEmail: string, libraryId: string): Promise<{ aktion: LibraryDateiAktion; pfad: string; ersetztUnlesbar?: string }> {
  const library = await LibraryService.getInstance().getLibrary(userEmail, libraryId)
  if (!library) throw new Error(`Library nicht gefunden: ${libraryId}`)
  const provider = await getServerProvider(userEmail, libraryId)
  return await schreibeLibraryDatei(provider, library)
}

/** Vergleicht Datei und gespeicherten Stand. Wirft bei Speicherfehlern. */
export async function pruefeLibraryDateiFuer(userEmail: string, libraryId: string): Promise<LibraryDateiStand> {
  const library = await LibraryService.getInstance().getLibrary(userEmail, libraryId)
  if (!library) throw new Error(`Library nicht gefunden: ${libraryId}`)
  const provider = await getServerProvider(userEmail, libraryId)
  return await pruefeLibraryDatei(provider, library)
}

/**
 * Nach dem Speichern der Einstellungen aufrufen. Wirft nicht: Das Ergebnis
 * nennt, ob die Datei geschrieben wurde, und geht in die Antwort des Aufrufers.
 */
export async function libraryDateiNachSpeichern(userEmail: string, libraryId: string): Promise<LibraryDateiErgebnis> {
  try {
    return { geschrieben: true, ...(await schreibeLibraryDateiFuer(userEmail, libraryId)) }
  } catch (error) {
    const fehler = error instanceof Error ? error.message : String(error)
    FileLogger.warn('library-datei', 'Library-Datei nach dem Speichern nicht geschrieben', { libraryId, fehler })
    if (error instanceof FremdeLibraryDatei) return { geschrieben: false, pfad: LIBRARY_DATEI_PFAD, fehler, fremdeKennung: error.dateiKennung }
    return { geschrieben: false, pfad: LIBRARY_DATEI_PFAD, fehler }
  }
}
