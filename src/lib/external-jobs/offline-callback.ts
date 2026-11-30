/**
 * @fileoverview Offline-Modus Callback-Integration
 *
 * @description
 * Im Offline-Modus (Electron) kann der Secretary Service die App nicht per Webhook
 * erreichen. Stattdessen werden die Ergebnisse (sync oder via SSE) direkt empfangen
 * und über einen internen HTTP-POST an die eigene Callback-Route weitergeleitet.
 * Dadurch wird die gesamte existierende Callback-Logik (Template, Ingest etc.)
 * wiederverwendet, ohne sie extrahieren zu müssen.
 *
 * @module external-jobs
 */

import { getSelfBaseUrl } from '@/lib/env'
import { FileLogger } from '@/lib/debug/logger'

/**
 * Normalisiert eine synchrone Secretary-Response (Audio/Video/Transformer)
 * in das Format, das die Callback-Route erwartet.
 *
 * Secretary synchrone Response:
 *   { status: "success", data: { transcription: {...}, result: {...} } }
 *
 * Callback-Route erwartet:
 *   { phase: "completed", data: { extracted_text: "...", transcription: {...} } }
 */
/**
 * Reicht den Block `usage` des Secretary (Welle K3) an den Rueckruf-Body weiter.
 * Ohne ihn ginge der Verbrauch der Extraktion im Offline-Modus verloren (Welle K4).
 */
function mitUsage(body: Record<string, unknown>, quelle: Record<string, unknown>): Record<string, unknown> {
  return quelle.usage === undefined || quelle.usage === null ? body : { ...body, usage: quelle.usage }
}

export function mapSyncResponseToCallbackBody(
  secretaryResponse: Record<string, unknown>,
  jobType: string
): Record<string, unknown> {
  return mitUsage(mapSyncDaten(secretaryResponse, jobType), secretaryResponse)
}

function mapSyncDaten(
  secretaryResponse: Record<string, unknown>,
  jobType: string
): Record<string, unknown> {
  const respData = (secretaryResponse.data ?? secretaryResponse) as Record<string, unknown>

  // Audio/Video: Secretary liefert transcription.text und/oder result
  if (jobType === 'audio' || jobType === 'video') {
    const transcription = respData.transcription as Record<string, unknown> | undefined
    const result = respData.result as Record<string, unknown> | undefined
    const extractedText = typeof respData.extracted_text === 'string'
      ? respData.extracted_text
      : (typeof transcription?.text === 'string' ? transcription.text : '')

    return {
      phase: 'completed',
      data: {
        extracted_text: extractedText,
        transcription: transcription ?? undefined,
        result: result ?? undefined,
        metadata: respData.metadata ?? undefined,
        // P3a: Sprecher-Segmente und -Liste (process-diarized) muessen die
        // Callback-Route erreichen, sonst gingen die Praefixe im Offline-Modus verloren.
        segments: respData.segments ?? undefined,
        speakers: respData.speakers ?? undefined,
      },
    }
  }

  // Transformer: Secretary liefert result als transformierten Text
  if (jobType === 'transformer' || jobType === 'text') {
    return {
      phase: 'completed',
      data: {
        extracted_text: typeof respData.result === 'string'
          ? respData.result
          : (typeof respData.extracted_text === 'string' ? respData.extracted_text : ''),
        result: respData.result,
        metadata: respData.metadata ?? undefined,
      },
    }
  }

  // Fallback: Daten unverändert weiterleiten
  return {
    phase: 'completed',
    data: respData,
  }
}

/**
 * Wraps SSE-Completed-Daten in das Callback-Format.
 *
 * Der Secretary Service liefert SSE-Daten in zwei möglichen Formaten:
 *
 * 1. Flach (identisch mit Webhook, z.B. PDF nach Update):
 *    { extracted_text: "...", metadata: {...}, pages_archive_url: "..." }
 *
 * 2. Gewrappt (z.B. Office-Jobs):
 *    { status: "success", request: {...}, process: {...}, error: null,
 *      data: { extracted_text: "...", metadata: {...} } }
 *
 * Die Funktion erkennt automatisch, ob die Daten gewrappt sind, und
 * entpackt sie bei Bedarf, damit die Callback-Route immer das flache
 * Format erhält: { phase: "completed", data: { extracted_text, ... } }
 */
