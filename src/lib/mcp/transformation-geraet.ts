/**
 * @fileoverview `transformation_starten` auf einem Geraet (Welle H6c).
 *
 * Bei einer Buero-Library laeuft das Werkzeug ueber die Weiche auf dem Geraet,
 * und `ausfuehrungsOrt` sagt dort „geraet“. Dann legt es den Auftrag mit
 * DEMSELBEN Bauer an wie der Transformations-Dialog der App
 * (`src/lib/pipeline/pipeline-auftrag.ts`): Auftragsart der Quelle (Audio,
 * Video, PDF, Office), nur Phase Transformation (Vorlage), optional Index.
 * So nimmt ihn das Geraet nach H4b-3 an und ruft den Secretary mit dem Ticket
 * der Web-Instanz. Den Text-Auftrag (`text`, Text-Feed) der Web-Instanz nimmt
 * das Geraet nicht an; er bleibt dort.
 *
 * Kein stilles Ausweichen:
 * - Markdown und Sammeldateien (Auftragsart `text`) → Fehler mit Klartext.
 * - Kein Transkript am Twin → Fehler, wie an der Web-Instanz.
 * - Cover-Bild, Bild-Quellen und alles, was das Geraet sonst nicht ausfuehrt,
 *   lehnt `pruefeAuftragAufDemGeraet` beim Anlegen laut ab.
 */
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { transformParameter, type TransformOptionen } from '@/lib/external-jobs/transform-optionen'
import type { Freigabe } from '@/lib/freigabe/freigabe'
import { createJobForItem } from '@/lib/pipeline/pipeline-auftrag'
import type { PipelineRequest } from '@/lib/pipeline/pipeline-config'
import { readTranscriptRecord, type ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import type { ResolvedSource } from './tools-erschliessen-shared'
import { istMarkdownQuelle } from './transformation-markdown'

export interface TransformationAufDemGeraet {
  libraryId: string
  userEmail: string
  source: ResolvedSource
  template: string
  llmModel?: string
  zielsprache?: string
  optionen?: TransformOptionen
  ingest: boolean
  freigabe: Freigabe
  /** Entschieden in `transformation-erzwingen.ts`: Template-Gate uebergehen. */
  erzwingen: boolean
  doc: ShadowTwinDocument | null
}

/** Die Pipeline-Konfiguration eines Transformations-Laufs (wie der Dialog „nur Transformation“). */
export function transformationsKonfiguration(a: TransformationAufDemGeraet): PipelineRequest['config'] {
  return {
    phases: { extract: false, template: true, ingest: a.ingest },
    policies: { extract: 'ignore', metadata: a.erzwingen ? 'force' : 'do', ingest: a.ingest ? 'do' : 'ignore' },
    templateName: a.template,
    targetLanguage: a.zielsprache ?? 'de',
    ...(a.llmModel ? { llmModel: a.llmModel } : {}),
    ...transformParameter(a.optionen),
  }
}

export async function starteTransformationAufDemGeraet(a: TransformationAufDemGeraet): Promise<{ jobId: string }> {
  if (istMarkdownQuelle(a.source.name)) {
    throw new Error(
      `"${a.source.name}" ist Markdown bzw. eine Sammeldatei: Solche Transformationen (Auftragsart text) führt das Gerät ` +
        'noch nicht aus. Bitte in der Web-Instanz im Browser oder nach einer Folgewelle.',
    )
  }
  if (!readTranscriptRecord(a.doc)?.markdown?.trim()) {
    throw new Error(`Kein Transkript fuer "${a.source.name}" — zuerst quelle_erschliessen (oder Pipeline im KS-UI)`)
  }
  const r = await createJobForItem({
    item: { fileId: a.source.itemId, parentId: a.source.parentId, name: a.source.name, ...(a.source.mimeType ? { mimeType: a.source.mimeType } : {}) },
    libraryId: a.libraryId,
    userEmail: a.userEmail,
    request: { libraryId: a.libraryId, config: transformationsKonfiguration(a) },
    repo: new ExternalJobsRepository(),
    audioContextOptions: {},
    freigabe: a.freigabe,
  })
  if ('error' in r) throw new Error(r.error)
  return { jobId: r.jobId }
}
