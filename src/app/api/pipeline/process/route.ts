/**
 * @fileoverview Unified Pipeline Endpoint - Single Entry Point for All Media Processing
 * 
 * @description
 * Zentraler Endpoint für die Verarbeitung aller Medientypen (PDF, Audio, Video, Markdown).
 * Unterstützt sowohl Einzel- als auch Batch-Verarbeitung.
 * 
 * Ersetzt/vereinheitlicht:
 * - /api/secretary/process-pdf
 * - /api/secretary/process-audio/job
 * - /api/secretary/process-video/job
 * - /api/secretary/process-text/job
 * - /api/secretary/process-pdf/batch
 * 
 * @module pipeline
 */

import { NextRequest, NextResponse } from 'next/server'
import { getAuth, currentUser } from '@/lib/auth/server'
import crypto from 'crypto'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { ExternalJobsWorker } from '@/lib/external-jobs-worker'
import { getJobEventBus } from '@/lib/events/job-event-bus'
import { LibraryService } from '@/lib/services/library-service'
import { getMediaKind, mediaKindToJobType, isPipelineSupported } from '@/lib/media-types'
import type { MediaKind, JobType } from '@/lib/media-types'
import type { PipelineRequest, PipelineResponse, PipelineItem } from '@/lib/pipeline/pipeline-config'
import type { ExternalJob } from '@/types/external-job'
import { FileLogger } from '@/lib/debug/logger'
import { readAudioContextOptions } from '@/lib/external-jobs/audio-context'
import { FreigabeFehler, type Freigabe } from '@/lib/freigabe/freigabe'
import { freigabenFuerStart } from '@/lib/freigabe/freigabe-start'

// =============================================================================
// HILFSFUNKTIONEN
// =============================================================================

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
function getItemMediaKind(item: PipelineItem): MediaKind {
  const storageItem = createStorageItemForMediaKind(item)
  return getMediaKind(storageItem as Parameters<typeof getMediaKind>[0])
}

/**
 * Erstellt einen Job für ein einzelnes Item
 */