export function mapSSEResultToCallbackBody(
  sseResults: Record<string, unknown>,
  _jobType: string
): Record<string, unknown> {
  // Prüfen ob die Daten gewrappt sind: kein extracted_text auf Top-Level,
  // aber ein verschachteltes data-Objekt vorhanden
  const hasDirectExtractedText = 'extracted_text' in sseResults
  const hasNestedData = typeof sseResults.data === 'object' && sseResults.data !== null && !Array.isArray(sseResults.data)
  const innerData = hasNestedData ? sseResults.data as Record<string, unknown> : null
  const hasWrappedExtractedText = innerData && 'extracted_text' in innerData

  // Gewrappte Daten entpacken (z.B. Office-Jobs mit { status, data: { extracted_text } })
  const effectiveData = (!hasDirectExtractedText && hasWrappedExtractedText && innerData)
    ? innerData
    : sseResults

  FileLogger.info('offline-callback', 'SSE→Callback Mapping', {
    sseResultKeys: Object.keys(sseResults),
    unwrapped: effectiveData !== sseResults,
    effectiveDataKeys: Object.keys(effectiveData),
    hasExtractedText: 'extracted_text' in effectiveData,
    extractedTextLength: typeof effectiveData.extracted_text === 'string' ? effectiveData.extracted_text.length : 0,
    hasPagesArchiveUrl: !!effectiveData.pages_archive_url,
    hasMistralOcrRawUrl: !!effectiveData.mistral_ocr_raw_url,
  })

  return mitUsage({
    phase: 'completed',
    data: effectiveData,
  }, sseResults)
}

/**
 * Leitet das Ergebnis an die eigene Callback-Route weiter (Self-POST).
 * Nutzt den internen Token-Bypass, um die Callback-Authentifizierung zu umgehen.
 *
 * @param jobId ID des externen Jobs
 * @param callbackBody Normalisierter Callback-Body
 */
export async function postToSelfCallback(
  jobId: string,
  callbackBody: Record<string, unknown>
): Promise<{ ok: boolean; status: number; body?: unknown }> {
  const selfBase = getSelfBaseUrl()
  const callbackUrl = `${selfBase.replace(/\/$/, '')}/api/external/jobs/${jobId}`
  const internalToken = process.env.INTERNAL_TEST_TOKEN || ''

  if (!internalToken) {
    throw new Error('INTERNAL_TEST_TOKEN fehlt – wird für Offline-Callback benötigt')
  }

  const cbData = callbackBody.data as Record<string, unknown> | undefined
  FileLogger.info('offline-callback', 'Self-POST an Callback-Route', {
    jobId,
    callbackUrl,
    phase: callbackBody.phase,
    dataKeys: cbData ? Object.keys(cbData) : [],
    extractedTextLength: typeof cbData?.extracted_text === 'string' ? cbData.extracted_text.length : 0,
    hasMistralOcrRawUrl: !!cbData?.mistral_ocr_raw_url,
    hasPagesArchiveUrl: !!cbData?.pages_archive_url,
    hasImagesArchiveUrl: !!cbData?.images_archive_url,
    bodyJsonSize: JSON.stringify(callbackBody).length,
  })

  const resp = await fetch(callbackUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Internal-Token': internalToken,
    },
    body: JSON.stringify(callbackBody),
  })

  const body = await resp.json().catch(() => null)

  if (!resp.ok) {
    FileLogger.error('offline-callback', 'Self-POST fehlgeschlagen', {
      jobId,
      status: resp.status,
      body,
    })
  }

  return { ok: resp.ok, status: resp.status, body }
}
