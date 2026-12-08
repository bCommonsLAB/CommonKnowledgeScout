/**
 * Cover der Transformation und Freigabe der Datei (E16, Welle F3).
 *
 * Ein erzeugtes Cover ist ein neues Bild, das sofort in die oeffentliche
 * Medienablage ginge (`uploadCoverImageAndPatchFrontmatter`). Bei einer
 * internen Datei entsteht deshalb kein Cover: Die Transformation ueberspringt
 * die Erzeugung und sagt es laut in Job-Log und Trace — sie scheitert nicht.
 * Ein Titelbild fuer eine interne Datei geht nur ueber ein einzeln
 * freigegebenes Bild (`freigegebene_bilder`).
 *
 * Der Wert kommt vom Auftrag (`parameters.freigabe`, seit F2 von der
 * Start-Route gesetzt); fehlt er (Text-Auftraege ohne Start), entscheidet
 * dieselbe Regel wie ueberall (`freigabeDerQuelle`). Ist die Freigabe nicht
 * zu lesen, entsteht ebenfalls kein Cover — mit Grund im Log.
 */

import 'server-only'
import type { ExternalJob } from '@/types/external-job'
import type { Library } from '@/types/library'
import type { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { darfInMedienablage, type Freigabe } from '@/lib/freigabe/freigabe'
import { freigabeAusAuftrag } from '@/lib/freigabe/freigabe-auftrag'
import { freigabeDerQuelle } from '@/lib/freigabe/freigabe-start'

/** Ergebnis: darf ein Cover erzeugt werden, und wenn nicht, warum. */
export type CoverEntscheid = { erlaubt: true; freigabe: Freigabe } | { erlaubt: false; grund: string }

/** Liest die Freigabe des Auftrags bzw. der Quelle und entscheidet ueber das Cover. */
export async function coverNachFreigabe(args: {
  job: Pick<ExternalJob, 'jobId' | 'libraryId' | 'parameters' | 'correlation'>
  library: Pick<Library, 'id' | 'config'> | null | undefined
}): Promise<CoverEntscheid> {
  try {
    let freigabe = freigabeAusAuftrag(args.job.parameters as Record<string, unknown> | undefined)
    if (freigabe === undefined) {
      const sourceId = args.job.correlation?.source?.itemId
      if (!args.library || !sourceId) {
        return { erlaubt: false, grund: 'Freigabe nicht zu entscheiden (Auftrag ohne Wert, Library oder Quelle fehlt)' }
      }
      freigabe = await freigabeDerQuelle({ libraryId: args.library.id, libraryConfig: args.library.config, sourceId })
    }
    if (!darfInMedienablage(freigabe)) {
      return { erlaubt: false, grund: 'Interne Datei: Ein erzeugtes Cover ginge in die öffentliche Medienablage (E16)' }
    }
    return { erlaubt: true, freigabe }
  } catch (err) {
    return { erlaubt: false, grund: `Freigabe nicht lesbar: ${err instanceof Error ? err.message : String(err)}` }
  }
}

/**
 * Wie `coverNachFreigabe`, schreibt bei einer Sperre Job-Log und Trace
 * (`cover_image_freigabe_gesperrt`). Liefert `true`, wenn das Cover entfaellt.
 */
export async function coverGesperrtProtokolliert(args: {
  job: Pick<ExternalJob, 'jobId' | 'libraryId' | 'parameters' | 'correlation'>
  library: Pick<Library, 'id' | 'config'> | null | undefined
  repo: Pick<ExternalJobsRepository, 'traceAddEvent'>
  log: (eintrag: { phase: string; message: string }) => void
}): Promise<boolean> {
  const entscheid = await coverNachFreigabe(args)
  if (entscheid.erlaubt) return false
  args.log({ phase: 'cover_image_freigabe_gesperrt', message: `Kein Cover erzeugt: ${entscheid.grund}` })
  await args.repo.traceAddEvent(args.job.jobId, {
    spanId: 'template',
    name: 'cover_image_freigabe_gesperrt',
    message: entscheid.grund,
    attributes: { grund: entscheid.grund },
  })
  return true
}
