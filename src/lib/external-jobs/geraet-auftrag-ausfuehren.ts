/**
 * @fileoverview Einen Auftrag einer verbundenen Library auf diesem Geraet ausfuehren (Welle H4b).
 *
 * Aufgerufen von der Start-Route, wenn `ausfuehrungsOrt` „geraet“ meldet. Bis
 * dahin hat die Start-Route wie immer gearbeitet: Datei im Ordner dieses
 * Rechners gelesen (H3b), Freigabe entschieden (F1–F3; bei „intern“
 * `useCache: false`), Schritte angelegt, Gate fuer die Extraktion geprueft.
 *
 * Hier:
 * 1. Formular wie im direkten Weg (`geraet-formular.ts`).
 * 2. Weg waehlen (`secretaryWegFuer`): eigener Secretary von Hand oder Ticket
 *    der Web-Instanz; kein Wechsel, wenn der gewaehlte scheitert.
 * 3. `secretaryVomGeraet` sendet die Datei direkt an den Secretary; die
 *    Web-Instanz sieht sie nie. Der Weg steht am Auftrag.
 * 4. Das Ergebnis geht wie im direkten Weg als Rueckruf an die eigene
 *    Rueckruf-Route (`postToSelfCallback`). Sie schreibt das Transkript in den
 *    Ordner und die Twins und den Verbrauch ueber die Fern-Aufrufe der
 *    jeweiligen Domaene an die Web-Instanz (H3).
 *
 * H4b-1 kennt nur Routen, die sofort antworten (Audio, Video). Eine Route mit
 * Auftrag (PDF, Office) liefert Teile, die die Rueckruf-Route noch nicht
 * annimmt; das ist H4b-2 und wirft hier laut, bevor etwas gesendet wird.
 */
import 'server-only'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { TICKET_ROUTEN } from '@/lib/geraete/secretary-ticket-format'
import type { ExternalJobsRepository } from '@/lib/repositories/external-jobs-repository'
import { secretaryWegFuer } from '@/lib/verbindung/secretary-weg'
import type { ExternalJob } from '@/types/external-job'
import type { AudioJobContext } from './audio-context'
import { geraetFormular } from './geraet-formular'
import { mapSyncResponseToCallbackBody, postToSelfCallback } from './offline-callback'
import { secretaryVomGeraet, secretaryWegVermerk } from './secretary-vom-geraet'

export interface GeraetAuftragEingaben {
  job: ExternalJob
  file: File
  ort: WebInstanzOrt
  repo: Pick<ExternalJobsRepository, 'setSecretaryTiming' | 'traceAddEvent' | 'updateStep'>
  extractStepName: string
  audioContext?: AudioJobContext
  onProgress?: (prozent: number, meldung: string) => void
  /** Nur fuer Tests ersetzbar. */
  dienste?: Partial<GeraetDienste>
}

export interface GeraetDienste {
  wegFuer: typeof secretaryWegFuer
  secretary: typeof secretaryVomGeraet
  rueckruf: typeof postToSelfCallback
}

const DIENSTE: GeraetDienste = { wegFuer: secretaryWegFuer, secretary: secretaryVomGeraet, rueckruf: postToSelfCallback }

export interface GeraetAuftragErgebnis {
  art: 'sofort'
  weg: 'ticket-web-instanz' | 'eigener-secretary'
}

/** Wirft mit Klartext; der Aufrufer setzt den Auftrag dann auf `failed`. */
export async function geraetAuftragAusfuehren(e: GeraetAuftragEingaben): Promise<GeraetAuftragErgebnis> {
  const d: GeraetDienste = { ...DIENSTE, ...e.dienste }
  const jobId = e.job.jobId
  const formular = await geraetFormular(e.job, e.file, e.audioContext)
  if (TICKET_ROUTEN[formular.pfad] !== 'sofort') {
    throw new Error(
      `${formular.pfad} liefert sein Ergebnis zum Abholen in Teilen; das nimmt dieses Gerät noch nicht an (Welle H4b-2). ` +
        'Bitte diesen Auftrag in der Web-Instanz im Browser starten.',
    )
  }
  const weg = await d.wegFuer(e.ort)
  await e.repo.traceAddEvent(jobId, {
    spanId: 'preprocess',
    name: 'geraet_secretary_weg',
    message: weg.art === 'ticket-web-instanz' ? 'Secretary mit Ticket der Web-Instanz' : 'Eigener Secretary dieses Geräts',
    attributes: { weg: weg.art, pfad: formular.pfad, webInstanz: e.ort.adresse },
  })
  await e.repo.updateStep(jobId, e.extractStepName, { status: 'running', startedAt: new Date() })

  const ergebnis = await d.secretary({
    weg,
    auftrag: jobId,
    pfad: formular.pfad,
    datei: formular.datei,
    felder: formular.felder,
    job: e.job,
    onProgress: e.onProgress,
  })
  await e.repo.setSecretaryTiming(jobId, secretaryWegVermerk(ergebnis.weg))
  if (ergebnis.art !== 'sofort') {
    throw new Error(`Der Secretary hat für ${formular.pfad} einen Auftrag angelegt statt sofort zu antworten; das nimmt dieses Gerät noch nicht an (H4b-2).`)
  }

  const rueckruf = await d.rueckruf(jobId, mapSyncResponseToCallbackBody(ergebnis.antwort, e.job.job_type))
  if (!rueckruf.ok) {
    throw new Error(`Das Ergebnis des Secretary kam an, die Rückruf-Route dieses Geräts lehnte es ab (HTTP ${rueckruf.status}).`)
  }
  return { art: 'sofort', weg: ergebnis.weg.art }
}
