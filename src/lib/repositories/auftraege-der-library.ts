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
 * Welle H4b: Fuer eine verbundene Library kommen Auftraege dazu, die dieses
 * Geraet selbst ausfuehrt; sie liegen in der eigenen Datenbank. Die Sicht
 * fuehrt beide Orte zusammen (`auftraege-der-library-beide.ts`).
 *
 * Einen neuen Auftrag fuer eine verbundene Library legt die Fassade nur an,
 * wenn `pruefeAuftragAufDemGeraet` ihn erlaubt (`verlangeAnlegenHier`); sonst
 * laut. Aktive Auftraege ALLER Personen gibt es nur in der eigenen Datenbank
 * (`verlangeEigeneAuftraege`).
 *
 * Die Person: lokal die angemeldete; an der Web-Instanz IMMER die des
 * Geraete-Schluessels (die Web-Instanz setzt sie selbst, das Geraet schickt
 * keine Adresse). Auf dem Geraet gibt es nur die lokale Person.
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import type { ExternalJob } from '@/types/external-job'
import { beideAuftraege } from './auftraege-der-library-beide'
import { lokaleAuftraege } from './auftraege-der-library-lokal'
import type { AuftraegeDerLibrary } from './auftraege-der-library-typen'
import { webAuftraege } from './auftraege-der-library-web'
import { mongoExternalJobs } from './external-jobs-mongo'
import type { ExternalJobsSpeicher } from './external-jobs-speicher'
import { sqlExternalJobs } from './external-jobs-sql'

export * from './auftraege-der-library-typen'

/** Die Auftraege der Library dort, wo ihre Datenbank liegt. */
export function auftraegeDerLibrary(libraryId: string): Promise<AuftraegeDerLibrary> {
  return waehleUmsetzung<AuftraegeDerLibrary>(
    {
      mongodb: () => lokaleAuftraege(mongoExternalJobs(), libraryId),
      postgres: (db) => lokaleAuftraege(sqlExternalJobs(db), libraryId),
      // H4b: dazu die Auftraege, die dieses Geraet fuer die Library ausfuehrt.
      webInstanz: (ort) => beideAuftraege(async () => lokaleAuftraege(await eigenerSpeicher(), libraryId), webAuftraege(ort)),
    },
    { libraryId },
  )
}

/** Die Auftraege in der Datenbank dieses Geraets (Treiber nach `KS_DB_MODE`). */
function eigenerSpeicher(): Promise<ExternalJobsSpeicher> {
  return waehleUmsetzung<ExternalJobsSpeicher>({ mongodb: mongoExternalJobs, postgres: sqlExternalJobs })
}

/**
 * Vor dem Anlegen eines Auftrags (Welle H4b). Eigene Datenbank: wie bisher,
 * nichts zu pruefen. Verbundene Library: nur der Fall, den das Geraet selbst
 * ausfuehrt (`src/lib/verbindung/geraet-auftrag-pruefen.ts`); sonst laut.
 */
export async function verlangeAnlegenHier(job: Pick<ExternalJob, 'jobId' | 'job_type' | 'libraryId' | 'parameters'>): Promise<void> {
  const pruefung = await waehleUmsetzung<() => Promise<void>>(
    {
      mongodb: () => async () => {},
      postgres: () => async () => {},
      webInstanz: (ort) => async () => {
        // Dynamisch: Die Pruefung liest die verschluesselte Ablage der App; auf der Web-Instanz gibt es keine.
        const { pruefeAuftragAufDemGeraet } = await import('@/lib/verbindung/geraet-auftrag-pruefen')
        await pruefeAuftragAufDemGeraet(ort, job)
      },
    },
    { libraryId: job.libraryId },
  )
  await pruefung()
}

/**
 * Fuer Zugriffe, die nur in der eigenen Datenbank Sinn ergeben (aktive
 * Auftraege aller Personen). Fuer eine verbundene Library wirft die Funktion
 * mit Klartext, statt nur die Auftraege dieses Geraets zu sehen.
 */
export async function verlangeEigeneAuftraege(libraryId: string, was: string): Promise<void> {
  await waehleUmsetzung<true>(
    {
      mongodb: () => true,
      postgres: () => true,
      webInstanz: (ort) => {
        throw new Error(
          `${was}: Die Library ${libraryId} liegt an der Web-Instanz ${ort.adresse}. Aufträge aller Personen ` +
            'sieht nur die Web-Instanz selbst; bitte dort im Browser.',
        )
      },
    },
    { libraryId },
  )
}
