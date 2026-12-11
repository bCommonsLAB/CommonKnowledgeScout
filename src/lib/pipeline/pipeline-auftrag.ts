/**
 * @fileoverview Auftrag fuer EINE Datei der Pipeline anlegen (aus `api/pipeline/process` gezogen, Welle H6c).
 *
 * Derselbe Bauer fuer den Dialog der App (Route `/api/pipeline/process`) und
 * fuer `transformation_starten` auf einem Geraet (Buero-Library, H6c): Kein
 * zweiter Weg zum Auftrag. Unveraendert aus der Route uebernommen; das
 * Anlegen geht ueber `ExternalJobsRepository.create`, auf dem Geraet also
 * durch `pruefeAuftragAufDemGeraet` (H4b).
 *
 * @module pipeline
 */

import crypto from 'crypto'
import type { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { FileLogger } from '@/lib/debug/logger'
import { getMediaKind, mediaKindToJobType, isPipelineSupported } from '@/lib/media-types'
import type { MediaKind, JobType } from '@/lib/media-types'
import type { PipelineRequest, PipelineItem } from '@/lib/pipeline/pipeline-config'
import type { ExternalJob } from '@/types/external-job'
import type { Freigabe } from '@/lib/freigabe/freigabe'
import { getExtractStepName, getMimeTypeForMediaKind } from './pipeline-auftrag-hilfen'

/**
 * Erstellt ein StorageItem-ähnliches Objekt für getMediaKind
 */
function createStorageItemForMediaKind(item: PipelineItem): { metadata: { name: string; mimeType: string } } {
  return {
    metadata: {
      name: item.name,
      mimeType: item.mimeType || '',
    },
  }
}

/**
 * Bestimmt den MediaKind für ein PipelineItem
 */
export function getItemMediaKind(item: PipelineItem): MediaKind {
  const storageItem = createStorageItemForMediaKind(item)
  return getMediaKind(storageItem as Parameters<typeof getMediaKind>[0])
}

/**
 * Erstellt einen Job für ein einzelnes Item
 */
export async function createJobForItem(args: {
  item: PipelineItem
  libraryId: string
  userEmail: string
  request: PipelineRequest
  repo: ExternalJobsRepository
  batchId?: string
  /** P3a: typgepruefte Audio-Kontext-Optionen (nur fuer Audio-Quellen am Job abgelegt). */
  audioContextOptions: Record<string, unknown>
  /** E16/F1: vom Server entschiedene Freigabe der Datei (`freigabenFuerStart`). */
  freigabe: Freigabe
}): Promise<{ jobId: string; mediaKind: MediaKind; jobType: JobType } | { error: string }> {
  const { item, libraryId, userEmail, request, repo, batchId, audioContextOptions, freigabe } = args
  const { config } = request
  
  // Medientyp erkennen
  const mediaKind = getItemMediaKind(item)
  
  // Prüfen ob Medientyp unterstützt wird
  if (!isPipelineSupported(mediaKind)) {
    return { error: `Medientyp '${mediaKind}' wird nicht unterstützt` }
  }
  
  const jobType = mediaKindToJobType(mediaKind)
  const jobId = crypto.randomUUID()
  const jobSecret = crypto.randomBytes(24).toString('base64url')
  const jobSecretHash = repo.hashSecret(jobSecret)
  
  // Policies anpassen: Bei Markdown und Bildern ist Extract immer 'ignore'
  // (Bilder werden direkt vom Image-Analyzer transformiert, ohne Transkription)
  const skipExtract = mediaKind === 'markdown' || mediaKind === 'image'
  const finalPolicies = {
    ...config.policies,
    extract: skipExtract ? 'ignore' as const : config.policies.extract,
  }
  
  // Correlation erstellen
  const correlation: ExternalJob['correlation'] = {
    jobId,
    libraryId,
    source: {
      mediaType: mediaKind,
      mimeType: item.mimeType || getMimeTypeForMediaKind(mediaKind),
      name: item.name,
      itemId: item.fileId,
      parentId: item.parentId,
    },
    options: {
      targetLanguage: config.targetLanguage,
      // Quellsprache für Transkription (Whisper) – nur setzen wenn explizit angegeben
      ...(config.sourceLanguage ? { sourceLanguage: config.sourceLanguage } : {}),
      // Audio-Kontext (P3a): Thema, Begriffe, Sprachen — nur, was der
      // Client explizit gesetzt hat; der Rest entscheidet `resolveAudioJobContext`.
      ...(mediaKind === 'audio' ? audioContextOptions : {}),
      // Office-spezifische Optionen (Secretary /api/office/process)
      ...((mediaKind === 'docx' || mediaKind === 'xlsx' || mediaKind === 'pptx') ? {
        useCache: request.useCache ?? true,
        includeImages: true,
        includePreviews: true,
      } : {}),
    },
    batchId,
    batchName: request.batchName,
  }
  
  // Job erstellen
  // Steps basierend auf Medientyp festlegen
  const extractStepName = getExtractStepName(jobType)
  
  try {
    await repo.create({
      jobId,
      jobSecretHash,
      job_type: jobType,
      operation: 'extract',
      worker: 'secretary',
      status: 'queued',
      libraryId,
      userEmail,
      correlation,
      createdAt: new Date(),
      updatedAt: new Date(),
      steps: [
        { name: extractStepName, status: 'pending' },
        { name: 'transform_template', status: 'pending' },
        { name: 'ingest_rag', status: 'pending' },
      ],
      parameters: {
        targetLanguage: config.targetLanguage,
        // Quellsprache für Transkription (Whisper) – nur speichern wenn explizit angegeben
        ...(config.sourceLanguage ? { sourceLanguage: config.sourceLanguage } : {}),
        ...(config.templateName ? { template: config.templateName } : {}),
        phases: {
          extract: !skipExtract && config.phases.extract,
          template: config.phases.template,
          ingest: config.phases.ingest,
        },
        policies: finalPolicies,
        // E16/F1: Freigabe der Datei; der Schreibstempel traegt sie ins Frontmatter der Twins.
        freigabe,
        generateCoverImage: config.generateCoverImage,
        coverImagePrompt: config.coverImagePrompt,
        // Korrekturhinweis: auch leeren String übernehmen (explizites Löschen durch User)
        ...(typeof config.customHint === 'string' ? { customHint: config.customHint } : {}),
        // LLM-Modell für Template-Transformation
        ...(config.llmModel ? { llmModel: config.llmModel } : {}),
        // Idee-F-Optionen (P6): nur explizite Booleans durchreichen; fehlt der
        // Wert, entscheidet die Library-Voreinstellung bzw. die Vorlage bleibt unveraendert.
        ...(typeof config.slidesAsTable === 'boolean' ? { slidesAsTable: config.slidesAsTable } : {}),
        ...(typeof config.appendixInSearch === 'boolean' ? { appendixInSearch: config.appendixInSearch } : {}),
        // PDF-spezifische Optionen.
        // Hard-Rename: getrennte Flags fuer Preview (~360 px) und HighRes (200 DPI).
        ...(mediaKind === 'pdf' ? {
          extractionMethod: request.extractionMethod || 'mistral_ocr',
          includeOcrImages: request.includeOcrImages ?? true,
          includePreviewPages: request.includePreviewPages ?? true,
          includeHighResPages: request.includeHighResPages ?? true,
          useCache: request.useCache ?? true,
        } : {}),
        // Office-spezifische Optionen (useCache für Secretary)
        ...((mediaKind === 'docx' || mediaKind === 'xlsx' || mediaKind === 'pptx') ? {
          useCache: request.useCache ?? true,
        } : {}),
      },
    } as unknown as Parameters<ExternalJobsRepository['create']>[0])
    
    return { jobId, mediaKind, jobType }
  } catch (error) {
    FileLogger.error('pipeline/process', 'Fehler beim Erstellen des Jobs', {
      error: error instanceof Error ? error.message : String(error),
      item,
    })
    return { error: error instanceof Error ? error.message : 'Unbekannter Fehler' }
  }
}
