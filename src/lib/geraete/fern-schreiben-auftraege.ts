/**
 * @fileoverview Steuernde Fern-Aufrufe der Auftraege einer Library (Welle H4).
 *
 * Recht `library-mitgestalten` (Besitzerin, Co-Creators mit geteiltem
 * Zugang): Abbrechen und Neu-Einreihen bewegen Arbeit, die die Web-Instanz
 * mit ihrem Secretary und auf Kosten der Library ausfuehrt. Dazu gilt wie im
 * Browser: nur EIGENE Auftraege dieser Library.
 *
 * - `auftraege.abbrechen`: wartend oder laufend → `failed` mit dem Code des
 *   Abbruch-Waechters. Den Grund schreibt die Web-Instanz selbst (Geraet mit
 *   Kennung), nicht das Geraet.
 * - `auftraege.neuEinreihen`: gescheitert oder fertig → zurueck in die
 *   Warteschlange. Den Auftrag holt der Worker der Web-Instanz und fuehrt
 *   ihn mit ihrem Secretary aus, wie einen Neustart im Browser.
 *
 * Einen NEUEN Auftrag legt die Fern-Route nicht an (`verlangeEigeneAuftraege`):
 * Dafuer fehlen dem Geraet die Dateien der Library (H3b), und wer im
 * Buero-Modus den Secretary ruft, ist offen (E10).
 */
import 'server-only'
import { auftraegeDerLibrary } from '@/lib/repositories/auftraege-der-library'
import { libraryAus, type FernEintrag } from './fern-eintrag'
import { auftragsKennung } from './fern-lesen-auftraege'

/** Stoesst den Worker sofort an, statt auf sein Intervall zu warten (wie `batch_neustart`). */
async function workerAnstossen(): Promise<void> {
  const { ExternalJobsWorker } = await import('@/lib/external-jobs-worker')
  await ExternalJobsWorker.tickNow()
}

export const FERN_SCHREIBEN_AUFTRAEGE: Record<string, FernEintrag> = {
  'auftraege.abbrechen': {
    recht: 'library-mitgestalten',
    ausfuehren: async (k) => {
      const auftraege = await auftraegeDerLibrary(libraryAus(k).id)
      const wo = `über das verbundene Gerät ${k.person.kennung}`
      return { ok: true, ...(await auftraege.abbrechen(k.person.userEmail, auftragsKennung(k.argumente), wo)) }
    },
  },
  'auftraege.neuEinreihen': {
    recht: 'library-mitgestalten',
    ausfuehren: async (k) => {
      const auftraege = await auftraegeDerLibrary(libraryAus(k).id)
      const ergebnis = await auftraege.neuEinreihen(k.person.userEmail, auftragsKennung(k.argumente))
      if (ergebnis.ergebnis === 'erledigt') await workerAnstossen()
      return { ok: true, ...ergebnis }
    },
  },
}
