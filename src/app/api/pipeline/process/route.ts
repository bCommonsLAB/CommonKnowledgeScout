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
import { createJobForItem } from '@/lib/pipeline/pipeline-auftrag'
import type { PipelineRequest, PipelineResponse, PipelineItem } from '@/lib/pipeline/pipeline-config'
import { FileLogger } from '@/lib/debug/logger'
import { readAudioContextOptions } from '@/lib/external-jobs/audio-context'
import { FreigabeFehler } from '@/lib/freigabe/freigabe'
import { freigabenFuerStart } from '@/lib/freigabe/freigabe-start'
import { mitgestaltenRechtAntwort } from '@/lib/library-access/mitgestalten-recht'

// =============================================================================
// HILFSFUNKTIONEN
// =============================================================================

// Auftragsbauer je Datei: src/lib/pipeline/pipeline-auftrag.ts (Welle H6c, auch fuer die Bruecke).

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
    const verweigert = await mitgestaltenRechtAntwort(userEmail, libraryId, 'Verarbeitungen starten')
    if (verweigert) return verweigert
    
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
    // bestehender Twin, „intern" erst ab F3) — nicht nur in der Oberflaeche.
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
