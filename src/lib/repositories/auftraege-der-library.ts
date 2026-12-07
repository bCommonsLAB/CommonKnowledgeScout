/**
 * @fileoverview Auftraege einer Library aus Sicht einer Person (Welle H4).
 *
 * Die Auftragsliste (`external_jobs`) ist eine Domaene des Workers: Er holt
 * Auftraege nach Pool, nicht nach Library, und schreibt nach Auftrags-ID.
 * Die Oberflaeche dagegen fragt immer fuer EINE Library: eigene Auftraege
 * listen, zaehlen, einen lesen, abbrechen, neu einreihen. Diese Sicht hat
 * hier eine eigene Naht mit drei Umsetzungen:
 *
 * - `mongodb` / `postgres`: die eigene Datenbank dieser Instanz, im eigenen
 *   Pool (`auftraege-der-library-lokal.ts`).
 * - `webInstanz`: eine verbundene Library; die Aufrufe gehen ueber die
 *   Fern-Route an die Web-Instanz (`auftraege-der-library-web.ts`). Dort
 *   liegen die Auftraege, und dort fuehrt sie der Worker der Web-Instanz mit
 *   deren Secretary aus — wie im Browser.
 *
 * Was ueber die Leitung NICHT geht, wirft laut (`verlangeEigeneAuftraege`):
 * einen neuen Auftrag anlegen und Auftraege anderer Personen suchen. Ein neuer
 * Auftrag einer verbundenen Library braucht ihre Dateien auf dem Geraet
 * (Welle H3b) oder einen Entscheid, wer den Secretary ruft (E10).
 *
 * Die Person: lokal die angemeldete; an der Web-Instanz IMMER die des
 * Geraete-Schluessels (die Web-Instanz setzt sie selbst, das Geraet schickt
 * keine Adresse). Auf dem Geraet gibt es nur die lokale Person.
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { lokaleAuftraege } from './auftraege-der-library-lokal'
import type { AuftraegeDerLibrary } from './auftraege-der-library-typen'
import { webAuftraege } from './auftraege-der-library-web'
import { mongoExternalJobs } from './external-jobs-mongo'
import { sqlExternalJobs } from './external-jobs-sql'

export * from './auftraege-der-library-typen'

/** Die Auftraege der Library dort, wo ihre Datenbank liegt. */
export function auftraegeDerLibrary(libraryId: string): Promise<AuftraegeDerLibrary> {
  return waehleUmsetzung<AuftraegeDerLibrary>(
    {
      mongodb: () => lokaleAuftraege(mongoExternalJobs(), libraryId),
      postgres: (db) => lokaleAuftraege(sqlExternalJobs(db), libraryId),
      webInstanz: webAuftraege,
    },
    { libraryId },
  )
}

/**
 * Fuer Zugriffe, die nur in der eigenen Datenbank Sinn ergeben (Auftrag
 * anlegen, aktive Auftraege aller Personen). Fuer eine verbundene Library
 * wirft die Funktion mit Klartext, statt still in die lokale Datenbank zu
 * schreiben, wo kein Worker die Dateien der Library erreicht.
 */
export async function verlangeEigeneAuftraege(libraryId: string, was: string): Promise<void> {
  await waehleUmsetzung<true>(
    {
      mongodb: () => true,
      postgres: () => true,
      webInstanz: (ort) => {
        throw new Error(
          `${was}: Die Library ${libraryId} liegt an der Web-Instanz ${ort.adresse}. Neue Aufträge legt diese App ` +
            'für sie noch nicht an: Sie bräuchte die Dateien der Library auf diesem Gerät (Welle H3b) oder einen ' +
            'Entscheid, wer den Secretary ruft (E10). Ansehen, Abbrechen und Neu-Einreihen gehen; neue Aufträge ' +
            'bitte in der Web-Instanz im Browser starten.',
        )
      },
    },
    { libraryId },
  )
}
