/**
 * @fileoverview Pipeline Runner - Funktionen zum Starten von Verarbeitungs-Pipelines
 * 
 * @description
 * Zentraler Einstiegspunkt für alle Pipeline-Operationen. Verwendet den
 * Unified Endpoint `/api/pipeline/process` für alle Medientypen.
 * 
 * @example
 * // Einzeldatei verarbeiten
 * const { jobId } = await runPipelineForFile({
 *   libraryId: 'xxx',
 *   sourceFile: file,
 *   parentId: 'yyy',
 *   kind: 'pdf',
 *   targetLanguage: 'de',
 *   policies: { extract: 'do', metadata: 'do', ingest: 'do' }
 * })
 * 
 * // Batch-Verarbeitung erfolgt direkt über /api/pipeline/process mit items[]
 * 
 * @module pipeline
 */

import type { StorageItem } from "@/lib/storage/types"
import { FileLogger } from "@/lib/debug/logger"
import { loadPdfDefaults } from "@/lib/pdf-defaults"
import { getEffectivePdfDefaults } from "@/atoms/pdf-defaults"
import type { TargetLanguage } from "@/lib/chat/constants"
import type { PipelinePolicies } from "@/lib/pipeline/pipeline-config"
import type { PipelineRequest, PipelineResponse, PipelineConfig } from "@/lib/pipeline/pipeline-config"
// Zentrale Medientyp-Definitionen - Re-Export für Rückwärtskompatibilität
export { type MediaKind, getMediaKind } from "@/lib/media-types"
import { type MediaKind } from "@/lib/media-types"
import type { Freigabe } from '@/lib/freigabe/freigabe'

// =============================================================================
// UNIFIED PIPELINE ENDPOINT
// =============================================================================

/**
 * Startet eine Pipeline über den Unified Endpoint
 * 
 * Dieser Endpoint unterstützt alle Medientypen (PDF, Audio, Video, Markdown)
 * und kann sowohl Einzeldateien als auch Batches verarbeiten.
 * 
 * @param args Pipeline-Konfiguration
 * @returns Job-ID und erkannter Medientyp
 */
export async function runPipelineUnified(args: {
  libraryId: string
  sourceFile: StorageItem
  parentId: string
  config: PipelineConfig
  /** PDF-spezifische Optionen */
  extractionMethod?: string
  includeOcrImages?: boolean
  /** Vorschau-Seitenrenderings (~360 px) anfordern. Default true bei mistral_ocr. */
  includePreviewPages?: boolean
  /** Hochaufloesende Seitenrenderings (200 DPI) anfordern. Default true bei mistral_ocr. */
  includeHighResPages?: boolean
  useCache?: boolean
}): Promise<{ jobId: string; mediaKind: MediaKind }> {
  const { libraryId, sourceFile, parentId, config } = args

  if (sourceFile.type !== "file") {
    throw new Error("Quelle ist keine Datei")
  }

  const request: PipelineRequest = {
    libraryId,
    item: {
      fileId: sourceFile.id,
      parentId,
      name: sourceFile.metadata.name,
      mimeType: sourceFile.metadata.mimeType,
    },
    config,
    extractionMethod: args.extractionMethod,
    includeOcrImages: args.includeOcrImages,
    includePreviewPages: args.includePreviewPages,
    includeHighResPages: args.includeHighResPages,
    useCache: args.useCache,
  }

  // DEBUG: customHint im Request prüfen (kann nach Verifizierung entfernt werden)
  console.log('[runPipelineUnified] customHint im Request:', {
    configCustomHint: config.customHint,
    hasCustomHint: !!config.customHint,
    configKeys: Object.keys(config),
  })

  const res = await fetch("/api/pipeline/process", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  })

  const json = (await res.json().catch(() => ({} as Record<string, unknown>))) as PipelineResponse
  
  if (!res.ok) {
    const errorMsg = (json as { error?: string }).error || `HTTP ${res.status}`
    throw new Error(errorMsg)
  }

  if (json.failureCount > 0 && json.failures?.length > 0) {
    throw new Error(json.failures[0].error)
  }

  if (json.successCount === 0 || !json.jobs?.length) {
    throw new Error("Keine Jobs erstellt")
  }

  return {
    jobId: json.jobs[0].jobId,
    mediaKind: json.jobs[0].mediaKind,
  }
}

// =============================================================================
// CONVENIENCE WRAPPER
// =============================================================================

/**
 * Startet eine Pipeline für eine einzelne Datei
 * 
 * Diese Funktion ist ein Wrapper um runPipelineUnified() mit einer
 * vereinfachten API, die Legacy-Parameter akzeptiert und in das
 * PipelineConfig-Format konvertiert.
 * 
 * @param args Datei und Verarbeitungsoptionen
 * @returns Job-ID des erstellten Jobs
 * @throws Error wenn die Pipeline nicht gestartet werden kann
 */
