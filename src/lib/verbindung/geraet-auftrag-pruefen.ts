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
 * Wellen H4b-1 bis H4b-4: Erlaubt ist genau ein Fall, alles andere wirft
 * laut mit dem Grund:
 *
 * 1. Die Library ist aus der Verbindung dieses Geraets bekannt und die
 *    Person ist dort Besitzerin oder Co-Creator (Mitgestalten; die
 *    Web-Instanz prueft es beim Ticket noch einmal).
 * 2. Ihre Dateien liegen bei den Helfern, der Ordner dieses Rechners ist
 *    gewaehlt und die Kennungspruefung fuer genau diesen Ordner bestanden.
 * 3. Auftragsart Audio, Video (H4b-1), PDF oder Office (H4b-2: Teile abholen
 *    und eingebettet an die Rueckruf-Route, Bilder oeffentlicher Dateien
 *    ueber `medien.bildHochladen` in die Medienablage der Web-Instanz, bei
 *    „intern“ bleiben sie im Ordner).
 * 4. Phasen: Transkribieren, Transformation (Vorlage, H4b-3: Secretary
 *    `/api/transformer/template` mit Ticket, seit T1b) und Index (H4b-4,
 *    E17 a: Einbettungen per Ticket `/api/rag/embed-text` seit T1c,
 *    Abschnitte und Vektoren ueber die Leitung in den Index der Web-Instanz),
 *    in jeder Kombination, die etwas tut.
 * 5. Kein erzeugtes Cover-Bild (`generateCoverImage`): `/api/text2image/*`
 *    nimmt kein Ticket an.
 *
 * Bild-Auftraege (Bild-OCR, Bildanalyse) bleiben gesperrt.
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

/** Grund, warum die Phasen nicht auf dem Geraet gehen; `null` = mindestens eine Phase laeuft. */
export function grundGegenPhasen(job: NeuerAuftrag): string | null {
  const p = phasenDes(job)
  if (p.extract === false && p.template === false && p.ingest === false) {
    return 'Der Auftrag tut nichts (Transkribieren, Transformation und Index aus).'
  }
  return null
}

/** Grund gegen ein erzeugtes Cover-Bild; `null` = keins verlangt. */
export function grundGegenCoverBild(job: NeuerAuftrag): string | null {
  if ((job.parameters as { generateCoverImage?: unknown } | undefined)?.generateCoverImage !== true) return null
  return (
    'Ein Cover-Bild erzeugt dieses Gerät nicht: Die Bilderzeugung des Secretary nimmt kein Ticket an. Bitte ohne ' +
    '„Cover-Bild erzeugen“ starten oder in der Web-Instanz im Browser.'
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
  const gegenCover = grundGegenCoverBild(job)
  if (gegenCover) throw new Error(`${vorne}: ${gegenCover}`)
}
