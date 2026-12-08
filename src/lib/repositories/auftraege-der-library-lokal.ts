/**
 * @fileoverview Auftraege einer Library in der eigenen Datenbank (Welle H4).
 *
 * Umsetzung von `AuftraegeDerLibrary` fuer MongoDB und SQL ueber die
 * Schnittstelle `ExternalJobsSpeicher`, im Pool dieser Instanz
 * (`JOBS_WORKER_POOL_ID`). Abbrechen folgt `job_abbrechen` (W7): nur eigene
 * Auftraege dieser Library, nur aus `queued`/`running`, Status `failed` mit
 * dem Code des Abbruch-Waechters, damit ein noch laufender Worker nichts mehr
 * schreibt. Neu einreihen folgt `batch_neustart`.
 */

import 'server-only'
import { getJobsWorkerPoolId } from '@/lib/env'
import { ABBRUCH_VON_HAND_CODE } from '@/lib/external-jobs/job-abbruch-waechter'
import type { ExternalJob } from '@/types/external-job'
import { ABBRECHBAR, NEU_EINREIHBAR, type AuftraegeDerLibrary, type AuftragsSuche, type SteuerErgebnis } from './auftraege-der-library-typen'
import { ereignisSchreiben } from './external-jobs-ablaeufe'
import type { ExternalJobsSpeicher, NeuesterJobSuche } from './external-jobs-speicher'

function sucheMitLibrary(libraryId: string, suche: AuftragsSuche): NeuesterJobSuche {
  switch (suche.nach) {
    case 'quelle-id':
      return { nach: 'quelle-id', libraryId, itemId: suche.itemId }
    case 'quelle-name':
      return { nach: 'quelle-name', libraryId, name: suche.name }
    case 'datei-id':
      return { nach: 'datei-id', libraryId, fileId: suche.fileId }
    default: {
      const unbekannt: never = suche
      throw new Error(`Unbekannte Auftrags-Suche: ${JSON.stringify(unbekannt)}`)
    }
  }
}

export function lokaleAuftraege(s: ExternalJobsSpeicher, libraryId: string): AuftraegeDerLibrary {
  const pool = getJobsWorkerPoolId()

  async function eigener(userEmail: string, jobId: string): Promise<ExternalJob | null> {
    const job = await s.holen(jobId)
    return job && job.userEmail === userEmail && job.libraryId === libraryId ? job : null
  }

  async function nachVersuch(jobId: string): Promise<SteuerErgebnis> {
    // Zwischen Lesen und Schreiben hat der Worker den Auftrag bewegt: nichts ueberschrieben.
    return { ergebnis: 'unpassender-status', status: (await s.holen(jobId))?.status ?? null }
  }

  return {
    liste: (userEmail, filter, seite) => s.liste(userEmail, { ...filter, libraryId }, seite, pool),
    holen: eigener,
    zaehleNachStatus: (userEmail, filter) => s.zaehleNachStatus(userEmail, { ...filter, libraryId }, pool),
    batchNamen: (userEmail) => s.batchNamen(userEmail, libraryId, pool),
    aeltesteWartende: (userEmail, filter) => s.aeltesteWartende(userEmail, { ...filter, libraryId }, pool),
    neuester: (userEmail, suche) => s.neuester(userEmail, sucheMitLibrary(libraryId, suche), pool),

    async abbrechen(userEmail, jobId, wo) {
      const job = await eigener(userEmail, jobId)
      if (!job) return { ergebnis: 'nicht-gefunden', status: null }
      if (!ABBRECHBAR.has(job.status)) return { ergebnis: 'unpassender-status', status: job.status }
      const error = {
        code: ABBRUCH_VON_HAND_CODE,
        message: `Von Hand abgebrochen (${wo}).`,
        details: { vorherigerStatus: job.status, wo },
      }
      if (!(await s.statusSetzen(jobId, 'failed', { error }, new Date(), job.status))) return nachVersuch(jobId)
      return { ergebnis: 'erledigt', status: 'failed' }
    },

    async neuEinreihen(userEmail, jobId) {
      const job = await eigener(userEmail, jobId)
      if (!job) return { ergebnis: 'nicht-gefunden', status: null }
      if (!NEU_EINREIHBAR.has(job.status)) return { ergebnis: 'unpassender-status', status: job.status }
      if (!(await s.fuerNeustartEinreihen(jobId, new Date()))) return nachVersuch(jobId)
      await ereignisSchreiben(s, jobId, {
        spanId: 'job',
        name: 'restart_requeued',
        level: 'info',
        message: 'Auftrag von Hand zurück in die Warteschlange gestellt (Neu einreihen)',
      })
      return { ergebnis: 'erledigt', status: 'queued' }
    },
  }
}
