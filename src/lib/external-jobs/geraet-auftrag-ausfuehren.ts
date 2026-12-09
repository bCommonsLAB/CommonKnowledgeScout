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
 * Routen, die sofort antworten (Audio und Video beim eigenen Secretary):
 * Ergebnis direkt als Rueckruf. Audio und Video mit Ticket (seit Secretary
 * T1b ein Auftrag, H4b-3): abholen, Ergebnis aus `data.results`
 * (`geraet-medien-ergebnis.ts`). Routen mit Auftrag (PDF, Office, H4b-2): Nummer und
 * Abholschluessel merken (Wiederaufnahme), abholen, die Teile als
 * eingebettete Daten in den Rueckruf (`geraet-teile-zuordnen.ts`), den Merker
 * nach angenommenem Rueckruf vergessen. Welche Teile wohin gingen und was
 * ungenutzt blieb, steht im Trace (`geraet_secretary_teile`).
 */
import 'server-only'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import type { ExternalJobsRepository } from '@/lib/repositories/external-jobs-repository'
import { secretaryWegFuer } from '@/lib/verbindung/secretary-weg'
import type { ExternalJob } from '@/types/external-job'
import type { AudioJobContext } from './audio-context'
import { geraetFormular } from './geraet-formular'
import { medienErgebnisAlsRueckruf, MEDIEN_AUFTRAGSARTEN } from './geraet-medien-ergebnis'
import { teileAlsRueckruf } from './geraet-teile-zuordnen'
import { mapSyncResponseToCallbackBody, postToSelfCallback } from './offline-callback'
import { routenArtAufWeg, secretaryVomGeraet, secretaryWegVermerk, type SecretaryVomGeraetErgebnis } from './secretary-vom-geraet'
import { WIEDERAUFNAHME_VERGESSEN } from './secretary-wiederaufnahme'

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
  art: 'sofort' | 'auftrag'
  weg: 'ticket-web-instanz' | 'eigener-secretary'
}

/** Wirft mit Klartext; der Aufrufer setzt den Auftrag dann auf `failed`. */
export async function geraetAuftragAusfuehren(e: GeraetAuftragEingaben): Promise<GeraetAuftragErgebnis> {
  const d: GeraetDienste = { ...DIENSTE, ...e.dienste }
  const jobId = e.job.jobId
  const formular = await geraetFormular(e.job, e.file, e.audioContext)
  const weg = await d.wegFuer(e.ort)
  await e.repo.traceAddEvent(jobId, {
    spanId: 'preprocess',
    name: 'geraet_secretary_weg',
    message: weg.art === 'ticket-web-instanz' ? 'Secretary mit Ticket der Web-Instanz' : 'Eigener Secretary dieses Geräts',
    attributes: { weg: weg.art, pfad: formular.pfad, art: routenArtAufWeg(formular.pfad, weg), webInstanz: e.ort.adresse },
  })
  await e.repo.updateStep(jobId, e.extractStepName, { status: 'running', startedAt: new Date() })

  const ergebnis = await d.secretary({
    weg,
    auftrag: jobId,
    pfad: formular.pfad,
    datei: formular.datei,
    felder: formular.felder,
    job: e.job,
    // Nummer und Abholschluessel an den Auftrag (nur in der Datenbank dieses Geraets).
    beiAuftragsnummer: (patch) => e.repo.setSecretaryTiming(jobId, patch),
    onProgress: e.onProgress,
  })
  await e.repo.setSecretaryTiming(jobId, secretaryWegVermerk(ergebnis.weg))
  const body = ergebnis.art === 'sofort'
    ? mapSyncResponseToCallbackBody(ergebnis.antwort, e.job.job_type)
    : await teileProtokolliert(e, ergebnis)

  const rueckruf = await d.rueckruf(jobId, body)
  if (!rueckruf.ok) {
    throw new Error(`Das Ergebnis des Secretary kam an, die Rückruf-Route dieses Geräts lehnte es ab (HTTP ${rueckruf.status}).`)
  }
  if (ergebnis.art === 'auftrag') await e.repo.setSecretaryTiming(jobId, { ...WIEDERAUFNAHME_VERGESSEN })
  return { art: ergebnis.art, weg: ergebnis.weg.art }
}

/** Ergebnis bzw. Teile zuordnen und ins Protokoll; wirft bei unbekannten Teilen oder fehlendem Text. */
async function teileProtokolliert(
  e: GeraetAuftragEingaben,
  ergebnis: Extract<SecretaryVomGeraetErgebnis, { art: 'auftrag' }>,
): Promise<Record<string, unknown>> {
  // Audio und Video (Ticket, T1b): keine Teile, das Ergebnis steht im Status.
  const zuordnung = MEDIEN_AUFTRAGSARTEN.has(e.job.job_type)
    ? { body: medienErgebnisAlsRueckruf(ergebnis.abholung, ergebnis.secretaryJobId, e.job.job_type), genutzt: [], ungenutzt: [] }
    : teileAlsRueckruf(ergebnis.abholung, ergebnis.secretaryJobId)
  await e.repo.traceAddEvent(e.job.jobId, {
    spanId: 'preprocess',
    name: 'geraet_secretary_teile',
    message: `${zuordnung.genutzt.length} Teile übernommen, ${zuordnung.ungenutzt.length} ungenutzt`,
    attributes: {
      secretaryJobId: ergebnis.secretaryJobId,
      wiederaufgenommen: ergebnis.wiederaufgenommen,
      loeschung: ergebnis.abholung.loeschung.art,
      genutzt: zuordnung.genutzt,
      ungenutzt: zuordnung.ungenutzt,
      ...(ergebnis.neuGesendetWeil ? { neuGesendetWeil: ergebnis.neuGesendetWeil } : {}),
    },
  })
  return zuordnung.body
}
