/**
 * @fileoverview Secretary-Request fuer Audio-Jobs (aus secretary-request.ts
 * ausgegliedert, P3a).
 *
 * @description
 * Ein Endpunkt: `/audio/process`, mit `prompt`, `keywords` und `languages`.
 * Den zweiten Weg mit Sprecher-Erkennung beim Anbieter gibt es nicht mehr
 * (Secretary-Route entfernt, 30.11.2026); Sprecher ordnet der Assistent im
 * Reiter „Korrektur" zu.
 *
 * `languages` (moegliche Sprachen der Aufnahme) geht als JSON-Liste mit; ohne
 * sie entscheidet das Modell je Stueck selbst und uebersetzt gemischte Rede
 * (Prueffall 09.10.2026).
 *
 * Template gehoert zur Transformations-Phase, nie in diesen Request
 * (siehe Begruendung in secretary-request.ts, Job ae632f5c 2026-04-30).
 *
 * @module external-jobs
 */

import type { ExternalJob } from '@/types/external-job'
import { FileLogger } from '@/lib/debug/logger'
import type { AudioJobContext } from './audio-context'

export interface AudioRequestArgs {
  job: ExternalJob
  file: File
  callbackUrl: string
  secret: string
  offline: boolean
  normalizedBaseUrl: string
  /** Aufgeloester Kontext (resolveAudioJobContext); fehlt er, geht nur Datei + Sprachen. */
  audioContext: AudioJobContext | undefined
}

export const AUDIO_ENDPOINT_NORMAL = '/audio/process'

function endpointFor(normalizedBaseUrl: string, path: string): string {
  return normalizedBaseUrl.endsWith('/api') ? `${normalizedBaseUrl}${path}` : `${normalizedBaseUrl}/api${path}`
}

export function buildAudioSecretaryRequest(args: AudioRequestArgs): { url: string; formData: FormData } {
  const { job, file, callbackUrl, secret, offline, normalizedBaseUrl, audioContext } = args
  const opts = (job.correlation?.options || {}) as Record<string, unknown>

  const targetLanguage = typeof opts['targetLanguage'] === 'string' ? String(opts['targetLanguage']) : 'de'
  const sourceLanguage = typeof opts['sourceLanguage'] === 'string' ? String(opts['sourceLanguage']) : 'auto'
  // Default: false – gecachte Fehler-Ergebnisse duerfen nicht stillschweigend wiederverwendet werden
  const useCache = typeof opts['useCache'] === 'boolean' ? opts['useCache'] : false

  const url = endpointFor(normalizedBaseUrl, AUDIO_ENDPOINT_NORMAL)

  const formData = new FormData()
  formData.append('file', file)
  formData.append('target_language', targetLanguage)
  // Das Transkript bildet das Original ab — Uebersetzen gehoert zur Transformation
  // (Owner 10.10.2026). Der Secretary wertet das Feld ab Auftrag F aus; bis dahin
  // schuetzt nur `languages` gemischte Stuecke vor der Uebersetzung.
  formData.append('translate', 'false')
  formData.append('source_language', sourceLanguage)
  // Secretary uses `useCache` (see existing Next proxy routes)
  formData.append('useCache', String(useCache))

  const prompt = audioContext?.prompt
  const keywords = audioContext?.keywords ?? []
  const languages = audioContext?.languages ?? []
  const hasContext = Boolean(prompt) || keywords.length > 0 || languages.length > 0
  let contextSent = false
  if (!audioContext) {
    FileLogger.warn('secretary-request', 'Audio ohne aufgeloesten Kontext — nur Datei und Sprachen gehen an den Secretary', {
      jobId: job.jobId,
    })
  } else {
    if (prompt) formData.append('prompt', prompt)
    // JSON-Liste statt Kommaliste: Namen mit Komma bleiben ein Begriff.
    if (keywords.length > 0) formData.append('keywords', JSON.stringify(keywords))
    if (languages.length > 0) formData.append('languages', JSON.stringify(languages))
    contextSent = hasContext
  }

  // Im Offline-Modus (Electron): callback_url weglassen → Secretary antwortet synchron
  if (!offline) {
    formData.append('callback_url', callbackUrl)
    formData.append('callback_token', secret)
  }

  FileLogger.info('secretary-request', 'Audio FormData erstellt', {
    jobId: job.jobId,
    url,
    fileName: file.name,
    fileSize: file.size,
    targetLanguage,
    sourceLanguage,
    useCache: String(useCache),
    contextSent,
    keywordCount: keywords.length,
    languages,
    languagesSource: audioContext?.languagesSource ?? 'unresolved',
    callbackUrl: offline ? '(offline-mode)' : callbackUrl,
  })

  return { url, formData }
}