async function createJobForItem(args: {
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

/**
 * Gibt den korrekten Extract-Step-Namen für einen JobType zurück
 */
function getExtractStepName(jobType: JobType): 'extract_pdf' | 'extract_audio' | 'extract_video' | 'extract_office' | 'extract_image' {
  switch (jobType) {
    case 'audio':
      return 'extract_audio'
    case 'video':
      return 'extract_video'
    case 'office':
      return 'extract_office'
    case 'image':
      return 'extract_image'
    default:
      return 'extract_pdf'
  }
}

/**
 * Gibt einen Standard-MIME-Type für einen MediaKind zurück
 */
function getMimeTypeForMediaKind(kind: MediaKind): string {
  switch (kind) {
    case 'pdf':
      return 'application/pdf'
    case 'audio':
      return 'audio/*'
    case 'video':
      return 'video/*'
    case 'image':
      return 'image/*'
    case 'markdown':
      return 'text/markdown'
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    case 'pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    default:
      return 'application/octet-stream'
  }
}

// =============================================================================
// ROUTE HANDLER
// =============================================================================

export async function POST(request: NextRequest) {
  try {
    // Authentifizierung
    const { userId } = getAuth(request)
    if (!userId) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }
    
    const user = await currentUser()
    const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''
    if (!userEmail) {
      return NextResponse.json({ error: 'Benutzer-E-Mail nicht verfügbar' }, { status: 403 })
    }
    
    // Request-Body parsen
    const body = await request.json().catch(() => null) as PipelineRequest | null
    if (!body) {
      return NextResponse.json({ error: 'Ungültiger Request-Body' }, { status: 400 })
    }
    
    const { libraryId, item, items, config } = body
    
    // Validierung
    if (!libraryId) {
      return NextResponse.json({ error: 'libraryId erforderlich' }, { status: 400 })
    }
    
    if (!config) {
      return NextResponse.json({ error: 'config erforderlich' }, { status: 400 })
    }
    
    if (!item && (!items || items.length === 0)) {
      return NextResponse.json({ error: 'item oder items erforderlich' }, { status: 400 })
    }

    // P3a: Audio-Kontext typgeprueft lesen — falsche Typen sind ein Client-Fehler (400).
    const audioContextResult = readAudioContextOptions(config)
    if ('error' in audioContextResult) {
      return NextResponse.json({ error: audioContextResult.error }, { status: 400 })
    }
    
    // Library prüfen
    const lib = await LibraryService.getInstance().getLibrary(userEmail, libraryId).catch(() => undefined)
    if (!lib) {
      return NextResponse.json({ error: 'Library nicht gefunden' }, { status: 404 })
    }
    
    // Repository erstellen
    const repo = new ExternalJobsRepository()
    
    // Items sammeln (Einzel- oder Batch-Modus)
    const itemsToProcess: PipelineItem[] = item ? [item] : (items || [])
    
    // Batch-ID generieren wenn Batch-Modus
    const batchId = itemsToProcess.length > 1 ? crypto.randomUUID() : undefined

    // E16/F1: Freigabe je Datei auf dem Server pruefen (Mindest-Freigabe,
    // bestehender Twin, „intern" erst ab F2) — nicht nur in der Oberflaeche.
    let freigaben: Awaited<ReturnType<typeof freigabenFuerStart>>
    try {
      freigaben = await freigabenFuerStart({
        libraryId,
        libraryConfig: lib.config,
        angefragt: config.freigabe,
        sourceIds: itemsToProcess.map((i) => i.fileId),
      })
    } catch (err) {
      if (err instanceof FreigabeFehler) return NextResponse.json({ error: err.message }, { status: 400 })
      throw err
    }
    
    // Jobs erstellen
    const response: PipelineResponse = {
      jobs: [],
      successCount: 0,
      failures: [],
      failureCount: 0,
      batchId,
    }
    
    for (const pipelineItem of itemsToProcess) {
      const freigabeEntscheid = freigaben.get(pipelineItem.fileId)
      if (!freigabeEntscheid || !freigabeEntscheid.ok) {
        response.failures.push({
          fileId: pipelineItem.fileId,
          fileName: pipelineItem.name,
          error: freigabeEntscheid ? freigabeEntscheid.fehler : 'Freigabe nicht entschieden',
        })
        response.failureCount++
        continue
      }
      const result = await createJobForItem({
        item: pipelineItem,
        libraryId,
        userEmail,
        request: body,
        repo,
        batchId,
        audioContextOptions: audioContextResult.options,
        freigabe: freigabeEntscheid.freigabe,
      })
      
      if ('error' in result) {
        response.failures.push({
          fileId: pipelineItem.fileId,
          fileName: pipelineItem.name,
          error: result.error,
        })
        response.failureCount++
      } else {
        response.jobs.push({
          jobId: result.jobId,
          fileId: pipelineItem.fileId,
          fileName: pipelineItem.name,
          mediaKind: result.mediaKind,
          jobType: result.jobType,
        })
        response.successCount++
        
        // Event Bus benachrichtigen
        getJobEventBus().emitUpdate(userEmail, {
          type: 'job_update',
          jobId: result.jobId,
          status: 'queued',
          progress: 0,
          updatedAt: new Date().toISOString(),
          message: 'Job erstellt',
          jobType: result.jobType,
          fileName: pipelineItem.name,
          sourceItemId: pipelineItem.fileId,
          libraryId,
        })
      }
    }
    
    // Worker im Prozess anstossen (best-effort, Muster doc-similarity/recompute).
    // Frueher ein HTTP-Self-POST ohne Cookie auf /api/external/jobs/worker — der klappte nur,
    // weil die Middleware jeden POST dort anonym durchliess (Befund 18.11.2026, geschlossen).
    void ExternalJobsWorker.tickNow().catch((err) => {
      FileLogger.warn('pipeline/process', 'tickNow nach Enqueue fehlgeschlagen (Jobs bleiben queued)', {
        libraryId, batchId, error: err instanceof Error ? err.message : String(err),
      })
    })
    
    FileLogger.info('pipeline/process', 'Pipeline-Jobs erstellt', {
      libraryId,
      successCount: response.successCount,
      failureCount: response.failureCount,
      batchId,
    })
    
    return NextResponse.json(response)
    
  } catch (error) {
    FileLogger.error('pipeline/process', 'Unerwarteter Fehler', {
      error: error instanceof Error ? error.message : String(error),
    })
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    )
  }
}
