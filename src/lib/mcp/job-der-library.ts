/**
 * @fileoverview `job_status` mit optionaler Library (Welle H6b).
 *
 * Auftraege einer Buero-Library (Dateien bei den Helfern) legt das Geraet in
 * SEINER Datenbank an (H4b); die Web-Instanz kennt ihre `jobId` nicht. Mit
 * `libraryId` leitet die Weiche `job_status` an das Geraet weiter. Ohne
 * `libraryId` laeuft es an der Web-Instanz, und ein unbekannter Auftrag sagt,
 * dass Auftraege einer Buero-Library `libraryId` brauchen — kein Raten, auf
 * welchem Geraet er liegen koennte.
 *
 * Mit `libraryId` muss der Auftrag zu genau dieser Library gehoeren; sonst ein
 * Fehler statt der Antwort ueber einen fremden Auftrag.
 */
import { z } from 'zod'

export const JOB_LIBRARY_ID = z
  .string()
  .min(1)
  .optional()
  .describe(
    'Library des Auftrags (aus bibliotheken_auflisten). PFLICHT bei einer Büro-Library (dateienLiegen: helfer): ' +
      'ihre Aufträge liegen auf dem Gerät, das sie ausführt; ohne libraryId sucht die Web-Instanz nur bei sich.',
  )

export const UNBEKANNT_HINWEIS =
  'Kein Job mit dieser Id gefunden. Gehört er zu einer Büro-Library (bibliotheken_auflisten → dateienLiegen: helfer), ' +
  'liegt er auf dem Gerät, das ihn ausführt: job_status mit libraryId erneut aufrufen.'

/** Wirft, wenn der Auftrag nicht zur genannten Library gehoert. */
export function pruefeJobDerLibrary(jobId: string, jobLibraryId: string, libraryId: string | undefined): void {
  if (libraryId !== undefined && jobLibraryId !== libraryId) {
    throw new Error(`Job ${jobId} gehört nicht zur Library ${libraryId}.`)
  }
}
