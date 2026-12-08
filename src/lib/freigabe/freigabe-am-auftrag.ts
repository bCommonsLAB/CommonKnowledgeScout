/**
 * Server: Freigabe am Auftrag sicherstellen (E16, Welle F2).
 *
 * Auftraege aus dem Dialog „Aufbereiten & Publizieren“ tragen die Freigabe
 * schon (`/api/pipeline/process`). Alle anderen Wege — Bruecke, Erfassungs-
 * Wizard, `process-audio/job` und die anderen Secretary-Routen, Stapel —
 * legen Auftraege ohne Wert an. Beim Start des Auftrags entscheidet der
 * Server deshalb mit derselben Regel (`freigabeDerQuelle`): Wert des
 * bestehenden Twins, sonst die Mindest-Freigabe der Library. Der Wert wird
 * am Auftrag gespeichert (`parameters.freigabe`) und im Trace vermerkt; so
 * lesen Extraktion, Callback und Schreibstempel denselben Wert, und ein neues
 * Transkript verliert den Wert des alten nicht.
 */

import 'server-only'
import type { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { LibraryService } from '@/lib/services/library-service'
import { FreigabeFehler, type Freigabe } from '@/lib/freigabe/freigabe'
import { freigabeAusAuftrag } from '@/lib/freigabe/freigabe-auftrag'
import { freigabeDerQuelle } from '@/lib/freigabe/freigabe-start'

export interface FreigabeAmAuftrag {
  freigabe: Freigabe
  /** `true`: Der Auftrag trug keinen Wert, der Server hat ihn eben entschieden und gespeichert. */
  entschieden: boolean
}

/**
 * Liest `parameters.freigabe`; fehlt der Wert, entscheidet und speichert ihn.
 * Wirft `FreigabeFehler` (unbekannter oder widerspruechlicher Wert, „intern"
 * wenn nicht waehlbar); der Aufrufer laesst den Auftrag dann scheitern.
 */
export async function freigabeAmAuftragSicherstellen(args: {
  repo: Pick<ExternalJobsRepository, 'mergeParameters' | 'traceAddEvent'>
  jobId: string
  libraryId: string
  sourceId: string
  parameters: Record<string, unknown> | undefined
}): Promise<FreigabeAmAuftrag> {
  const vorhanden = freigabeAusAuftrag(args.parameters)
  if (vorhanden !== undefined) return { freigabe: vorhanden, entschieden: false }

  const library = await LibraryService.getInstance().getLibraryById(args.libraryId)
  // Ohne Library keine Mindest-Freigabe: nicht still „oeffentlich“ annehmen.
  if (!library) throw new FreigabeFehler(`Library ${args.libraryId} nicht gefunden — Freigabe des Auftrags nicht zu entscheiden.`)
  const freigabe = await freigabeDerQuelle({
    libraryId: args.libraryId,
    libraryConfig: library.config,
    sourceId: args.sourceId,
  })
  await args.repo.mergeParameters(args.jobId, { freigabe })
  await args.repo.traceAddEvent(args.jobId, {
    spanId: 'job',
    name: 'freigabe_entschieden',
    message: `Auftrag ohne Freigabe: Server entscheidet „${freigabe}“ (Wert des Twins, sonst Mindest-Freigabe der Library)`,
    attributes: { freigabe },
  })
  return { freigabe, entschieden: true }
}
