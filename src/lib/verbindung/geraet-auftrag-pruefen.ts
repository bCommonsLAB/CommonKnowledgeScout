/**
 * @fileoverview Darf dieses Geraet einen neuen Auftrag fuer eine verbundene Library anlegen? (Welle H4b)
 *
 * Ein Auftrag einer verbundenen Library, den das Geraet selbst ausfuehrt,
 * liegt in der Datenbank DIESES Geraets und im Pool dieser Installation
 * (`JOBS_WORKER_POOL_ID`, O3). Der Worker liest die Datei im Ordner dieses
 * Rechners (H3b) und ruft den Secretary mit einem Ticket der Web-Instanz
 * (T2, E10). Ergebnisse (Twins, Verbrauch) gehen ueber die bestehenden
 * Fern-Aufrufe an die Web-Instanz (H3).
 *
 * Wellen H4b-1 und H4b-2: Erlaubt ist genau ein Fall, alles andere wirft
 * laut mit dem Grund:
 *
 * 1. Die Library ist aus der Verbindung dieses Geraets bekannt und die
 *    Person ist dort Besitzerin oder Co-Creator (Mitgestalten; die
 *    Web-Instanz prueft es beim Ticket noch einmal).
 * 2. Ihre Dateien liegen bei den Helfern, der Ordner dieses Rechners ist
 *    gewaehlt und die Kennungspruefung fuer genau diesen Ordner bestanden.
 * 3. Auftragsart Audio, Video (H4b-1, Secretary antwortet sofort), PDF oder
 *    Office (H4b-2: Teile abholen und eingebettet an die Rueckruf-Route,
 *    Bilder oeffentlicher Dateien ueber `medien.bildHochladen` in die
 *    Medienablage der Web-Instanz, bei „intern“ bleiben sie im Ordner).
 * 4. Nur Transkribieren: Phasen `template` und `ingest` ausdruecklich aus.
 *    Transformation und Index brauchen Text-Routen und Einbettungen des
 *    Secretary, die noch kein Ticket annehmen (T1b).
 *
 * Bild-Auftraege (Bild-OCR, Bildanalyse) und Transformation und Index (T1b)
 * bleiben gesperrt.
 */
import 'server-only'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import type { ExternalJob } from '@/types/external-job'
import { gemerkteLibraries, stelleDatenortBereit } from './datenort-merken'
import { dateienHier, istHelferLibrary } from './helfer-ordner'

/** Auftragsarten, die das Geraet selbst ausfuehrt (H4b-1: Audio, Video; H4b-2: PDF, Office). */
export const GERAET_AUFTRAGSARTEN: ReadonlySet<string> = new Set(['audio', 'video', 'pdf', 'office'])

const IM_BROWSER = 'Bitte diesen Auftrag in der Web-Instanz im Browser starten.'

/** Neuer Auftrag, wie ihn `ExternalJobsRepository.create` bekommt. */
export type NeuerAuftrag = Pick<ExternalJob, 'jobId' | 'job_type' | 'libraryId' | 'parameters'>

interface Phasen {
  extract?: unknown
  template?: unknown
  ingest?: unknown
}

function phasenDes(job: NeuerAuftrag): Phasen {
  const p = (job.parameters as { phases?: unknown } | undefined)?.phases
  return p !== null && typeof p === 'object' ? (p as Phasen) : {}
}

/** Grund, warum die Phasen nicht auf dem Geraet gehen; `null` = nur Transkribieren. */
export function grundGegenPhasen(job: NeuerAuftrag): string | null {
  const p = phasenDes(job)
  if (p.extract === false) return 'Der Auftrag transkribiert nichts (Phase „extract“ aus).'
  const weitere: string[] = []
  if (p.template !== false) weitere.push('Transformation')
  if (p.ingest !== false) weitere.push('Index (Veröffentlichen)')
  if (weitere.length === 0) return null
  return (
    `${weitere.join(' und ')} läuft auf diesem Gerät noch nicht: Der Secretary nimmt für Text und Einbettungen noch ` +
    'kein Ticket an (T1b). Hier geht nur Transkribieren; Transformation und Index bitte danach in der ' +
    'Web-Instanz im Browser starten.'
  )
}

/** Grund gegen die Auftragsart; `null` = Audio, Video, PDF oder Office. */
export function grundGegenAuftragsart(job: NeuerAuftrag): string | null {
  if (GERAET_AUFTRAGSARTEN.has(job.job_type)) return null
  return (
    `Aufträge der Art „${job.job_type}“ führt dieses Gerät noch nicht aus. Hier gehen Audio, Video, PDF und Office. ` +
    IM_BROWSER
  )
}

/**
 * Wirft mit Klartext, wenn dieses Geraet den Auftrag nicht anlegen darf;
 * kehrt still nur im erlaubten Fall zurueck (siehe Kopf der Datei).
 */
export async function pruefeAuftragAufDemGeraet(ort: WebInstanzOrt, job: NeuerAuftrag): Promise<void> {
  const vorne = `Neuer Auftrag für die Library ${ort.libraryId} an der Web-Instanz ${ort.adresse}`
  await stelleDatenortBereit()
  const stand = await gemerkteLibraries()
  const library = stand?.adresse === ort.adresse ? stand.libraries.find((l) => l.id === ort.libraryId) : undefined
  if (!library) throw new Error(`${vorne}: Diese App kennt die Library aus keiner Verbindung. ${IM_BROWSER}`)
  if (library.rolle !== 'owner' && library.rolle !== 'co-creator') {
    throw new Error(`${vorne}: Neue Aufträge dürfen Besitzerin und Co-Creators anlegen; du liest diese Library nur.`)
  }
  if (!istHelferLibrary(library.steckbrief)) {
    throw new Error(
      `${vorne}: Die Dateien dieser Library liegen im Speicher der Web-Instanz, nicht bei den Helfern; dort führt ` +
        `die Web-Instanz ihre Aufträge selbst aus. ${IM_BROWSER}`,
    )
  }
  if (!dateienHier(library)) {
    throw new Error(
      `${vorne}: Die Dateien sind auf diesem Rechner nicht frei (kein Ordner gewählt oder die Kennungsprüfung ist ` +
        'nicht bestanden). Bitte unter Einstellungen → Verbindung den Ordner wählen und die Library neu öffnen.',
    )
  }
  const gegenArt = grundGegenAuftragsart(job)
  if (gegenArt) throw new Error(`${vorne}: ${gegenArt}`)
  const gegenPhasen = grundGegenPhasen(job)
  if (gegenPhasen) throw new Error(`${vorne}: ${gegenPhasen}`)
}