export async function runPipelineForFile(args: {
  libraryId: string
  sourceFile: StorageItem
  parentId: string
  kind: MediaKind
  targetLanguage: string
  /** Quellsprache für Transkription ('auto' = automatische Erkennung) */
  sourceLanguage?: string
  templateName?: string
  policies: PipelinePolicies
  libraryConfigChatTargetLanguage?: TargetLanguage
  libraryConfigPdfTemplate?: string
  /** Cover-Bild automatisch generieren */
  generateCoverImage?: boolean
  /** Optionaler Prompt für Cover-Bild-Generierung */
  coverImagePrompt?: string
  /** Optionaler Korrekturhinweis des Anwenders */
  customHint?: string
  /** LLM-Modell für Template-Transformation (z.B. 'google/gemini-2.5-flash') */
  llmModel?: string
  /** P6: „Slides als Tabelle fuehren" (nur wenn die Vorlage das Feld hat) */
  slidesAsTable?: boolean
  /** P6: „Anhaenge als Text in die Suche" (nur wenn Ingest aktiv) */
  appendixInSearch?: boolean
  /** P3a: Thema/Anlass fuer die Transkription (nur Audio, nur wenn Extract aktiv) */
  audioPrompt?: string
  /** P3a: Begriffe fuer diese Datei (nur Audio, nur wenn Extract aktiv) */
  audioKeywords?: string[]
  /** Sprachen der Aufnahme (nur Audio, nur wenn Extract aktiv); undefined = Library-Voreinstellung */
  audioLanguages?: string[]
  /** E16/F1: Freigabe der Datei aus dem Dialog (nur bei einer Datei ohne Twin); undefined = Server entscheidet */
  freigabe?: Freigabe
}): Promise<{ jobId: string }> {
  const { libraryId, sourceFile, parentId, kind, targetLanguage, sourceLanguage, templateName, policies, generateCoverImage, coverImagePrompt, customHint, llmModel, slidesAsTable, appendixInSearch, audioPrompt, audioKeywords, audioLanguages, freigabe } = args

  if (sourceFile.type !== "file") {
    throw new Error("Quelle ist keine Datei")
  }

  // Unified Endpoint für alle Medientypen
  // Konvertiere Legacy-Parameter in PipelineConfig-Format
  // Bei Markdown und Bildern ist Extract immer deaktiviert
  // (Bilder werden direkt vom Image-Analyzer transformiert)
  const skipExtract = kind === "markdown" || kind === "image"

  const config: PipelineConfig = {
    targetLanguage: targetLanguage as TargetLanguage,
    // Quellsprache für Transkription (Whisper) – nur setzen wenn explizit angegeben
    ...(sourceLanguage && sourceLanguage !== 'auto' ? { sourceLanguage } : {}),
    templateName,
    phases: {
      extract: !skipExtract,
      template: policies.metadata !== "ignore",
      ingest: policies.ingest !== "ignore",
    },
    policies: {
      extract: skipExtract ? "ignore" : policies.extract,
      metadata: policies.metadata,
      ingest: policies.ingest,
    },
    generateCoverImage,
    coverImagePrompt,
    // Korrekturhinweis des Anwenders
    customHint,
    // LLM-Modell für Template-Transformation
    llmModel,
    // Idee-F-Optionen (P6): nur explizit gesetzte Werte
    ...(typeof slidesAsTable === 'boolean' ? { slidesAsTable } : {}),
    ...(typeof appendixInSearch === 'boolean' ? { appendixInSearch } : {}),
    // Audio-Kontext (P3a): nur explizit gesetzte Werte, kein geratener Default
    ...(typeof audioPrompt === 'string' ? { audioPrompt } : {}),
    ...(Array.isArray(audioKeywords) ? { audioKeywords } : {}),
    ...(Array.isArray(audioLanguages) ? { audioLanguages } : {}),
    // Freigabe (E16/F1): nur, wenn der Dialog sie gewaehlt hat
    ...(freigabe !== undefined ? { freigabe } : {}),
  }

  FileLogger.info('run-pipeline', 'Pipeline starten (Unified Endpoint)', {
    libraryId,
    fileName: sourceFile.metadata.name,
    kind,
    config,
  })

  // PDF-spezifische Optionen.
  // Hard-Rename: aus dem ehemaligen Boolean includePageImages werden zwei
  // unabhaengige Flags includePreviewPages und includeHighResPages.
  let extractionMethod: string | undefined
  let includeOcrImages: boolean | undefined
  let includePreviewPages: boolean | undefined
  let includeHighResPages: boolean | undefined
  let useCache: boolean | undefined

  if (kind === "pdf") {
    const defaults = getEffectivePdfDefaults(
      libraryId,
      loadPdfDefaults(libraryId),
      {},
      args.libraryConfigChatTargetLanguage,
      args.libraryConfigPdfTemplate
    )
    extractionMethod = typeof defaults.extractionMethod === 'string' ? defaults.extractionMethod : 'mistral_ocr'
    const isMistralOcr = extractionMethod === 'mistral_ocr'
    if (isMistralOcr) {
      // Defaults bei mistral_ocr: alle drei Bild-Flags an, kann ueber UI/Atom uebersteuert werden.
      includePreviewPages = defaults.includePreviewPages !== undefined ? defaults.includePreviewPages : true
      includeHighResPages = defaults.includeHighResPages !== undefined ? defaults.includeHighResPages : true
      includeOcrImages = defaults.includeOcrImages !== undefined ? defaults.includeOcrImages : true
    }
    useCache = defaults.useCache ?? true
  }

  const result = await runPipelineUnified({
    libraryId,
    sourceFile,
    parentId,
    config,
    extractionMethod,
    includeOcrImages,
    includePreviewPages,
    includeHighResPages,
    useCache,
  })

  // Worker-Tick triggern für sofortige Verarbeitung (best-effort, kein Fehler bei Misserfolg)
  try {
    void fetch("/api/external/jobs/worker", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "tick" }),
    })
  } catch {
    // Worker-Trigger ist optional - Fehler ignorieren
  }

  return { jobId: result.jobId }
}
