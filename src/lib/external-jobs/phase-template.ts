/**
 * @fileoverview Template-Phase-Modul für Phasen-Orchestrierung
 *
 * @description
 * Konsolidiert die gesamte Template-Phase-Logik aus Callback-Route und Start-Route.
 * Führt Template-Transformation, Kapitel-Analyse, Markdown-Speicherung und Bild-Verarbeitung durch.
 *
 * @module external-jobs
 */

import type { RequestContext } from '@/types/external-jobs'
import type { PhasePoliciesOrchestratorSlice } from '@/lib/processing/phase-policy'
import type { ExternalJob } from '@/types/external-job'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { bufferLog } from '@/lib/external-jobs-log-buffer'
import { pruefeJobNichtAbgebrochen } from '@/lib/external-jobs/job-abbruch-waechter'
import { getJobEventBus } from '@/lib/events/job-event-bus'
import { preprocessorTransformTemplate } from '@/lib/external-jobs/preprocessor-transform-template'
import { decideTemplateRun } from '@/lib/external-jobs/template-decision'
import { antwortOhneEcho, runTemplateTransform } from '@/lib/external-jobs/template-run'
import { normalizeJsonStringValues } from '@/lib/markdown/frontmatter'
import { analyzeAndMergeChapters } from '@/lib/external-jobs/chapters'
import { saveMarkdown } from '@/lib/external-jobs/storage'
import { stripAllFrontmatter } from '@/lib/markdown/frontmatter'
import { parseSecretaryMarkdownStrict } from '@/lib/secretary/response-parser'
import { handleJobError } from '@/lib/external-jobs/error-handler'
import { FileLogger } from '@/lib/debug/logger'
import type { Library } from '@/types/library'
import { buildArtifactName } from '@/lib/shadow-twin/artifact-naming'
import type { ArtifactKey } from '@/lib/shadow-twin/artifact-types'
import { resolveArtifact } from '@/lib/shadow-twin/artifact-resolver'
import { buildTransformationBody } from '@/lib/external-jobs/template-body-builder'
import { getShadowTwinConfig } from '@/lib/shadow-twin/shadow-twin-config'
import { LibraryService } from '@/lib/services/library-service'
import { getMetaByFileId, getCollectionNameForLibrary } from '@/lib/repositories/vector-repo'
import { ShadowTwinService } from '@/lib/shadow-twin/store/shadow-twin-service'
import { isValidDetailViewType, validateMetadataForViewType, formatValidationWarning } from '@/lib/detail-view-types'
import { computeRatingRaw } from '@/lib/documents/rating'
import { extractForwardedTemplateSourceFrontmatter } from '@/lib/external-jobs/template-source-frontmatter'
import { fehlertextOhneStructuredData } from '@/lib/external-jobs/template-fehlertext'
import { buildDocumentSlugFallback } from '@ks/util'
import { entscheideSlug, ladeBestehendenSlug } from '@/lib/ingestion/adresse-bewahren'

// Helper extractFixedFieldsFromTemplate wurde in eigene Datei
// phase-template/extract-meta.ts ausgelagert (Modul-Split, Plan-Schritt 4
// Pilot-Welle external-jobs). Wir importieren ihn hier fuer den lokalen
// Aufruf in runTemplatePhase (Zeile 1224) und re-exportieren, damit
// bestehende Imports inkl. Char-Tests in tests/unit/external-jobs/
// unveraendert weiterlaufen.
import { extractFixedFieldsFromTemplate } from './phase-template/extract-meta'
import { dateFehlt, datumAusPfad } from './datum-aus-pfad'
import { datumAusZeitstempel } from './datum-aus-datei'
import { getMediaKind } from '@/lib/media-types'
import { jobKorrelationsHeader } from '@/lib/external-jobs/job-korrelation'
import { erfasseVerbrauchAusAntwort } from '@/lib/verbrauch/erschliessung-erfassen'
import { applySlidesOption } from '@/lib/external-jobs/template-slides-option'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { coverGesperrtProtokolliert } from '@/lib/external-jobs/cover-freigabe'
import { waehleKapitel } from '@/lib/external-jobs/kapitel-vorrang'
import { bereiteBuchAufrufVor } from '@/lib/external-jobs/buch/buch-vorbereiten'
import { pruefeKapitelEinAufruf } from '@/lib/external-jobs/buch/buch-ein-aufruf'
import { schliesseSeitenluecken } from '@/lib/external-jobs/kapitel-seitenluecken'
import { entferneTextbildAlsCover, istBildAusDemText, wendeBuchErgebnisAn } from '@/lib/external-jobs/buch/buch-ganzes'
import { istGerechnetesCover } from '@/lib/ingestion/cover-herkunft'
import type { BuchErgebnis } from '@/lib/external-jobs/buch/buch-ablauf'
import { nimmVorgelegteAntwortAn, verlangeEingangFuerMarke, type VorgelegtEingang } from '@/lib/external-jobs/vorgelegt/vorgelegt-annehmen'
import { erzeugerAus } from '@/lib/external-jobs/vorgelegt/vorgelegte-antwort'
export { extractFixedFieldsFromTemplate } from './phase-template/extract-meta'

export interface TemplatePhaseArgs {
  ctx: RequestContext
  provider: StorageProvider
  repo: ExternalJobsRepository
  extractedText: string
  bodyMetadata?: Record<string, unknown>
  policies: { metadata: 'force' | 'skip' | 'auto' | 'ignore' | 'do'; ingest?: 'force' | 'skip' | 'auto' | 'ignore' | 'do' }
  autoSkip: boolean
  imagesPhaseEnabled: boolean
  pagesArchiveData?: string
  pagesArchiveUrl?: string
  pagesArchiveFilename?: string
  imagesArchiveData?: string
  imagesArchiveFilename?: string
  imagesArchiveUrl?: string
  mistralOcrRaw?: unknown
  hasMistralOcrImages?: boolean
  mistralOcrImagesUrl?: string
  targetParentId: string
  libraryConfig?: NonNullable<Library['config']>['secretaryService']
  /** Cover-Bild automatisch generieren (Job-Parameter) */
  generateCoverImage?: boolean
  /** Optionaler Prompt für Cover-Bild-Generierung (Job-Parameter oder Library-Config) */
  coverImagePrompt?: string
  /** Optionaler Korrekturhinweis des Anwenders (wird ans LLM-Prompt angehängt und in Frontmatter gespeichert) */
  customHint?: string
  /** Vorgelegte Antwort eines Agenten (transformation_vorlegen): ersetzt den Aufruf des Secretary. */
  vorgelegt?: VorgelegtEingang
}

export interface TemplatePhaseResult {
  metadata: Record<string, unknown>
  savedItemId?: string
  status: 'completed' | 'failed' | 'skipped'
  skipped: boolean
  errorMessage?: string
}

/**
 * Führt die Template-Phase aus: Transformation, Kapitel-Analyse, Speicherung, Bild-Verarbeitung.
 *
 * @param args Template-Phase-Argumente
 * @returns Template-Phase-Ergebnis
 */
export async function runTemplatePhase(args: TemplatePhaseArgs): Promise<TemplatePhaseResult> {
  const {
    ctx,
    provider,
    repo,
    extractedText,
    bodyMetadata,
    policies,
    autoSkip,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    imagesPhaseEnabled: _imagesPhaseEnabled,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    pagesArchiveData: _pagesArchiveData,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    pagesArchiveUrl: _pagesArchiveUrl,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    pagesArchiveFilename: _pagesArchiveFilename,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    imagesArchiveData: _imagesArchiveData,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    imagesArchiveFilename: _imagesArchiveFilename,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    imagesArchiveUrl: _imagesArchiveUrl,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    mistralOcrRaw: _mistralOcrRaw,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    hasMistralOcrImages: _hasMistralOcrImages,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    mistralOcrImagesUrl: _mistralOcrImagesUrl,
    targetParentId,
    // libraryConfig wird derzeit nicht verwendet
  } = args

  const { jobId, job } = ctx
  const { getShadowTwinMode } = await import('@/lib/shadow-twin/mode-helper')
  const mode = getShadowTwinMode(undefined)
  
  // Shadow-Twin-Konfiguration laden (für persistToFilesystem-Prüfung)
  const library = await LibraryService.getInstance().getLibrary(job.userEmail, job.libraryId)
  const shadowTwinConfig = getShadowTwinConfig(library)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _persistToFilesystem = shadowTwinConfig.persistToFilesystem ?? true
  
  // Erweitere policies um ingest, falls nicht vorhanden
  const fullPolicies: PhasePoliciesOrchestratorSlice = {
    metadata: policies.metadata,
    ingest: policies.ingest ?? 'auto'
  }
  let templateStatus: 'completed' | 'failed' | 'skipped' = 'completed'
  // WICHTIG: savedItemId muss im gesamten Funktions-Scope verfügbar sein (auch vor Skip-Branches),
  // damit wir im Skip-Fall den globalen Contract erfüllen können:
  // completed ⇒ result.savedItemId existiert.
  // (Vorher wurde savedItemId erst später deklariert → TDZ → Setzen wurde geschluckt.)
  let savedItemId: string | undefined
  let templateSkipped = false
  let templateCompletedMarked = false

  /**
   * TEMPLATE-PHASE ENTSCHEIDUNGSLOGIK:
   * 
   * Die Template-Phase wird nur ausgeführt, wenn chapters fehlen.
   * Pages werden IMMER aus dem Markdown-Body rekonstruiert (nicht durch Template-Analyse berechnet).
   * 
   * Entscheidungsbaum:
   * 1. Wenn chapters vorhanden sind (aus bestehender Datei oder bodyMetadata):
   *    → Template-Phase überspringen
   *    → Pages aus Markdown-Body rekonstruieren (falls pages fehlt)
   * 
   * 2. Wenn chapters fehlt:
   *    → Template-Phase ausführen (erstellt chapters)
   *    → Kapitel-Analyse ausführen (falls chapters immer noch fehlt)
   *    → Pages aus Markdown-Body rekonstruieren (falls pages fehlt)
   * 
   * WICHTIG: Pages werden NICHT durch Template-Transformation berechnet, sondern immer
   * durch Extraktion der höchsten Seitennummer aus den "--- Seite N ---" Markern im Body.
   */

  // Gate für Transform-Template (Phase 2)
  let templateGateExists = false
  // Frontmatter-Vollständigkeit aus Callback/Body als primäres Gate verwenden
  // WICHTIG: Wir prüfen nur auf chapters, NICHT auf pages (pages wird immer aus Body rekonstruiert)
  const fmFromBody = bodyMetadata || null
  const hasChaptersInBody = Array.isArray((fmFromBody as { chapters?: unknown })?.chapters) && ((fmFromBody as { chapters: unknown[] }).chapters as unknown[]).length > 0
  const pagesRawInBody = (fmFromBody as { pages?: unknown })?.pages as unknown
  const pagesNumInBody = typeof pagesRawInBody === 'number' ? pagesRawInBody : (typeof pagesRawInBody === 'string' ? Number(pagesRawInBody) : NaN)
  // Vollständiges Frontmatter = chapters UND pages vorhanden (für Gate-Prüfung)
  const isFrontmatterCompleteFromBody = !!fmFromBody && hasChaptersInBody && Number.isFinite(pagesNumInBody) && (pagesNumInBody as number) > 0
  // WICHTIG: Für Template-Entscheidung prüfen wir nur chapters (pages wird immer rekonstruiert)
  const hasChaptersOnlyInBody = !!fmFromBody && hasChaptersInBody
  const bodyPhaseStr = typeof (ctx.body as { phase?: unknown })?.phase === 'string' ? String((ctx.body as { phase?: unknown }).phase) : ''
  const isTemplateCompletedCallback = bodyPhaseStr === 'template_completed'
  if (isFrontmatterCompleteFromBody && policies.metadata !== 'force' && !isTemplateCompletedCallback) {
    templateGateExists = true
    bufferLog(jobId, { phase: 'transform_gate_skip', message: 'frontmatter_complete_body' })
  }

  // Entscheidung modular treffen (inkl. Gate/Repair-Probe/Logging)
  const preTemplate = await preprocessorTransformTemplate(ctx)
  
  /**
   * Prüfe VOR der Template-Entscheidung, ob chapters bereits vorhanden sind.
   * 
   * Wenn chapters vorhanden sind:
   * - Template-Phase kann übersprungen werden (außer bei 'force' Policy)
   * - Pages wird später aus Markdown-Body rekonstruiert (falls pages fehlt)
   * 
   * Wenn chapters fehlt:
   * - Template-Phase muss ausgeführt werden, um chapters zu erstellen
   * - Anschließend wird pages aus Markdown-Body rekonstruiert
   */
  let hasChaptersBeforeDecision = false
  if (policies.metadata !== 'force') {
    try {
      const baseName = (job.correlation.source?.name || 'output').replace(/\.[^/.]+$/, '')
      const lang = (job.correlation.options?.targetLanguage as string | undefined) || 'de'
      const sourceItemId = job.correlation?.source?.itemId || 'unknown'
      const sourceName = job.correlation?.source?.name || `${baseName}.md`
      const templateNameRaw = (job.parameters as { template?: unknown } | undefined)?.template
      const templateName = typeof templateNameRaw === 'string' ? templateNameRaw.trim() : ''

      // WICHTIG:
      // Chapters gehören zur Transformation (nicht zum Transcript).
      // Bei Mongo-only kann es keine `.md` Datei im Filesystem geben (persistToFilesystem=false).
      // Daher prüfen wir über ShadowTwinService (storage-agnostisch).
      const library = await LibraryService.getInstance().getLibrary(job.userEmail, job.libraryId)
      const service = new ShadowTwinService({
        library,
        userEmail: job.userEmail,
        sourceId: sourceItemId,
        sourceName,
        parentId: targetParentId,
        provider,
      })

      // 1) Primär: Transformation (mit TemplateName, falls gesetzt)
      // 2) Wenn kein Template gesetzt ist: versuche "beste" Transformation (templateName undefined)
      // 3) Fallback: Transcript (legacy)
      const candidates: Array<{ kind: 'transformation' | 'transcript'; templateName?: string }> = []
      if (templateName) candidates.push({ kind: 'transformation', templateName })
      candidates.push({ kind: 'transformation', templateName: undefined })
      candidates.push({ kind: 'transcript' })

      let chosen: {
        kind: 'transformation' | 'transcript'
        templateName?: string
        md: string
        fileId: string
        fileName: string
        /** Mongo/Provider: bereits geparstes Frontmatter (Kapitel oft hier, nicht im Strict-Parser) */
        artifactFrontmatter?: Record<string, unknown>
      } | null = null
      for (const c of candidates) {
        const res = await service.getMarkdown({
          kind: c.kind,
          targetLanguage: lang,
          templateName: c.templateName,
        })
        if (res?.markdown) {
          chosen = {
            kind: c.kind,
            templateName: c.templateName,
            md: res.markdown,
            fileId: res.id,
            fileName: res.name,
            artifactFrontmatter:
              res.frontmatter && typeof res.frontmatter === 'object' && !Array.isArray(res.frontmatter)
                ? (res.frontmatter as Record<string, unknown>)
                : undefined,
          }
          break
        }
      }

      const uniqueName = chosen
        ? chosen.fileName
        : (templateName
          ? buildArtifactName({ sourceId: sourceItemId, kind: 'transformation', targetLanguage: lang, templateName }, sourceName)
          : buildArtifactName({ sourceId: sourceItemId, kind: 'transcript', targetLanguage: lang }, sourceName))
      
      bufferLog(jobId, {
        phase: 'template_check_chapters_before',
        message: `Prüfe auf vorhandene chapters vor Template-Entscheidung`,
        targetParentId,
        uniqueName,
        hasChaptersInBody
      })
      
      if (chosen) {
        const parsed = parseSecretaryMarkdownStrict(chosen.md)
        const existingMetaCheck =
          parsed?.meta && typeof parsed.meta === 'object' && !Array.isArray(parsed.meta) ? parsed.meta as Record<string, unknown> : null
        const chaptersFromStrict =
          Array.isArray(existingMetaCheck?.chapters) && (existingMetaCheck.chapters as Array<unknown>).length > 0
        const af = chosen.artifactFrontmatter
        const chaptersFromArtifactMeta =
          !!af &&
          Array.isArray((af as { chapters?: unknown }).chapters) &&
          ((af as { chapters: unknown[] }).chapters as unknown[]).length > 0
        const existingChaptersCheck = chaptersFromStrict || chaptersFromArtifactMeta
        // Prüfe alle Quellen: Strict-Parser, Store-Frontmatter (Mongo parseFrontmatter), bodyMetadata, fmFromBody
        hasChaptersBeforeDecision =
          existingChaptersCheck ||
          hasChaptersOnlyInBody ||
          Array.isArray((fmFromBody as { chapters?: unknown })?.chapters)

        bufferLog(jobId, {
          phase: 'template_check_chapters_result',
          message: `Chapters-Prüfung abgeschlossen`,
          existingChaptersCheck,
          hasChaptersInBody,
          hasChaptersBeforeDecision,
          fileId: chosen.fileId,
          fileName: chosen.fileName,
          kind: chosen.kind,
          templateName: chosen.templateName || ''
        })

        try {
          await repo.traceAddEvent(jobId, {
            spanId: 'template',
            name: 'template_check_chapters_before',
            attributes: {
              targetParentId,
              uniqueName: chosen.fileName,
              existingChaptersCheck,
              hasChaptersInBody,
              hasChaptersBeforeDecision,
              fileId: chosen.fileId,
              kind: chosen.kind,
              templateName: chosen.templateName || ''
            }
          })
        } catch {}
      } else {
        bufferLog(jobId, {
          phase: 'template_check_chapters_result',
          message: `Kein bestehendes Artefakt gefunden`,
          uniqueName,
          targetParentId,
        })
      }
    } catch (error) {
      FileLogger.warn('phase-template', 'Fehler beim Prüfen auf vorhandene chapters', {
        jobId,
        targetParentId,
        error: error instanceof Error ? error.message : String(error)
      })
      // Fehler beim Laden nicht kritisch - Entscheidung basiert auf anderen Faktoren
    }
  }

  // Chapters aus Preprocessor-Meta: auch wenn frontmatterValid=false (Repair: z. B. pages fehlt, chapters da).
  // Vorher hing die Ergänzung nur an preTemplate.frontmatterValid → Template lief fälschlich, Validator: expectTemplateRun=false.
  if (policies.metadata !== 'force' && !hasChaptersBeforeDecision && preTemplate?.meta) {
    const preChapters = (preTemplate.meta as { chapters?: unknown }).chapters
    if (Array.isArray(preChapters) && preChapters.length > 0) {
      hasChaptersBeforeDecision = true
      bufferLog(jobId, {
        phase: 'template_chapters_from_preprocess_meta',
        message: 'Chapters aus preprocessorTransformTemplate.meta (ohne frontmatterValid-Pflicht)',
        count: preChapters.length,
      })
    }
  }
  
  const decision = await decideTemplateRun({
    ctx,
    policies: fullPolicies,
    isFrontmatterCompleteFromBody,
    templateGateExists,
    autoSkip,
    isTemplateCompletedCallback,
    // @ts-expect-error - zusätzliche Info, interne Nutzung
    preNeedTemplate: ((): boolean => {
      if (fullPolicies.metadata === 'force') return true
      if (fullPolicies.metadata === 'skip') return false
      // Wenn chapters bereits vorhanden sind, brauchen wir Template nicht (nur pages wird rekonstruiert).
      // Nach den beiden Zeilen oben ist metadata hier nie 'force' — daher kein erneuter Vergleich (TS-Narrowing).
      if (hasChaptersBeforeDecision) return false
      if (typeof preTemplate.frontmatterValid === 'boolean') return !preTemplate.frontmatterValid
      return !isFrontmatterCompleteFromBody
    })(),
  })
  
  /**
   * OVERRIDE: Wenn chapters bereits vorhanden sind, Template überspringen (auch bei 'do' Policy).
   * 
   * WICHTIG: Diese Prüfung muss NACH decideTemplateRun erfolgen, da decideTemplateRun
   * bei 'do' Policy immer 'run' zurückgibt, ohne chapters zu prüfen.
   * 
   * Wenn chapters vorhanden sind:
   * - Template wird übersprungen (auch bei 'do' Policy)
   * - Pages wird aus Markdown-Body rekonstruiert
   */
  let shouldRunTemplate = decision.shouldRun
  if (shouldRunTemplate && hasChaptersBeforeDecision && policies.metadata !== 'force') {
    bufferLog(jobId, {
      phase: 'template_override_skip',
      message: 'Template übersprungen: chapters bereits vorhanden (override für do-Policy)',
      originalDecision: decision.reason
    })
    try {
      await repo.traceAddEvent(jobId, {
        spanId: 'template',
        name: 'template_override_skip',
        attributes: {
          reason: 'chapters_already_exist',
          originalDecision: decision.reason,
          policy: policies.metadata
        }
      })
    } catch {}
    shouldRunTemplate = false
  }

  /**
   * TEMPLATE ÜBERSPRUNGEN:
   * 
   * Wenn Template übersprungen wird (chapters bereits vorhanden):
   * - Frontmatter aus bodyMetadata übernehmen
   * - Pages aus Markdown-Body rekonstruieren (falls pages fehlt)
   * - Keine Template-Transformation, keine Kapitel-Analyse
   * - WICHTIG: savedItemId auf bestehende Transformation setzen (für Contract-Erfüllung)
   */
  if (!shouldRunTemplate) {
    bufferLog(jobId, { phase: 'transform_meta_skipped', message: 'Template-Transformation übersprungen (chapters vorhanden)' })
    
    try {
      // WICHTIG: ctx.job kann in diesem Pfad stale sein. Daher Job neu laden.
      const latestJob = await repo.get(jobId)
      const transformedRaw = (latestJob?.shadowTwinState as { transformed?: unknown } | undefined)?.transformed as
        | { id?: unknown; metadata?: { name?: unknown } }
        | undefined
      const transformedId = typeof transformedRaw?.id === 'string' ? transformedRaw.id : undefined
      const transformedName = typeof transformedRaw?.metadata?.name === 'string' ? transformedRaw.metadata.name : undefined

      if (transformedId && transformedId.trim().length > 0) {
        savedItemId = transformedId
        bufferLog(jobId, {
          phase: 'template_skip_saved_item_id',
          message: 'savedItemId auf ShadowTwin.transformed gesetzt (Template übersprungen)',
          savedItemId: transformedId,
          fileName: transformedName,
        })
        try {
          await repo.traceAddEvent(jobId, {
            spanId: 'template',
            name: 'template_skip_saved_item_id_set',
            attributes: {
              savedItemId: transformedId,
              fileName: transformedName,
              reason: 'chapters_already_exist',
              source: 'shadowTwinState.transformed',
            },
          })
        } catch {}
      } else {
        // Mongo-PrimaryStore-Fallback: preprocessorTransformTemplate kann die Transformation direkt aus Mongo geladen haben.
        // Dann haben wir bereits eine deterministische `markdownFileId` (mongo-shadow-twin:...) und können den Contract erfüllen.
        const preId = typeof preTemplate?.markdownFileId === 'string' ? preTemplate.markdownFileId : undefined
        const preName = typeof preTemplate?.markdownFileName === 'string' ? preTemplate.markdownFileName : undefined
        if (preId && preId.trim().length > 0) {
          savedItemId = preId
          bufferLog(jobId, {
            phase: 'template_skip_saved_item_id',
            message: 'savedItemId aus Preprocessor übernommen (Template übersprungen)',
            savedItemId: preId,
            fileName: preName,
            source: 'preprocessorTransformTemplate',
          })
          try {
            await repo.traceAddEvent(jobId, {
              spanId: 'template',
              name: 'template_skip_saved_item_id_set',
              attributes: {
                savedItemId: preId,
                fileName: preName,
                reason: 'chapters_already_exist',
                source: 'preprocessorTransformTemplate',
              },
            })
          } catch {}
        }

        // Fallback: versuche, die transformierte Datei über Artifact-Resolver zu finden (z.B. *.pdfanalyse.de.md)
        const sourceItemId = job.correlation?.source?.itemId || ''
        const sourceName = job.correlation?.source?.name || ''
        const lang = (job.correlation.options?.targetLanguage as string | undefined) || 'de'
        const templateName = typeof (job.parameters as { template?: unknown } | undefined)?.template === 'string'
          ? String((job.parameters as { template: string }).template).trim()
          : ''

        if (sourceItemId && sourceName && templateName) {
          const resolved = await resolveArtifact(provider, {
            sourceItemId,
            sourceName,
            parentId: targetParentId,
            targetLanguage: lang,
            templateName,
            preferredKind: 'transformation',
          })
          if (resolved?.fileId) {
            savedItemId = resolved.fileId
            bufferLog(jobId, {
              phase: 'template_skip_saved_item_id',
              message: 'savedItemId über resolveArtifact gefunden (Template übersprungen)',
              savedItemId: resolved.fileId,
              fileName: resolved.fileName,
            })
          } else {
            bufferLog(jobId, {
              phase: 'template_skip_no_existing_file',
              message: 'Template übersprungen, aber keine Transformation gefunden (shadowTwinState.transformed + resolveArtifact leer)',
              targetParentId,
            })
          }
        } else {
          bufferLog(jobId, {
            phase: 'template_skip_no_existing_file',
            message: 'Template übersprungen, aber shadowTwinState.transformed.id fehlt und source/template fehlen für resolveArtifact',
            targetParentId,
          })
        }
      }
    } catch (error) {
      FileLogger.warn('phase-template', 'Fehler beim Setzen von savedItemId bei übersprungenem Template', {
        jobId,
        error: error instanceof Error ? error.message : String(error)
      })
    }
    
    // Sichtbares Step-/Trace-Update für UI/Monitoring – nur wenn noch KEIN Template-Span existiert
    let hasTemplateSpan = false
    try {
      const latest = await repo.get(jobId)
      const spans = (latest as unknown as { trace?: { spans?: Array<{ spanId?: string }> } })?.trace?.spans || []
      hasTemplateSpan = Array.isArray(spans) && spans.some(s => (s?.spanId || '') === 'template')
    } catch {}
    if (!hasTemplateSpan) {
      const callbackReceivedAt = new Date()
      try { await repo.traceStartSpan(jobId, { spanId: 'template', parentSpanId: 'job', name: 'transform_template', startedAt: callbackReceivedAt }) } catch {}
      try { await repo.traceAddEvent(jobId, { spanId: 'template', name: 'transform_gate_skip', attributes: { message: 'chapters_already_exist' } }) } catch {}
      try { await repo.traceAddEvent(jobId, { spanId: 'template', name: 'transform_meta_skipped', attributes: { reason: 'chapters_already_exist' } }) } catch {}
      try { await repo.traceEndSpan(jobId, 'template', 'skipped', { reason: 'chapters_already_exist' }) } catch {}
    }
    // Step-Details IMMER setzen (auch wenn Span schon existiert — sonst bleibt skipped-Flag aus und Integrationstests scheitern).
    try {
      await repo.updateStep(jobId, 'transform_template', {
        status: 'completed',
        endedAt: new Date(),
        details: { skipped: true, reason: 'chapters_already_exist' },
      })
    } catch {}
    // SSOT: bereits geliefertes Frontmatter direkt übernehmen
    let skippedMeta = fmFromBody || {}
    try {
      if (fmFromBody) {
        await repo.appendMeta(jobId, { ...fmFromBody } as Record<string, unknown>, 'template_transform')
      }
    } catch {}
    
    /**
     * PAGES-REKONSTRUKTION (wenn Template übersprungen):
     * 
     * Wenn chapters vorhanden sind, aber pages fehlt:
     * - Lade Markdown-Body (aus extractedText oder bestehender Datei)
     * - Extrahiere höchste Seitennummer aus "--- Seite N ---" Markern
     * - Setze pages = maxPage
     * 
     * WICHTIG: Pages wird NICHT durch Template-Analyse berechnet, sondern immer aus Body rekonstruiert.
     */
    const hasChaptersInSkippedMeta = Array.isArray((skippedMeta as { chapters?: unknown })?.chapters) && ((skippedMeta as { chapters: unknown[] }).chapters as unknown[]).length > 0
    const pagesRawInSkippedMeta = (skippedMeta as { pages?: unknown })?.pages as unknown
    const hasPagesInSkippedMeta = typeof pagesRawInSkippedMeta === 'number' && pagesRawInSkippedMeta > 0
    
    if (hasChaptersInSkippedMeta && !hasPagesInSkippedMeta) {
      // Lade textSource für Pages-Rekonstruktion
      const sourceItemIdForRepair = job.correlation?.source?.itemId || 'unknown'
      const sourceNameForRepair = job.correlation?.source?.name || 'output'
      const lang = (job.correlation.options?.targetLanguage as string | undefined) || 'de'
      const uniqueName = buildArtifactName({ sourceId: sourceItemIdForRepair, kind: 'transcript', targetLanguage: lang }, sourceNameForRepair)
      let textSourceForRepair: string = extractedText || ''
      if (!textSourceForRepair) {
        try {
          const siblings = await provider.listItemsById(targetParentId)
          const existing = siblings.find(it => it.type === 'file' && (it as { metadata: { name: string } }).metadata.name === uniqueName) as { id: string } | undefined
          if (existing) {
            const bin = await provider.getBinary(existing.id)
            textSourceForRepair = await bin.blob.text()
          }
        } catch {}
      }
      
      if (textSourceForRepair) {
        try {
          const pageMarkerRegex = /^---\s*Seite\s*(\d+)\s*---\s*$/gm
          const pageNumbers: number[] = []
          let match: RegExpExecArray | null
          while ((match = pageMarkerRegex.exec(textSourceForRepair))) {
            const pageNo = Number(match[1])
            if (Number.isFinite(pageNo) && pageNo > 0) {
              pageNumbers.push(pageNo)
            }
          }
          
          if (pageNumbers.length > 0) {
            const maxPage = Math.max(...pageNumbers)
            skippedMeta = { ...skippedMeta, pages: maxPage }
            bufferLog(jobId, {
              phase: 'frontmatter_repair_skipped',
              message: `Seitenzahl rekonstruiert (Template übersprungen): ${maxPage}`,
              reconstructedPages: maxPage,
              foundMarkers: pageNumbers.length
            })
            try {
              await repo.traceAddEvent(jobId, {
                spanId: 'template',
                name: 'frontmatter_pages_reconstructed_skipped',
                attributes: {
                  reconstructedPages: maxPage,
                  foundMarkers: pageNumbers.length,
                  reason: 'template_skipped_but_pages_missing'
                }
              })
            } catch {}
            // Aktualisiere Meta im Job
            try {
              await repo.appendMeta(jobId, { pages: maxPage } as Record<string, unknown>, 'template_transform')
            } catch {}
          }
        } catch (error) {
          FileLogger.warn('phase-template', 'Fehler beim Rekonstruieren der Seitenzahl (Template übersprungen)', {
            jobId,
            error: error instanceof Error ? error.message : String(error)
          })
        }
      }
    }
    
    templateSkipped = true
    templateStatus = 'skipped'
    return {
      metadata: skippedMeta,
      savedItemId,
      status: 'skipped',
      skipped: true,
    }
  }

  // Idempotenz: Bereits abgeschlossenen Step nicht erneut ausführen (außer 'force')
  let templateAlreadyCompleted = false
  try {
    const latest = await repo.get(jobId)
    const st = Array.isArray(latest?.steps) ? latest!.steps!.find(s => s?.name === 'transform_template') : undefined
    templateAlreadyCompleted = !!st && st.status === 'completed'
  } catch {}
  if (templateAlreadyCompleted && policies.metadata !== 'force') {
    bufferLog(jobId, { phase: 'transform_gate_skip', message: 'already_completed' })
    templateStatus = 'skipped'
    // WICHTIG:
    // Duplicate/Retry-Callbacks dürfen den globalen Contract nicht verletzen.
    // Auch wenn der Step bereits completed ist, liefern wir die bestehende Transformationsdatei zurück,
    // damit der Caller (Callback-Route) `result.savedItemId` stabil setzen kann.
    try {
      const latestJob = await repo.get(jobId)
      const transformedRaw = (latestJob?.shadowTwinState as { transformed?: unknown } | undefined)?.transformed as
        | { id?: unknown; metadata?: { name?: unknown } }
        | undefined
      const transformedId = typeof transformedRaw?.id === 'string' ? transformedRaw.id : undefined
      if (transformedId && transformedId.trim().length > 0) {
        savedItemId = transformedId
      } else {
        const sourceItemId = job.correlation?.source?.itemId || ''
        const sourceName = job.correlation?.source?.name || ''
        const lang = (job.correlation.options?.targetLanguage as string | undefined) || 'de'
        const templateName = typeof (job.parameters as { template?: unknown } | undefined)?.template === 'string'
          ? String((job.parameters as { template: string }).template).trim()
          : ''
        if (sourceItemId && sourceName && templateName) {
          const resolved = await resolveArtifact(provider, {
            sourceItemId,
            sourceName,
            parentId: targetParentId,
            targetLanguage: lang,
            templateName,
            preferredKind: 'transformation',
          })
          if (resolved?.fileId) savedItemId = resolved.fileId
        }
      }
    } catch {
      // ignore
    }
    return {
      metadata: fmFromBody || {},
      savedItemId,
      status: 'skipped',
      skipped: true,
    }
  }

  try { await repo.traceAddEvent(jobId, { spanId: 'template', name: 'template_step_start' }) } catch {}
  await repo.updateStep(jobId, 'transform_template', { status: 'running', startedAt: new Date() })
  
  // SSE-Event: Template-Phase gestartet
  try {
    getJobEventBus().emitUpdate(job.userEmail, {
      type: 'job_update',
      jobId,
      status: 'running',
      phase: 'transform',
      progress: 20,
      updatedAt: new Date().toISOString(),
      message: 'Template-Transformation gestartet',
      jobType: job.job_type,
      fileName: job.correlation?.source?.name,
      sourceItemId: job.correlation?.source?.itemId,
    })
  } catch {}

  let metadataFromTemplate: Record<string, unknown> | null = null
  // Buch-Ablauf (Vorlagen-Schalter chapters_from_source): Kapitel, toc und pages kommen aus dem Ablauf.
  let buchErgebnis: BuchErgebnis | null = null
  // Vorlage mit chapters_from_source: true — Cover-Regeln des Buchs auch im Ein-Aufruf-Weg.
  let buchVorlage = false
  // Modell der Transformation laut Secretary: undefined = in diesem Job lief keine, null = lief, nennt keines.
  let transformLlmModel: string | null | undefined = undefined
  let picked: { templateContent: string; templateName: string; isPreferred: boolean } | null = null
  // Preferred Template aus Library-Config: secretaryService.template
  // Deklariere außerhalb des try-Blocks, damit es im catch-Block verfügbar ist
  let preferredTemplate: string | undefined = undefined
  // Korrekturhinweis des Anwenders – außerhalb des try-Blocks deklariert,
  // damit er nach dem catch-Block für die Metadaten-Persistierung erreichbar ist.
  // Priorität: 1. Job-Parameter (auch "" = explizites Löschen), 2. Bestehendes Frontmatter (nur wenn nicht übergeben)
  const hintFromArgs = args.customHint
  let customHintValue = typeof hintFromArgs === 'string' ? (hintFromArgs.trim() || undefined) : undefined

  try {
    // Template wählen — Name-Auflösung ist in pickTemplate zentralisiert
    // (Job-Parameter → Library-Config → Default "pdfanalyse")
    const { pickTemplate } = await import('@/lib/external-jobs/template-files')
    picked = await pickTemplate({
      repo,
      jobId,
      libraryId: job.libraryId,
      userEmail: job.userEmail,
      job,
    })
    preferredTemplate = picked.templateName
    
    // Template wurde erfolgreich geladen
    await repo.appendMeta(jobId, { template_used: picked.templateName }, 'template_pick')

    // P6 „Slides als Tabelle fuehren": ohne Haken wird `slides` fuer diesen Lauf
    // aus der Vorlage genommen (Lauf-Parameter, Vorlage in MongoDB bleibt).
    // Jede Ausprägung landet im Trace — kein stiller Default.
    const slidesOption = applySlidesOption(picked.templateContent, job.parameters?.slidesAsTable)
    // Facetten-Platzhalter (<<werte:key>>, <<legende:key>>) aus dem Schema der Library einsetzen.
    // Nicht aufloesbar = Fehler, bevor das Sprachmodell laeuft (facetten-bindung.ts).
    const { bindeFacettenAnVorlage } = await import('@/lib/external-jobs/facetten-bindung-job')
    const facettenBindung = await bindeFacettenAnVorlage(slidesOption.content, job.userEmail, job.libraryId)
    const templateContent = facettenBindung.content
    try {
      await repo.traceAddEvent(jobId, { spanId: 'template', name: 'template_slides_option', attributes: slidesOption.trace })
    } catch (traceError) {
      FileLogger.warn('phase-template', 'Trace-Event template_slides_option konnte nicht geschrieben werden', {
        jobId, error: traceError instanceof Error ? traceError.message : String(traceError),
      })
    }
    
    // Warnung, wenn Preferred Template nicht gefunden wurde (sollte nicht passieren, da Fehler geworfen wird)
    if (!picked.isPreferred && preferredTemplate) {
      FileLogger.warn('phase-template', 'Preferred Template nicht gefunden, alternatives Template verwendet', {
        jobId,
        preferredTemplate,
        usedTemplate: picked.templateName
      })
      bufferLog(jobId, { 
        phase: 'transform_meta_warning', 
        message: `Preferred Template "${preferredTemplate}" nicht gefunden, verwende "${picked.templateName}"`
      })
    }

    // Fallback: customHint aus bestehendem Frontmatter laden, nur wenn nicht explizit übergeben
    // hintFromArgs === undefined: nicht in Job-Parametern (z.B. Batch). hintFromArgs === "": User hat gelöscht.
    if (!customHintValue && hintFromArgs === undefined) {
      try {
        const baseName = (job.correlation.source?.name || 'output').replace(/\.[^/.]+$/, '')
        const sourceNameForHint = job.correlation?.source?.name || baseName
        const langForHint = (job.correlation.options?.targetLanguage as string | undefined) || 'de'
        const sourceItemIdForHint = job.correlation?.source?.itemId || 'unknown'
        let hint = ''

        // 1. Versuche über resolveArtifact (Filesystem/Provider)
        const resolved = await resolveArtifact(provider, {
          sourceItemId: sourceItemIdForHint,
          sourceName: sourceNameForHint,
          parentId: targetParentId,
          targetLanguage: langForHint,
          templateName: picked?.templateName,
          preferredKind: 'transformation',
        })
        if (resolved) {
          const bin = await provider.getBinary(resolved.fileId)
          const text = await bin.blob.text()
          const parsed = parseSecretaryMarkdownStrict(text)
          const meta = parsed?.meta
          hint = typeof meta?.customHint === 'string' ? meta.customHint.trim() : ''
        }

        // 2. Fallback: Mongo-Shadow-Twin (wenn resolveArtifact nichts fand)
        if (!hint && library) {
          const service = new ShadowTwinService({
            library,
            userEmail: job.userEmail,
            sourceId: sourceItemIdForHint,
            sourceName: sourceNameForHint,
            parentId: targetParentId,
            provider,
          })
          const mongoResult = await service.getMarkdown({
            kind: 'transformation',
            targetLanguage: langForHint,
            templateName: picked?.templateName,
          })
          if (mongoResult?.markdown) {
            const parsed = parseSecretaryMarkdownStrict(mongoResult.markdown)
            const meta = parsed?.meta
            hint = typeof meta?.customHint === 'string' ? meta.customHint.trim() : ''
          }
        }

        if (hint) {
          customHintValue = hint
          FileLogger.info('phase-template', 'customHint aus bestehendem Frontmatter übernommen', {
            jobId,
            customHintPreview: hint.substring(0, 60),
          })
        }
      } catch (err) {
        FileLogger.warn('phase-template', 'customHint aus Frontmatter laden fehlgeschlagen', {
          jobId,
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }

    const lang = (job.correlation.options?.targetLanguage as string | undefined) || 'de'
    
    // LLM-Modell aus Job-Parametern lesen (optional, Secretary Service verwendet sonst Default)
    const llmModel = typeof job.parameters?.llmModel === 'string' && job.parameters.llmModel.trim()
      ? job.parameters.llmModel.trim()
      : undefined
    
    // SSE-Event: Transformation wird durchgefuehrt
    try {
      getJobEventBus().emitUpdate(job.userEmail, {
        type: 'job_update',
        jobId,
        status: 'running',
        phase: 'transform',
        progress: 35,
        updatedAt: new Date().toISOString(),
        message: 'Transformation wird durchgefuehrt...',
        jobType: job.job_type,
        fileName: job.correlation?.source?.name,
        sourceItemId: job.correlation?.source?.itemId,
      })
    } catch {}
    
    // Quelldatei-Kontext aufbauen für den Secretary Service
    // Enthält Dateiname, Pfad, Datum, Extension der Original-Quelldatei (z.B. PDF),
    // NICHT des generierten Markdown-Artefakts.
    // Dieser Kontext wird dem LLM als CONTEXT-Block mitgesendet.
    const sourceContext: Record<string, unknown> = {}
    const sourceItemId = job.correlation?.source?.itemId
    const sourceName = job.correlation?.source?.name
    if (sourceName) {
      sourceContext.fileName = sourceName
      // Dateiendung extrahieren (z.B. ".pdf" → "pdf")
      const extMatch = sourceName.match(/\.([a-zA-Z0-9]+)$/)
      if (extMatch) {
        sourceContext.fileExtension = extMatch[1].toLowerCase()
      }
    }
    if (job.correlation?.source?.mimeType) {
      sourceContext.mimeType = job.correlation.source.mimeType
    }
    // Pfad und Metadaten der Quelldatei aus dem Storage-Provider laden
    // WICHTIG: Fehler beim Laden dürfen die Pipeline nicht brechen
    if (sourceItemId) {
      try {
        const sourcePath = await provider.getPathById(sourceItemId)
        if (sourcePath) {
          sourceContext.filePath = sourcePath
        }
      } catch {
        // Pfad konnte nicht aufgelöst werden – kein Abbruch
      }
      try {
        const sourceItem = await provider.getItemById(sourceItemId)
        if (sourceItem?.metadata?.modifiedAt) {
          sourceContext.fileModifiedAt = sourceItem.metadata.modifiedAt instanceof Date
            ? sourceItem.metadata.modifiedAt.toISOString()
            : String(sourceItem.metadata.modifiedAt)
        }
      } catch {
        // Metadaten konnten nicht geladen werden – kein Abbruch
      }
    }

    // Korrekturhinweis des Anwenders ans Ende des Template-Contents anhaengen.
    // Steht NACH dem auto-generierten Antwortschema = hoechste Prioritaet fuer das LLM.
    // Helper-Funktion ist Single Source of Truth fuer das Anhaenge-Wording —
    // wird auch vom Image-Pfad genutzt (siehe append-custom-hint.ts).
    const { appendCustomHintToTemplate } = await import('@/lib/external-jobs/append-custom-hint')
    const hintResult = appendCustomHintToTemplate(templateContent, customHintValue)
    const templateContentFinal = hintResult.content
    if (hintResult.appended && customHintValue) {
      FileLogger.info('phase-template', 'customHint an Template-Content angehängt', {
        jobId,
        customHintLength: hintResult.hintLength,
        customHintPreview: customHintValue.substring(0, 80),
        templateContentFinalLength: templateContentFinal.length,
      })
    } else {
      FileLogger.info('phase-template', 'Kein customHint vorhanden', { jobId, argsCustomHint: args.customHint ?? 'undefined' })
    }

    // Library-spezifische Secretary-Config durchreichen (Desktop-Modus)
    const secretaryUrlConfig = args.libraryConfig?.apiUrl
      ? { overrideBaseUrl: args.libraryConfig.apiUrl, overrideApiKey: args.libraryConfig.apiKey }
      : undefined

    // ─────────────────────────────────────────────────────────────────────
    // availableMedia in CONTEXT aufnehmen — gibt dem LLM den Existenz-Kontext
    // (siehe docs/refactor/cover-image-deterministic-flow/01-analysis.md §4)
    // ─────────────────────────────────────────────────────────────────────
    // E1 (Pilot-Wunschliste): Bekannte Namen der Library in den LLM-Kontext —
    // die Extraktion gleicht authors/participants/tags dagegen ab. Strukturierte
    // Felder verstaerken Hoerfehler („Eichner“ statt Aichner wird gefiltert und
    // verknuepft) — die Liste gibt dem LLM die verbindlichen Schreibweisen.
    const knownNames = library?.config?.extractionKnownNames ?? []
    if (knownNames.length > 0) {
      sourceContext.knownNames = knownNames
      sourceContext.knownNamesHint =
        'Verbindliche Schreibweisen dieser Library: Namen in authors/participants/tags EXAKT aus ' +
        'dieser Liste uebernehmen und erkennbare Hoerfehler dagegen korrigieren; Namen ohne ' +
        'Listen-Treffer unveraendert lassen.'
      bufferLog(jobId, {
        phase: 'transform_context',
        message: `knownNames: ${knownNames.length} Namen fuer den LLM-CONTEXT geladen (E1)`,
      })
    }

    const sourceItemIdForMedia = job.correlation?.source?.itemId
    if (sourceItemIdForMedia) {
      try {
        const { loadAvailableMediaForSource } = await import('@/lib/templates/available-media-loader')
        // Ordner der Quelle UND Twin-Ordner zaehlen — dieselben Orte, in denen der Ingest
        // ein genanntes Bild sucht. `targetParentId` ist der Twin-Ordner, sobald einer
        // besteht (beim Text-Auftrag schon nach dem Speichern des Transkripts), sonst der
        // Ordner der Quelle ('root' nur als Platzhalter ohne beides). Vorher war er der
        // EINZIGE Ort: Bilder neben der Quelle fehlten, der Validator unten setzte ein
        // richtiges `coverImageUrl: bild-01.webp` auf null (Befund 19.12.2026).
        const quellOrdnerId = job.correlation?.source?.parentId || undefined
        const twinOrdnerId = targetParentId && targetParentId !== 'root' && targetParentId !== quellOrdnerId
          ? targetParentId
          : undefined
        const mediaResult = await loadAvailableMediaForSource({
          libraryId: job.libraryId,
          provider,
          sourceItemId: sourceItemIdForMedia,
          parentId: quellOrdnerId,
          twinFolderId: twinOrdnerId,
        })
        sourceContext.availableMedia = mediaResult.entries
        if (mediaResult.truncated) {
          sourceContext.availableMediaTruncated = true
        }
        bufferLog(jobId, {
          phase: 'transform_context',
          message: `availableMedia: ${mediaResult.entries.length}/${mediaResult.totalBeforeLimit} Eintraege fuer LLM-CONTEXT geladen`,
        })
      } catch (err) {
        // KEIN stiller Fallback: leere availableMedia → Validator wuerde ALLES rejecten.
        // Lieber Job mit klarem Fehler beenden, damit User die Storage-Ursache sieht.
        const msg = err instanceof Error ? err.message : String(err)
        FileLogger.error('phase-template', 'availableMedia konnte nicht geladen werden', { jobId, error: msg })
        throw new Error(`availableMedia konnte nicht geladen werden: ${msg}`)
      }
    }

    // Weg B (Owner 13.12.2026): Hat ein Agent die Antwort vorgelegt, ersetzt sie den
    // Buch-Ablauf mit Modellaufrufen und den Aufruf des Secretary — alles danach bleibt gleich.
    verlangeEingangFuerMarke(job.parameters, args.vorgelegt)
    const angenommen = args.vorgelegt
      ? await nimmVorgelegteAntwortAn({ ctx, repo, vorlage: templateContentFinal, transkript: extractedText || '', eingang: args.vorgelegt })
      : null
    const buch = angenommen
      ? angenommen.buch
      : await bereiteBuchAufrufVor({ ctx, repo, vorlage: templateContentFinal, transkript: extractedText || '', lang, llmModel, secretaryUrlConfig, kontext: sourceContext })
    buchErgebnis = buch.an ? buch.ergebnis : null
    buchVorlage = buch.buchVorlage
    const tr = angenommen ? angenommen.tr : await runTemplateTransform({
      ctx,
      extractedText: buch.an ? buch.eingabe : extractedText || '',
      templateContent: buch.an ? buch.vorlage : templateContentFinal,
      targetLanguage: lang,
      llmModel,
      context: sourceContext,
      secretaryUrlConfig,
    })
    const rawMetaFromLlm = tr.meta as unknown as Record<string, unknown> | null
    if (rawMetaFromLlm) transformLlmModel = tr.llmModel ?? null

    if (rawMetaFromLlm) {
      // ───────────────────────────────────────────────────────────────────
      // Media-Existence-Validator anwenden (Variante B, set_null + Warning)
      // Phantome (LLM hat Dateinamen aus Freitext oder Template-Beispielen
      // uebernommen, die nicht existieren) werden auf null/[] gesetzt.
      // Pipeline laeuft weiter, Job-Log enthaelt Diagnose-Report.
      // (siehe docs/refactor/cover-image-deterministic-flow/01-analysis.md §3)
      // ───────────────────────────────────────────────────────────────────
      try {
        const [{ validateMediaExistence, buildMediaFieldsConfig }, { getDetailViewType }] = await Promise.all([
          import('@/lib/templates/media-existence-validator'),
          import('@ks/contracts'),
        ])
        const detailViewType = getDetailViewType(rawMetaFromLlm, args.libraryConfig)
        const mediaConfig = buildMediaFieldsConfig(detailViewType)
        const availableMedia = Array.isArray(sourceContext.availableMedia)
          ? (sourceContext.availableMedia as Parameters<typeof validateMediaExistence>[1])
          : []
        // Original-Adressen in attachments_url nur mit attachments_order: none (festes Feld der Vorlage
        // oder Antwort des Modells) und nur, wenn sie woertlich im Material stehen. Ohne Schalter bleibt
        // der Validator streng — sonst entfiele bei bestehenden Vorlagen der Anhang aus den Quellen.
        const { originaleAbgeschaltet } = await import('@/lib/templates/externe-anhang-adresse')
        const ohneOriginale = originaleAbgeschaltet({ ...extractFixedFieldsFromTemplate(templateContentFinal), ...rawMetaFromLlm })
        const validationResult = validateMediaExistence(rawMetaFromLlm, availableMedia, mediaConfig, ohneOriginale ? (extractedText || '') : undefined)
        if (Object.keys(validationResult.report.externAngenommen).length > 0) {
          bufferLog(jobId, {
            phase: 'transform_validate',
            message: 'Externe Anhang-Adressen aus dem Quelltext uebernommen',
            details: validationResult.report.externAngenommen,
          })
        }
        if (validationResult.hasChanges) {
          bufferLog(jobId, {
            phase: 'transform_validate',
            message: 'Phantom-Medien rejected (LLM-Werte ohne reale Datei)',
            details: validationResult.report,
          })
          FileLogger.warn('phase-template', 'Validator hat Phantom-Medien entfernt', {
            jobId,
            detailViewType,
            rejected: validationResult.report.rejected,
          })
        }
        // WICHTIG: Nur cleanedMeta — KEIN _media_validation-Feld ins Frontmatter
        // (User-Entscheidung 2026-04-30: Banner berechnet sich live im UI)
        metadataFromTemplate = validationResult.cleanedMeta
      } catch (err) {
        // Validator-Fehler darf die Pipeline nicht brechen — Original-Meta uebernehmen,
        // aber laut loggen, damit Drift sichtbar wird.
        FileLogger.error('phase-template', 'Media-Existence-Validator fehlgeschlagen — uebernehme Roh-Meta', {
          jobId,
          error: err instanceof Error ? err.message : String(err),
        })
        metadataFromTemplate = rawMetaFromLlm
      }
      // Gebundene Facetten: Werte ausserhalb des Woerterbuchs verwerfen und MELDEN
      // (Log + Trace → job_status.befunde). Kein stilles Durchwinken, kein stilles Streichen.
      if (facettenBindung.gebunden.length > 0 && metadataFromTemplate) {
        const { pruefeFacettenWerte } = await import('@/lib/external-jobs/facetten-bindung')
        const pruefung = pruefeFacettenWerte(metadataFromTemplate, facettenBindung.gebunden, facettenBindung.facetten)
        metadataFromTemplate = pruefung.cleanedMeta
        if (pruefung.verworfen.length > 0) {
          bufferLog(jobId, { phase: 'facet_values_rejected', message: 'Facettenwerte ausserhalb des Woerterbuchs verworfen', details: { verworfen: pruefung.verworfen } })
          try {
            await repo.traceAddEvent(jobId, { spanId: 'template', name: 'facet_values_rejected', attributes: { verworfen: pruefung.verworfen } })
          } catch (traceError) {
            FileLogger.warn('phase-template', 'Trace-Event facet_values_rejected konnte nicht geschrieben werden', {
              jobId, error: traceError instanceof Error ? traceError.message : String(traceError),
            })
          }
        }
      }
      // Feld-Bindungen der Vorlage: Obergrenzen durchsetzen, Zaehlfelder berechnen (feld-bindungen.ts).
      // Jede Kuerzung und jedes nicht rechenbare Feld wird gemeldet (Log + Trace → job_status.befunde).
      if (facettenBindung.felder.length > 0 && metadataFromTemplate) {
        const { wendeFeldBindungenAn } = await import('@/lib/external-jobs/feld-bindungen')
        const felder = wendeFeldBindungenAn(metadataFromTemplate, facettenBindung.felder, extractedText || '')
        metadataFromTemplate = felder.cleanedMeta
        const details = { grenzen: felder.grenzen, berechnet: felder.berechnet, nichtBerechenbar: felder.nichtBerechenbar }
        bufferLog(jobId, { phase: 'field_bindings_applied', message: 'Feld-Bindungen der Vorlage angewendet', details })
        try {
          await repo.traceAddEvent(jobId, { spanId: 'template', name: 'field_bindings_applied', attributes: details })
        } catch (traceError) {
          FileLogger.warn('phase-template', 'Trace-Event field_bindings_applied konnte nicht geschrieben werden', {
            jobId, error: traceError instanceof Error ? traceError.message : String(traceError),
          })
        }
      }
      if (buchErgebnis && metadataFromTemplate) {
        const angewendet = wendeBuchErgebnisAn(metadataFromTemplate, buchErgebnis)
        metadataFromTemplate = angewendet.meta
        try {
          await repo.traceAddEvent(jobId, {
            spanId: 'template',
            name: 'buch_angewendet',
            attributes: { kapitel: buchErgebnis.chapters.length, pages: buchErgebnis.pages, umschlag: buchErgebnis.umschlag, verworfenesCover: angewendet.verworfenesCover },
          })
        } catch (traceError) {
          FileLogger.warn('phase-template', 'Trace-Event buch_angewendet konnte nicht geschrieben werden', {
            jobId, error: traceError instanceof Error ? traceError.message : String(traceError),
          })
        }
      } else if (buchVorlage && metadataFromTemplate) {
        // Buch-Vorlage ohne Buch-Ablauf (passt in ein Fenster, kein Verzeichnis): Die Nachkontrolle
        // haengt an der Kapiteluebersicht, nicht an der Zahl der Fenster (Owner 13.12.2026).
        metadataFromTemplate = await pruefeKapitelEinAufruf(
          { ctx, repo, lang, llmModel, secretaryUrlConfig, kontext: sourceContext, mitModell: !angenommen }, metadataFromTemplate,
        )
      }
      bufferLog(jobId, { phase: 'transform_meta', message: 'Metadaten via Template berechnet' })
    } else {
      // runTemplateTransform gibt im Fehlerfall `{ metadata: null, error }` zurueck —
      // `error` ist die Ursache (Vorpruefung, HTTP-Status, Secretary-Meldung) und
      // gehoert in die Job-Fehlermeldung, sonst zeigt job_status nur den Rahmen-Satz.
      const errorMsg = fehlertextOhneStructuredData(tr)
      bufferLog(jobId, { phase: 'transform_meta_failed', message: errorMsg })
      throw new Error(errorMsg)
    }
    try { await repo.traceAddEvent(jobId, { spanId: 'template', name: 'template_step_after_transform', attributes: { hasMeta: !!metadataFromTemplate } }) } catch {}
    
    // SSE-Event: Transformation abgeschlossen
    try {
      getJobEventBus().emitUpdate(job.userEmail, {
        type: 'job_update',
        jobId,
        status: 'running',
        phase: 'transform',
        progress: 70,
        updatedAt: new Date().toISOString(),
        message: 'Transformation abgeschlossen, speichere Artefakt...',
        jobType: job.job_type,
        fileName: job.correlation?.source?.name,
        sourceItemId: job.correlation?.source?.itemId,
      })
    } catch {}
  } catch (err) {
    // Prüfe ob es ein Template-Not-Found-Fehler ist
    const errorMessage = err instanceof Error ? err.message : String(err)
    if (errorMessage.includes('nicht gefunden') || errorMessage.includes('not found')) {
      FileLogger.error('phase-template', 'Template nicht gefunden', {
        jobId,
        preferredTemplate,
        error: errorMessage
      })
      bufferLog(jobId, { 
        phase: 'transform_meta_error', 
        message: errorMessage
      })
      try {
        await repo.traceAddEvent(jobId, {
          spanId: 'template',
          name: 'step_failed',
          attributes: {
            step: 'transform_template',
            error: errorMessage,
            reason: 'template_not_found',
            preferredTemplate: preferredTemplate || '(nicht gesetzt)'
          }
        })
      } catch {}
      templateStatus = 'failed'
      throw err // Fehler weiterwerfen
    }
    
    // Andere Fehler (z.B. HTTP-Fehler beim Template-Transform)
    // Extrahiere strukturierte Fehlerinformationen aus Error-Objekt
    // errorMessage wurde bereits oben deklariert, hier wiederverwenden
    const errorWithDetails = err as Error & {
      status?: number
      statusText?: string
      contentLength?: number
      maxContentLength?: string
      extractedTextLen?: number
      templateContentLen?: number
      is413Error?: boolean
      errorType?: string
      url?: string
      responseData?: unknown
    }
    
    const isPayloadTooLarge = errorWithDetails.is413Error || errorMessage.includes('413') || errorMessage.includes('REQUEST ENTITY TOO LARGE')
    const contentLength = errorWithDetails.contentLength || (extractedText?.length || 0) + (picked?.templateContent?.length || 0) + 200
    const extractedTextLen = errorWithDetails.extractedTextLen || extractedText?.length || 0
    const templateContentLen = errorWithDetails.templateContentLen || picked?.templateContent?.length || 0
    const maxContentLength = errorWithDetails.maxContentLength || 'unbekannt'
    
    FileLogger.error('phase-template', 'Fehler bei Template-Transformation', {
      jobId,
      error: errorMessage,
      isPayloadTooLarge,
      extractedTextLength: extractedTextLen,
      templateContentLength: templateContentLen,
      contentLength,
      maxContentLength,
      status: errorWithDetails.status,
      statusText: errorWithDetails.statusText,
    })
    
    // Formatierte Fehlermeldung für bufferLog
    let formattedErrorMessage: string
    if (isPayloadTooLarge) {
      formattedErrorMessage = `Template-Transformation fehlgeschlagen: Request zu groß (HTTP 413). Content-Length: ${contentLength} Bytes (Text: ${extractedTextLen}, Template: ${templateContentLen}), Max-Content-Length: ${maxContentLength}`
    } else {
      formattedErrorMessage = `Fehler bei Template-Transformation: ${errorMessage}`
    }
    
    bufferLog(jobId, { 
      phase: 'transform_meta_error', 
      message: formattedErrorMessage
    })
    
    // Trace-Event für Fehler (nur einmal hier)
    try {
      // Extrahiere Response-Daten für Debugging (falls vorhanden)
      // Welle I3: ohne das request-Echo (dasselbe, was beschreibeAntwort tut) —
      // sonst fuellte unsere eigene Eingabe die Vorschau, und die Ursache fehlte.
      const responseDataPreview = errorWithDetails.responseData
        ? (typeof errorWithDetails.responseData === 'object'
          ? JSON.stringify(antwortOhneEcho(errorWithDetails.responseData)).substring(0, 1200)
          : String(errorWithDetails.responseData).substring(0, 1200))
        : undefined
      
      await repo.traceAddEvent(jobId, {
        spanId: 'template',
        name: 'step_failed',
        attributes: {
          step: 'transform_template',
          error: errorMessage,
          status: errorWithDetails.status,
          statusText: errorWithDetails.statusText,
          contentLength,
          maxContentLength,
          extractedTextLen,
          templateContentLen,
          is413Error: isPayloadTooLarge,
          errorType: errorWithDetails.errorType,
          url: errorWithDetails.url,
          responseDataPreview // Erste 500 Zeichen der Response für Debugging
        }
      })
    } catch {}
    
    templateStatus = 'failed'
  }

  // Fatal: Wenn Template-Transformation gestartet wurde, aber fehlgeschlagen ist, abbrechen
  if (templateStatus === 'failed') {
    await repo.updateStep(jobId, 'transform_template', { status: 'failed', endedAt: new Date() })
    
    // Verwende die bereits formatierte Fehlermeldung aus dem catch-Block
    // Die Fehlermeldung wurde bereits in bufferLog geschrieben und im Trace-Event gespeichert
    // Hier extrahieren wir sie aus dem letzten Trace-Event für die finale Fehlermeldung
    let errorMessage = 'Template-Transformation fehlgeschlagen'
    try {
      const latest = await repo.get(jobId)
      const latestWithTrace = latest as ExternalJob & { trace?: { events?: Array<{ name?: string; attributes?: { error?: string; contentLength?: number; extractedTextLen?: number; templateContentLen?: number; maxContentLength?: string; is413Error?: boolean; status?: number; statusText?: string; errorType?: string; url?: string } }> } };
      // Suche nach dem letzten step_failed Event (kann mehrere geben)
      const failedEvents = latestWithTrace?.trace?.events?.filter((e: { name?: string }) => e.name === 'step_failed') || []
      const failedEvent = failedEvents[failedEvents.length - 1] // Nehm das letzte
      
      if (failedEvent?.attributes) {
        const attrs = failedEvent.attributes
        if (attrs.is413Error || attrs.error?.includes('413')) {
          const contentLength = attrs.contentLength || 0
          const extractedTextLen = attrs.extractedTextLen || 0
          const templateContentLen = attrs.templateContentLen || 0
          const maxContentLength = attrs.maxContentLength || 'unbekannt'
          errorMessage = `Template-Transformation fehlgeschlagen: Request zu groß (HTTP 413). Content-Length: ${contentLength} Bytes (Text: ${extractedTextLen}, Template: ${templateContentLen}), Max-Content-Length: ${maxContentLength}`
        } else {
          // Für andere Fehler: verwende die Error-Message aus dem Trace-Event
          // Füge HTTP-Status hinzu, falls vorhanden
          const statusInfo = attrs.status ? ` (HTTP ${attrs.status}${attrs.statusText ? `: ${attrs.statusText}` : ''})` : ''
          const errorTypeInfo = attrs.errorType ? ` [${attrs.errorType}]` : ''
          const urlInfo = attrs.url ? ` (${attrs.url})` : ''
          errorMessage = attrs.error 
            ? `Template-Transformation fehlgeschlagen: ${attrs.error}${statusInfo}${errorTypeInfo}${urlInfo}` 
            : `Template-Transformation fehlgeschlagen${statusInfo}${errorTypeInfo}${urlInfo}`
        }
      }
    } catch (traceError) {
      // Fehler beim Laden ignorieren, verwende Standard-Fehlermeldung
      FileLogger.warn('phase-template', 'Fehler beim Extrahieren der Fehlermeldung aus Trace', {
        jobId,
        error: traceError instanceof Error ? traceError.message : String(traceError)
      })
    }
    
    await handleJobError(
      new Error(errorMessage),
      {
        jobId,
        userEmail: job.userEmail,
        jobType: job.job_type,
        fileName: job.correlation?.source?.name,
        sourceItemId: job.correlation?.source?.itemId,
      },
      repo,
      'template_failed',
      'template'
    )
    return {
      metadata: {},
      status: 'failed',
      skipped: false,
      errorMessage,
    }
  }

  const baseName = (job.correlation.source?.name || 'output').replace(/\.[^/.]+$/, '')
  const lang = (job.correlation.options?.targetLanguage as string | undefined) || 'de'
  const sourceItemId = job.correlation?.source?.itemId || 'unknown'
  const sourceName = job.correlation?.source?.name || baseName
  
  // WICHTIG: Verwende zentrale buildArtifactName() Logik für Transformationen
  // Transformation-Format: {baseName}.{templateName}.{language}.md
  const usedTemplate = picked?.templateName || preferredTemplate || job.parameters?.template as string | undefined
  const artifactKey: ArtifactKey = {
    sourceId: sourceItemId,
    kind: 'transformation',
    targetLanguage: lang,
    templateName: usedTemplate, // ERFORDERLICH für Transformationen
  }
  
  // Generiere Dateinamen mit zentraler Logik
  const uniqueName = buildArtifactName(artifactKey, sourceName)

  // SSOT: Flache, UI-taugliche Metafelder ergänzen (nur auf stabilem Meilenstein)
  const baseMeta = bodyMetadata || {}
  const forwardedSourceMeta = extractForwardedTemplateSourceFrontmatter(baseMeta)
  const finalMeta: Record<string, unknown> = metadataFromTemplate
    ? { ...forwardedSourceMeta, ...metadataFromTemplate }
    : { ...baseMeta }
  const ssotFlat: Record<string, unknown> = {
    job_id: jobId,
    source_file: job.correlation.source?.name || baseName,
    extract_status: 'completed',
    template_status: templateStatus,
  }
  // Template-Name im Frontmatter speichern, damit wir beim nächsten Mal prüfen können, ob es geändert wurde
  // Verwende das tatsächlich verwendete Template (picked.templateName) oder das Preferred Template
  // HINWEIS: usedTemplate wurde bereits oben deklariert (Zeile 683)
  if (usedTemplate) {
    ssotFlat['template'] = usedTemplate
  }
  // optionale Summary-Werte aus bereits vorhandenen Metadaten übernehmen, wenn vorhanden
  if (typeof (finalMeta as Record<string, unknown>)['summary_pages'] === 'number') ssotFlat['summary_pages'] = (finalMeta as Record<string, unknown>)['summary_pages']
  if (typeof (finalMeta as Record<string, unknown>)['summary_chunks'] === 'number') ssotFlat['summary_chunks'] = (finalMeta as Record<string, unknown>)['summary_chunks']
  ssotFlat['summary_language'] = lang
  // targetLanguage als SSOT-Feld: Sprache, IN DIE transformiert wurde.
  // Unterscheidet sich von 'language' (= Quellsprache des Originals, vom LLM erkannt).
  // Wird vom UI (Detail-Overlay) benötigt, um Sprach-Tabs korrekt anzuzeigen.
  ssotFlat['targetLanguage'] = lang

  // Kapitel zentral normalisieren (Analyze-Endpoint), Ergebnis in Frontmatter mergen
  // Bestehendes Frontmatter laden (falls Datei existiert) und als Basis verwenden
  // WICHTIG: Wir laden die transformierte Datei mit Template-Namen und Sprachkürzel (z.B. Livique_Sørensen.Besprechung.de.md),
  // NICHT die OCR-generierte Datei ohne Frontmatter (z.B. Livique_Sørensen.md)
  let existingMeta: Record<string, unknown> | null = null
  let existingFileId: string | undefined = undefined
  let existingFileName: string | undefined = undefined
  try {
    // Verwende zentrale resolveArtifact() Logik für konsistente Suche
    // Suche nach bestehender Transformation mit zentraler Logik
    const resolved = await resolveArtifact(provider, {
      sourceItemId,
      sourceName,
      parentId: targetParentId,
      targetLanguage: lang,
      templateName: usedTemplate,
      preferredKind: 'transformation',
    })
    
    if (resolved) {
      existingFileId = resolved.fileId
      existingFileName = resolved.fileName
      const bin = await provider.getBinary(resolved.fileId)
      const text = await bin.blob.text()
      const parsed = parseSecretaryMarkdownStrict(text)
      existingMeta = parsed?.meta && typeof parsed.meta === 'object' && !Array.isArray(parsed.meta) ? parsed.meta as Record<string, unknown> : null
      
      bufferLog(jobId, {
        phase: 'template_load_existing',
        message: `Bestehende transformierte Markdown-Datei geladen: ${existingFileName}`,
        fileId: existingFileId,
        fileName: existingFileName,
        hasFrontmatter: !!existingMeta,
        frontmatterKeys: existingMeta ? Object.keys(existingMeta).length : 0,
        hasChapters: Array.isArray(existingMeta?.chapters) && (existingMeta.chapters as Array<unknown>).length > 0,
        location: resolved.location,
        mode
      })
      try {
        await repo.traceAddEvent(jobId, {
          spanId: 'template',
          name: 'template_load_existing_file',
          attributes: {
            fileId: existingFileId,
            fileName: existingFileName,
            hasFrontmatter: !!existingMeta,
            frontmatterKeys: existingMeta ? Object.keys(existingMeta).length : 0,
            hasChapters: Array.isArray(existingMeta?.chapters) && (existingMeta.chapters as Array<unknown>).length > 0,
            location: resolved.location,
            mode
          }
        })
      } catch {}
    } else {
      bufferLog(jobId, {
        phase: 'template_load_existing',
        message: `Keine bestehende transformierte Markdown-Datei gefunden: ${uniqueName}`,
        searchedFileName: uniqueName,
        targetParentId,
        mode
      })
    }
  } catch (error) {
    FileLogger.warn('phase-template', 'Fehler beim Laden der bestehenden Markdown-Datei', {
      jobId,
      uniqueName,
      error: error instanceof Error ? error.message : String(error)
    })
  }
  // Basis-Merge: Kapitel des aktuellen Laufs gehen vor (Befund 12.12.2026, kapitel-vorrang.ts);
  // nur ohne frische Kapitel bleiben die der bestehenden Transformation stehen.
  const existingChaptersPref: unknown = existingMeta && typeof existingMeta === 'object' ? (existingMeta as Record<string, unknown>)['chapters'] : undefined
  const templateChaptersPref: unknown = finalMeta && typeof finalMeta === 'object' ? (finalMeta as Record<string, unknown>)['chapters'] : undefined
  const kapitelWahl = waehleKapitel(templateChaptersPref, existingChaptersPref)
  const initialChapters = kapitelWahl.kapitel
  try {
    await repo.traceAddEvent(jobId, {
      spanId: 'template',
      name: 'chapters_source',
      attributes: { herkunft: kapitelWahl.herkunft, anzahl: initialChapters?.length ?? 0, ersetztBestehende: kapitelWahl.ersetztBestehende },
    })
  } catch (traceError) {
    FileLogger.warn('phase-template', 'Trace-Event chapters_source konnte nicht geschrieben werden', {
      jobId, error: traceError instanceof Error ? traceError.message : String(traceError),
    })
  }

  // Feste Felder aus dem Template extrahieren (z.B. coverImagePrompt, sprache, docType, detailViewType)
  // Diese werden nicht vom LLM generiert, sondern 1:1 aus dem Template übernommen.
  // Merge-Reihenfolge: existingMeta < fixedFields < finalMeta < ssotFlat
  // (LLM-generierte Felder überschreiben feste Felder nur, wenn das LLM sie explizit liefert)
  const fixedFieldsFromTemplate = extractFixedFieldsFromTemplate(picked?.templateContent)
  if (Object.keys(fixedFieldsFromTemplate).length > 0) {
    bufferLog(jobId, {
      phase: 'template_fixed_fields',
      message: `Feste Felder aus Template extrahiert: ${Object.keys(fixedFieldsFromTemplate).join(', ')}`,
      fieldCount: Object.keys(fixedFieldsFromTemplate).length,
      fields: Object.keys(fixedFieldsFromTemplate)
    })
  }
  
  // JSON-Text in Feldern („["a","b"]“) wird zu echten Listen — erst NACH dem
  // Merge, damit auch Werte aus dem Secretary-Markdown (existingMeta) erfasst
  // sind. Flaches Frontmatter mit Arrays statt Strings (AGENTS.md).
  let mergedMeta = normalizeJsonStringValues(
    { ...(existingMeta || {}), ...fixedFieldsFromTemplate, ...finalMeta, ...ssotFlat } as Record<string, unknown>,
  )
  if (initialChapters) (mergedMeta as { chapters: Array<Record<string, unknown>> }).chapters = initialChapters
  // Buch-Vorlage: Das alte Frontmatter (existingMeta) oder — im Ein-Aufruf-Weg — das Modell kann ein
  // Bild aus dem Text als Cover tragen (Prueflauf 12.12.: Lizenz-Logo; 13.12.: Ecommony, Lizenz-Logo
  // von Seite 4). Es geht nicht in die neue Fassung; der Ingest nimmt dann Seite 1.
  if (buchVorlage) {
    const entfernt = entferneTextbildAlsCover(mergedMeta, extractedText || '')
    if (entfernt) {
      const herkunft = buchErgebnis ? 'bestehendes_frontmatter' : 'modell_oder_frontmatter'
      bufferLog(jobId, { phase: 'buch_cover_verworfen', message: `Cover verworfen (Bild aus dem Text): ${entfernt}` })
      try {
        await repo.traceAddEvent(jobId, { spanId: 'template', name: 'buch_cover_verworfen', attributes: { cover: entfernt, herkunft } })
      } catch (error) {
        FileLogger.warn('phase-template', 'Trace-Event buch_cover_verworfen konnte nicht geschrieben werden', { jobId, error: error instanceof Error ? error.message : String(error) })
      }
    }
  }

  // Welle W10: Faellt `date` aus, steht es fast immer im Ablagepfad
  // (`2025-07-16 Besprechung mit Jonas`) — gemessen rund 360 von 1.440
  // Befunden bibliotheksweit. Ein Datum aus dem Ordnernamen ist keine
  // Erfindung, sondern eine Ableitung MIT BELEG; deshalb wird sie mit
  // `date_quelle: 'pfad'` ausgewiesen. Ein stillschweigend gefuelltes Feld
  // waere von einem geprueften nicht zu unterscheiden.
  if (dateFehlt(mergedMeta.date) && sourceItemId && sourceItemId !== 'unknown') {
    let pfadFuerDatum: string | null = null
    try {
      pfadFuerDatum = await provider.getPathById(sourceItemId)
    } catch {
      // Pfad nicht aufloesbar: dann bleibt `date` leer und der Befund
      // core_fields_missing steht weiter — genau wie bisher.
    }
    const gefunden = pfadFuerDatum ? datumAusPfad(pfadFuerDatum) : null
    if (gefunden) {
      mergedMeta.date = gefunden.datum
      mergedMeta.date_quelle = 'pfad'
      // W1b: Steht im Pfad nur `JJJJ-MM`, ist der TAG nicht bekannt — der Wert
      // traegt dann den Monatsersten. Die Genauigkeit reist mit, sonst liest
      // ihn spaeter jeder als taggenau (Wunschliste 4: „ein abgeleitetes
      // Datum ohne Herkunftsmarke" ist ausdruecklich nicht gewuenscht).
      mergedMeta.date_genauigkeit = gefunden.genauigkeit
      bufferLog(jobId, {
        phase: 'template_date_aus_pfad',
        message: `date aus dem Pfad abgeleitet: ${gefunden.datum} (${gefunden.genauigkeit}genau, Segment "${gefunden.segment}")`,
        datum: gefunden.datum,
        genauigkeit: gefunden.genauigkeit,
        segment: gefunden.segment,
      })
    } else {
      // Stufe 3 (Wunschliste 4, W1): Erst wenn der Pfad nichts hergibt, zaehlt
      // der Zeitstempel der Quelldatei — und NUR bei Ton und Video. Dort liegt
      // er im Median null Tage neben dem verifizierten Datum (n=9), bei PDFs
      // 148 Tage. Das Item wird bewusst erst hier geholt: im Normalfall
      // (Pfad traegt ein Datum) kostet die Stufe keinen Aufruf.
      let quellItem: StorageItem | null = null
      try {
        quellItem = await provider.getItemById(sourceItemId)
      } catch {
        // Item nicht lesbar: dann bleibt `date` leer und der Befund steht
        // weiter — genau wie bisher. Kein Raten aus dem Dateinamen.
      }
      const ausDatei = quellItem
        ? datumAusZeitstempel({
            mediaKind: getMediaKind(quellItem),
            erstelltAm: quellItem.metadata.createdAt,
            geaendertAm: quellItem.metadata.modifiedAt,
          })
        : null
      if (ausDatei) {
        mergedMeta.date = ausDatei.datum
        mergedMeta.date_quelle = 'datei'
        mergedMeta.date_genauigkeit = 'tag'
        bufferLog(jobId, {
          phase: 'template_date_aus_datei',
          message: `date aus dem Dateizeitstempel abgeleitet: ${ausDatei.datum} (${ausDatei.feld}, ${ausDatei.zeitstempel})`,
          datum: ausDatei.datum,
          feld: ausDatei.feld,
          zeitstempel: ausDatei.zeitstempel,
        })
      }
    }
  }

  // Cover-Bild aus dem bestehenden Mongo-Dokument in die Frontmatter uebernehmen.
  // existingMeta (Datei-Frontmatter) enthaelt bei KI-generierten Covers oft kein
  // coverImageUrl (das Cover liegt nur in docMetaJson). Ohne diesen Carry-Forward
  // wuerde die neu geschriebene Transformations-Datei das Cover-Feld verlieren.
  // Greift nur als Fallback (mergedMeta hat noch kein Cover) und macht zugleich die
  // "nicht neu generieren, wenn Cover existiert"-Logik weiter unten korrekt.
  // WICHTIG: Das Vector-Meta-Dokument ist mit der QUELL-itemId verschluesselt
  // (`${sourceItemId}-meta`), NICHT mit der Transformations-Artefakt-ID
  // (existingFileId). Deshalb hier sourceItemId als Lookup-Key (gleicher Key wie
  // der Ingestion-Carry-Forward).
  const coverLookupId =
    typeof sourceItemId === 'string' && sourceItemId.length > 0 && sourceItemId !== 'unknown'
      ? sourceItemId
      : undefined
  const mergedMetaHadCover =
    typeof mergedMeta.coverImageUrl === 'string' && (mergedMeta.coverImageUrl as string).trim().length > 0
  // Diagnose-Felder: landen im Job-Trace (sichtbar im Job-Dokument) UND in der
  // lokalen Dev-Konsole (FileLogger). So ist im Test nachvollziehbar, ob der
  // Carry-Forward lief, welcher Key genutzt wurde und ob ein Cover gefunden wurde.
  const coverDiag: Record<string, unknown> = {
    coverLookupId: coverLookupId ?? null,
    mergedMetaHadCover,
    existingDocFound: false,
    existingHadCover: false,
    applied: false,
    appliedThumbnail: false,
  }
  if (library && coverLookupId && !mergedMetaHadCover) {
    try {
      const libraryKey = getCollectionNameForLibrary(library)
      const ort = indexOrtFuer(library)
      coverDiag.libraryKey = libraryKey
      const existingMetaDoc = await getMetaByFileId(ort, coverLookupId)
      coverDiag.existingDocFound = !!existingMetaDoc
      const existingDocMeta = (existingMetaDoc as { docMetaJson?: Record<string, unknown> } | null)?.docMetaJson
      const prevCover = existingDocMeta?.coverImageUrl
      coverDiag.existingHadCover = typeof prevCover === 'string' && prevCover.trim().length > 0
      coverDiag.existingCoverPreview = typeof prevCover === 'string' ? prevCover.slice(0, 120) : null
      // Buch-Vorlage: ein Bild aus dem Fliesstext (Testfall: CC-Logo im Impressum) ist kein Umschlag
      // und wird nicht weitergetragen — gemeldet in coverDiag (Trace).
      const prevAusDemText = buchVorlage && typeof prevCover === 'string' && istBildAusDemText(prevCover, extractedText || '')
      if (prevAusDemText) coverDiag.verworfen = 'buch_bild_aus_dem_text'
      // Vom Ingest gerechnete Covers (Seite 1, Folien, Flyer …) rechnet der naechste Ingest neu.
      const prevGerechnet = istGerechnetesCover(existingDocMeta)
      if (prevGerechnet) coverDiag.verworfen = `vom_ingest_gerechnet:${String(existingDocMeta?.cover_source)}`
      if (typeof prevCover === 'string' && prevCover.trim().length > 0 && !prevAusDemText && !prevGerechnet) {
        mergedMeta.coverImageUrl = prevCover
        coverDiag.applied = true
        const prevThumb = existingDocMeta?.coverThumbnailUrl
        if (typeof prevThumb === 'string' && prevThumb.trim().length > 0) {
          mergedMeta.coverThumbnailUrl = prevThumb
          coverDiag.appliedThumbnail = true
        }
      }
    } catch (error) {
      coverDiag.error = error instanceof Error ? error.message : String(error)
    }
  } else {
    coverDiag.skippedReason = !library
      ? 'no_library'
      : !coverLookupId
        ? 'no_source_item_id'
        : 'merged_meta_already_has_cover'
  }
  FileLogger.info('phase-template', 'Cover-Carry-Forward (Frontmatter)', { jobId, ...coverDiag })
  try {
    await repo.traceAddEvent(jobId, {
      spanId: 'template',
      name: 'cover_carry_forward',
      level: coverDiag.error ? 'warn' : 'info',
      attributes: coverDiag,
    })
  } catch { /* Trace-Fehler nicht eskalieren */ }

  // Adresse stabil halten (Owner 26.11.2026, adresse-bewahren.ts): Eine einmal vergebene Adresse bleibt.
  // Massgeblich ist die Adresse im Index (darauf zeigen die Links), sonst die der bisherigen
  // Transformation; ein neuer Vorschlag des Modells wird verworfen und im Trace genannt.
  try {
    const imIndex = library && coverLookupId ? await ladeBestehendenSlug(indexOrtFuer(library), coverLookupId) : null
    const adresse = entscheideSlug(mergedMeta.slug, imIndex ?? (typeof existingMeta?.slug === 'string' ? existingMeta.slug : null))
    if (adresse.herkunft === 'bestehend') {
      mergedMeta.slug = adresse.slug
      if (adresse.verworfen) {
        bufferLog(jobId, { phase: 'template_slug_preserved', message: `Bestehende Adresse behalten: ${adresse.slug} (verworfen: ${adresse.verworfen})` })
        await repo.traceAddEvent(jobId, { spanId: 'template', name: 'slug_preserved', level: 'info', attributes: { slug: adresse.slug, verworfen: adresse.verworfen, quelle: imIndex ? 'index' : 'transformation' } })
      }
    }
  } catch (error) {
    // Ohne den bisherigen Eintrag ist die alte Adresse unbekannt; der Lauf nimmt die neue und sagt es.
    const grund = error instanceof Error ? error.message : String(error)
    FileLogger.warn('phase-template', 'Bestehende Adresse nicht lesbar — neue Adresse gilt', { jobId, error: grund })
    bufferLog(jobId, { phase: 'template_slug_preserved', message: `Bestehende Adresse nicht lesbar, neue Adresse gilt: ${grund}` })
  }

  // Öffnen aus Galerie/Explore erfolgt über docMetaJson.slug.
  // Secretary liefert dieses Feld oft nicht; deshalb stabilen Fallback aus dem Artefaktnamen setzen.
  if (typeof mergedMeta.slug !== 'string' || mergedMeta.slug.trim().length === 0) {
    mergedMeta.slug = buildDocumentSlugFallback(uniqueName, sourceName, mergedMeta.title as string | undefined)
  }

  // Prioritäts-Indikator deterministisch aus den KI-Bewertungsfeldern berechnen
  // und PERSISTIEREN (statt Laufzeitberechnung in der Galerie): CO₂ ×
  // Durchsetzbarkeit ÷ Kosten, skaliert „je Mio €" (lesbarer Wert, 1 Nachkomma).
  // Fehlende/0-Kosten → kein Wert (kein Silent Fallback).
  {
    const impact = typeof mergedMeta.co2_einsparung_kt === 'number' ? mergedMeta.co2_einsparung_kt : null
    const feasibility = typeof mergedMeta.durchsetzbarkeit === 'number' ? mergedMeta.durchsetzbarkeit : null
    const cost = typeof mergedMeta.kosten_eur === 'number' ? mergedMeta.kosten_eur : null
    const rating = computeRatingRaw({ impact, feasibility, cost })
    if (rating.status === 'ok') {
      mergedMeta.prioritaets_index = Math.round(rating.raw * 1_000_000 * 10) / 10
    } else {
      delete mergedMeta.prioritaets_index
    }
  }

  // customHint 1:1 als Metadatum speichern (für Nachvollziehbarkeit und Re-Open).
  // Wird NACH dem Merge gesetzt, damit der Benutzerwert nicht vom LLM-Output überschrieben wird.
  if (customHintValue) {
    mergedMeta.customHint = customHintValue
    FileLogger.info('phase-template', 'customHint in mergedMeta gespeichert', {
      jobId,
      customHintPreview: customHintValue.substring(0, 80),
    })
  }
  
  // Prüfe, ob chapters bereits vorhanden sind (aus existingMeta, finalMeta/metadataFromTemplate, oder bodyMetadata)
  // Diese Prüfung muss VOR dem Laden von textSource erfolgen, damit wir wissen, ob Analyse nötig ist
  const hasChaptersFromExisting = Array.isArray(existingChaptersPref) && (existingChaptersPref as Array<unknown>).length > 0
  const hasChaptersFromTemplate = Array.isArray(templateChaptersPref) && (templateChaptersPref as Array<unknown>).length > 0
  const hasChaptersFromBody = Array.isArray((bodyMetadata as { chapters?: unknown })?.chapters) && ((bodyMetadata as { chapters: unknown[] }).chapters as unknown[]).length > 0
  const hasExistingChapters = hasChaptersFromExisting || hasChaptersFromTemplate || hasChaptersFromBody
  
  // Quelle für die Kapitelanalyse: bevorzugt frisch geliefertes extractedText, sonst transformierte Markdown-Datei aus Storage
  // WICHTIG: Wir verwenden die transformierte Datei (z.B. Livique_Sørensen.de.md), NICHT die OCR-generierte Datei
  let textSource: string = extractedText || ''
  let textSourceFileId: string | undefined = undefined
  let textSourceFileName: string | undefined = undefined
  let textSourceOrigin: 'extractedText' | 'existingFile' | 'none' = extractedText ? 'extractedText' : 'none'
  if (!textSource) {
    try {
      const siblings = await provider.listItemsById(targetParentId)
      const existing = siblings.find(it => it.type === 'file' && (it as { metadata: { name: string } }).metadata.name === uniqueName) as { id: string; metadata: { name: string } } | undefined
      if (existing) {
        textSourceFileId = existing.id
        textSourceFileName = existing.metadata.name
        const bin = await provider.getBinary(existing.id)
        textSource = await bin.blob.text()
        textSourceOrigin = 'existingFile'
        
        bufferLog(jobId, {
          phase: 'template_load_text_source',
          message: `Text-Quelle geladen aus transformierter Markdown-Datei: ${textSourceFileName}`,
          fileId: textSourceFileId,
          fileName: textSourceFileName,
          textLength: textSource.length
        })
        try {
          await repo.traceAddEvent(jobId, {
            spanId: 'template',
            name: 'template_load_text_source',
            attributes: {
              origin: textSourceOrigin,
              fileId: textSourceFileId,
              fileName: textSourceFileName,
              textLength: textSource.length
            }
          })
        } catch {}
      } else {
        bufferLog(jobId, {
          phase: 'template_load_text_source',
          message: `Keine Text-Quelle gefunden: weder extractedText noch Datei ${uniqueName}`,
          searchedFileName: uniqueName
        })
      }
    } catch (error) {
      FileLogger.warn('phase-template', 'Fehler beim Laden der Text-Quelle', {
        jobId,
        uniqueName,
        error: error instanceof Error ? error.message : String(error)
      })
    }
  } else {
    bufferLog(jobId, {
      phase: 'template_load_text_source',
      message: 'Text-Quelle aus extractedText verwendet',
      origin: textSourceOrigin,
      textLength: textSource.length
    })
  }

  /**
   * PHASE-INPUT-VALIDIERUNG (Global Contract):
   *
   * Wenn Template-Phase aktiv ist (!templateSkipped), muss textSource nicht leer sein.
   * Ein leerer Input führt zu einer leeren Transformation, die fälschlicherweise als Erfolg markiert wird.
   *
   * Mindestlänge: 10 Zeichen (nach trim) – das ist absichtlich niedrig, um nur echte Leer-Fälle zu fangen.
   */
  const MIN_TEXT_SOURCE_CHARS = 10
  const textSourceTrimmed = textSource.trim()
  const textSourceBody = stripAllFrontmatter(textSource).trim()

  // Trace-Event für Input-Validierung (immer loggen, auch bei leerem Input)
  try {
    await repo.traceAddEvent(jobId, {
      spanId: 'template',
      name: 'phase_input_validation',
      attributes: {
        phase: 'template',
        inputOrigin: textSourceOrigin,
        inputLength: textSourceTrimmed.length,
        inputBodyLength: textSourceBody.length,
        minRequiredChars: MIN_TEXT_SOURCE_CHARS,
        inputValid: textSourceBody.length >= MIN_TEXT_SOURCE_CHARS,
      }
    })
  } catch {}

  // Harte Validierung: Wenn Template aktiv und Input leer → Fehler
  if (!templateSkipped && textSourceBody.length < MIN_TEXT_SOURCE_CHARS) {
    const errorMessage = `Template-Phase Input-Validierung fehlgeschlagen: textSource ist leer oder zu kurz (${textSourceBody.length} Zeichen, Minimum: ${MIN_TEXT_SOURCE_CHARS}). ` +
      `Origin: ${textSourceOrigin}. Mögliche Ursache: Extract-Phase hat keinen Text produziert.`

    FileLogger.error('phase-template', errorMessage, {
      jobId,
      textSourceOrigin,
      textSourceLength: textSourceTrimmed.length,
      textSourceBodyLength: textSourceBody.length,
    })

    bufferLog(jobId, {
      phase: 'template_input_validation_failed',
      message: errorMessage,
      textSourceOrigin,
      textSourceLength: textSourceTrimmed.length,
      textSourceBodyLength: textSourceBody.length,
    })

    // Job als failed markieren mit klarer Fehlermeldung
    await repo.setStatus(jobId, 'failed', { error: { code: 'TEMPLATE_FAILED', message: errorMessage } })
    // Logs werden automatisch gepuffert und gesendet
    
    // Rückgabe entspricht TemplatePhaseResult Interface
    return {
      metadata: {},
      savedItemId: undefined,
      status: 'failed',
      skipped: false,
      errorMessage,
    }
  }

  /**
   * KAPITEL-ANALYSE (wenn Template ausgeführt wurde):
   * 
   * Entscheidungslogik:
   * - Wenn chapters bereits vorhanden sind → Analyse überspringen, nur pages rekonstruieren
   * - Wenn chapters fehlt → Analyse AUSFÜHREN, um chapters zu erstellen
   * 
   * Nach der Analyse wird pages aus Markdown-Body rekonstruiert (falls pages fehlt).
   */
  if (!templateSkipped) {
    // Prüfe nochmal nach dem Merge, ob chapters vorhanden sind
    const existingChaptersUnknownForApi = (mergedMeta as { chapters?: unknown }).chapters
    const hasChaptersAfterMerge = Array.isArray(existingChaptersUnknownForApi) && (existingChaptersUnknownForApi as Array<unknown>).length > 0
    // Verwende die umfassendere Prüfung (vor Merge) ODER die Prüfung nach Merge
    const shouldSkipAnalysis = hasExistingChapters || hasChaptersAfterMerge
    
    /**
     * Kapitel-Analyse nur durchführen, wenn chapters fehlt.
     * 
     * Wenn chapters vorhanden sind:
     * - Analyse überspringen (chapters bereits vorhanden)
     * - Pages wird später aus Markdown-Body rekonstruiert (falls pages fehlt)
     * 
     * Wenn chapters fehlt:
     * - Analyse AUSFÜHREN (erstellt chapters)
     * - Pages wird anschließend aus Markdown-Body rekonstruiert (falls pages fehlt)
     */
    if (!shouldSkipAnalysis) {
      // Helper: Frontmatter entfernen
      const textForAnalysis = stripAllFrontmatter(textSource)
      const chaptersInForApi: Array<Record<string, unknown>> | undefined = Array.isArray(existingChaptersUnknownForApi) ? existingChaptersUnknownForApi as Array<Record<string, unknown>> : undefined
      const chaptersRes = await analyzeAndMergeChapters({ ctx, baseMeta: mergedMeta as unknown as import('@/types/external-jobs').Frontmatter, textForAnalysis, existingChapters: chaptersInForApi as unknown as import('@/types/external-jobs').ChapterMeta[] })
      mergedMeta = chaptersRes.mergedMeta as unknown as Record<string, unknown>
    } else {
      // Logge, dass Analyse übersprungen wurde, weil chapters bereits vorhanden sind
      const chaptersCount = hasChaptersAfterMerge ? (existingChaptersUnknownForApi as Array<unknown>).length : 0
      bufferLog(jobId, {
        phase: 'chapters_analyze_skipped',
        message: 'Kapitel-Analyse übersprungen: chapters bereits vorhanden, nur pages wird rekonstruiert',
        existingChaptersCount: chaptersCount,
        source: hasChaptersFromExisting ? 'existingMeta' : (hasChaptersFromTemplate ? 'metadataFromTemplate' : (hasChaptersFromBody ? 'bodyMetadata' : 'unknown'))
      })
      try {
        await repo.traceAddEvent(jobId, {
          spanId: 'template',
          name: 'chapters_analyze_skipped',
          attributes: {
            reason: 'chapters_already_exist',
            existingChaptersCount: chaptersCount,
            source: hasChaptersFromExisting ? 'existingMeta' : (hasChaptersFromTemplate ? 'metadataFromTemplate' : (hasChaptersFromBody ? 'bodyMetadata' : 'unknown'))
          }
        })
      } catch {}
    }
  }
  
  /**
   * PAGES-REKONSTRUKTION:
   * 
   * Pages werden IMMER aus dem Markdown-Body rekonstruiert, NICHT durch Template-Analyse berechnet.
   * Die Seitennummern werden als "--- Seite N ---" Marker im Markdown eingefügt (aus OCR-Prozess).
   * 
   * Diese Reparatur läuft:
   * - NACH der Kapitel-Analyse (falls Template ausgeführt wurde)
   * - ODER wenn Template übersprungen wurde (siehe Skip-Pfad oben)
   * 
   * Voraussetzung: chapters muss vorhanden sein (sonst wäre Template ausgeführt worden)
   */
  const hasChapters = Array.isArray(mergedMeta.chapters) && (mergedMeta.chapters as Array<unknown>).length > 0
  const pagesRaw = mergedMeta.pages
  const hasPages = typeof pagesRaw === 'number' && pagesRaw > 0
  if (hasChapters && !hasPages && textSource) {
    try {
      // Extrahiere alle Seitennummern aus dem Markdown-Body (Format: "--- Seite N ---")
      const pageMarkerRegex = /^---\s*Seite\s*(\d+)\s*---\s*$/gm
      const pageNumbers: number[] = []
      let match: RegExpExecArray | null
      while ((match = pageMarkerRegex.exec(textSource))) {
        const pageNo = Number(match[1])
        if (Number.isFinite(pageNo) && pageNo > 0) {
          pageNumbers.push(pageNo)
        }
      }
      
      if (pageNumbers.length > 0) {
        const maxPage = Math.max(...pageNumbers)
        mergedMeta.pages = maxPage
        bufferLog(jobId, {
          phase: 'frontmatter_repair',
          message: `Seitenzahl aus Markdown-Body rekonstruiert: ${maxPage} (gefunden: ${pageNumbers.length} Seiten-Marker)`,
          reconstructedPages: maxPage,
          foundMarkers: pageNumbers.length
        })
        try {
          await repo.traceAddEvent(jobId, {
            spanId: 'template',
            name: 'frontmatter_pages_reconstructed',
            attributes: {
              reconstructedPages: maxPage,
              foundMarkers: pageNumbers.length,
              reason: 'pages_missing_but_chapters_exist'
            }
          })
        } catch {}
      }
    } catch (error) {
      FileLogger.warn('phase-template', 'Fehler beim Rekonstruieren der Seitenzahl aus Markdown-Body', {
        jobId,
        error: error instanceof Error ? error.message : String(error)
      })
      // Fehler nicht kritisch - Frontmatter bleibt ohne pages
    }
  }

  // Zusätzliche Sicherung: interne Lücken im bestehenden Kapitel-Array schließen.
  // NICHT bei Buch-Vorlagen: Dort fehlen Einträge ohne Zusammenfassung mit Absicht, und die Seiten
  // stammen aus dem Verzeichnis. Die Lücke zu schließen, schlüge dem Kapitel davor die Seiten des
  // weggelassenen Registers zu (Befund 13.12.2026).
  if (!buchVorlage && Array.isArray(mergedMeta.chapters)) {
    schliesseSeitenluecken((mergedMeta.chapters as unknown[]).filter(
      (k): k is Record<string, unknown> => k !== null && typeof k === 'object' && !Array.isArray(k),
    ))
  }

  // Doppelte Frontmatter vermeiden: bestehenden Block am Anfang entfernen (auch mehrfach)
  if (!templateSkipped) {
    const transcriptBody = stripAllFrontmatter(textSource)
    const metaForFrontmatter = omitTranscriptFromFrontmatter(mergedMeta)
    const built = buildTransformationBody({
      meta: metaForFrontmatter,
      templateContent: picked?.templateContent,
      templateNameForParsing: picked?.templateName || preferredTemplate || (job.parameters?.template as string | undefined) || 'unknown',
    })
    const transformedBody = built.body
    const bodyOnly = transformedBody || transcriptBody
    // Trace: sichtbar machen, welche Body-Strategie gewählt wurde (ohne Inhalte zu loggen)
    try {
      await repo.traceAddEvent(jobId, {
        spanId: 'template',
        name: 'template_body_built',
        attributes: {
          strategy: built.strategy,
          hasBodyInText: typeof metaForFrontmatter.bodyInText === 'string' && metaForFrontmatter.bodyInText.trim().length > 0,
          hasTemplateContent: typeof picked?.templateContent === 'string' && picked.templateContent.trim().length > 0,
          hasTemplateMarkdownBody: typeof picked?.templateContent === 'string' && picked.templateContent.includes('\n---\n') && picked.templateContent.includes('--- systemprompt'),
        }
      })
    } catch {}
    const { createMarkdownWithFrontmatter } = await import('@/lib/markdown/compose')
    const markdown = createMarkdownWithFrontmatter(bodyOnly, metaForFrontmatter)
    // Zielordner prüfen
    try {
      await provider.getPathById(targetParentId)
    } catch {
      bufferLog(jobId, { phase: 'store_folder_missing', message: 'Zielordner nicht gefunden' })
      await repo.updateStep(jobId, 'transform_template', { status: 'failed', endedAt: new Date(), error: { message: 'Zielordner nicht gefunden (store)' } })
      await handleJobError(
        new Error('Zielordner nicht gefunden'),
        {
          jobId,
          userEmail: job.userEmail,
          jobType: job.job_type,
          fileName: job.correlation?.source?.name,
          sourceItemId: job.correlation?.source?.itemId,
        },
        repo,
        'STORE_FOLDER_NOT_FOUND',
        'template'
      )
      return {
        metadata: mergedMeta,
        status: 'failed',
        skipped: false,
      }
    }
    // WICHTIG: ZIP-Daten gehören zur Phase 1 (Extract) und wurden bereits dort hochgeladen.
    // ZIP-Daten können jedoch für Template-Information benötigt werden (z.B. Seiten-Metadaten).
    // Phase 2 speichert nur das transformierte Markdown (ohne Bilder hochzuladen).
    // Falls Phase 2 eigene Assets erzeugt, werden diese am Ende von Phase 2 gespeichert.
    // Das Shadow-Twin reichert sich von Phase zu Phase an.
    
    // ═══════════════════════════════════════════════════════════════════════════════
    // PFLICHTFELD-CONTRACT (Soft-Validation)
    // Warnt wenn Pflichtfelder für den gewählten detailViewType fehlen.
    // Kein Hard-Fail - Job läuft weiter, aber Warnung wird geloggt.
    // ═══════════════════════════════════════════════════════════════════════════════
    const detailViewType = mergedMeta.detailViewType as string | undefined
    if (detailViewType && isValidDetailViewType(detailViewType)) {
      const validation = validateMetadataForViewType(mergedMeta, detailViewType)
      
      if (!validation.isValid) {
        const warningMessage = formatValidationWarning(validation) || 
          `Pflichtfelder für ${detailViewType} fehlen: ${validation.missingRequired.join(', ')}`
        
        // Warnung loggen (kein Hard-Fail)
        bufferLog(jobId, {
          phase: 'template_validation_warning',
          message: warningMessage,
          detailViewType,
          missingRequired: validation.missingRequired,
          missingOptional: validation.missingOptional,
          presentFields: validation.presentFields,
        })
        
        FileLogger.warn('phase-template', 'Pflichtfelder für detailViewType fehlen', {
          jobId,
          detailViewType,
          missingRequired: validation.missingRequired,
        })
      }
    }
    
    // Abbruch-Waechter (Befund 23.09.2026): Ein von Hand beendeter Job darf
    // sein Ergebnis nicht mehr nach Mongo schreiben — sonst veroeffentlicht der
    // naechste Job mit anderer Vorlage dieses Ergebnis als seines.
    const abbruch = await pruefeJobNichtAbgebrochen(repo, jobId, 'transform_template')
    if (abbruch.abgebrochen) {
      try {
        await repo.updateStep(jobId, 'transform_template', {
          status: 'failed', endedAt: new Date(), error: { message: `Nicht gespeichert: ${abbruch.grund}` },
        })
      } catch {}
      return { metadata: mergedMeta, status: 'failed', skipped: false, errorMessage: abbruch.grund }
    }

    // Speichern via Modul
    // WICHTIG: Wir speichern die transformierte Datei mit Template-Namen und Sprachkürzel (z.B. Livique_Sørensen.Besprechung.de.md)
    // Diese Datei enthält Frontmatter und wird im Shadow-Twin-Verzeichnis gespeichert
    // Verwende expliziten ArtifactKey für zentrale Logik
    const saved = await saveMarkdown({ 
      ctx, 
      parentId: targetParentId, 
      fileName: uniqueName, 
      markdown,
      artifactKey, // Expliziter ArtifactKey für Transformation
      zipArchives: undefined, // Keine ZIP-Daten für Bild-Upload - Bilder wurden bereits in Phase 1 hochgeladen
      jobId,
      // `llm_model` im Frontmatter: nur, was der Secretary fuer diesen Lauf genannt hat (K5-Nachtrag 2.102.0).
      llmModel: transformLlmModel,
      // Antwort eines Agenten: `generated_by` nennt ihn (Twin-Datei-Contract §6), nicht die Pipeline.
      generatedBy: args.vorgelegt ? erzeugerAus(args.vorgelegt.marke.modell) : undefined,
    })
    savedItemId = saved.savedItemId
    bufferLog(jobId, {
      phase: 'template_save',
      message: `Transformierte Markdown-Datei gespeichert: ${uniqueName}`,
      savedItemId,
      fileName: uniqueName,
      targetParentId,
      markdownLength: markdown.length,
      hasFrontmatter: markdown.trimStart().startsWith('---')
    })
    await repo.appendMeta(jobId, metaForFrontmatter, 'template_transform')
  }

  // Final: Template zuverlässig abschließen (keine Hänger)
  try {
    if (!templateSkipped) {
      await repo.updateStep(jobId, 'transform_template', { status: 'completed', endedAt: new Date(), details: { source: 'primary' } })
      templateCompletedMarked = true
    }
  } finally {
    // Falls der Step weder failed noch completed gesetzt wurde, hier abschließen
    try {
      const latest = await repo.get(jobId)
      const st = Array.isArray(latest?.steps) ? latest!.steps!.find(s => s?.name === 'transform_template') : undefined
      if (!templateCompletedMarked && (!st || (st.status !== 'completed' && st.status !== 'failed'))) {
        await repo.updateStep(jobId, 'transform_template', { status: 'completed', endedAt: new Date(), details: { source: 'fallback' } })
      }
    } catch {}
    try { await repo.traceAddEvent(jobId, { spanId: 'template', name: 'template_step_completed' }) } catch {}
    
    // SSE-Event: Template-Phase abgeschlossen
    try {
      getJobEventBus().emitUpdate(job.userEmail, {
        type: 'job_update',
        jobId,
        status: 'running',
        phase: 'transform',
        progress: 90,
        updatedAt: new Date().toISOString(),
        message: 'Artefakt gespeichert',
        jobType: job.job_type,
        fileName: job.correlation?.source?.name,
        sourceItemId: job.correlation?.source?.itemId,
      })
    } catch {}
  }

  // WICHTIG: Bilder-Verarbeitung wurde in Phase 1 (Extract) verschoben
  // Die Bilder werden beim Extract erstellt und sollten dort auch gespeichert werden
  // Daher wird die Bild-Verarbeitung hier nicht mehr durchgeführt

  // ============================================================================
  // COVER-BILD-GENERIERUNG (optional, wenn generateCoverImage=true)
  // ============================================================================
  // Nur ausführen wenn:
  // 1. generateCoverImage ist true (Job-Parameter)
  // 2. Transformation wurde ausgeführt (nicht übersprungen)
  // 3. Noch kein coverImageUrl vorhanden ODER force-Policy
  // ============================================================================
  // E16/F3: Bei einer internen Datei entsteht kein Cover (es ginge in die oeffentliche
  // Medienablage); uebersprungen mit Grund in Job-Log und Trace, nicht gescheitert.
  const coverGesperrt = args.generateCoverImage && !templateSkipped && savedItemId
    ? await coverGesperrtProtokolliert({ job, library, repo, log: (e) => bufferLog(jobId, e) })
    : false
  if (args.generateCoverImage && !templateSkipped && savedItemId && !coverGesperrt) {
    // WICHTIG: Bei paralleler Ausführung (route.ts + start/route.ts) kann es sein,
    // dass ein anderer Prozess bereits ein Cover-Bild generiert hat.
    // Daher: Frische Prüfung aus MongoDB, ob coverImageUrl inzwischen gesetzt wurde.
    let existingCoverImage = mergedMeta.coverImageUrl as string | undefined
    try {
      const freshJob = await repo.get(jobId)
      const freshMeta = freshJob?.cumulativeMeta as Record<string, unknown> | undefined
      if (freshMeta?.coverImageUrl && typeof freshMeta.coverImageUrl === 'string') {
        existingCoverImage = freshMeta.coverImageUrl
        bufferLog(jobId, {
          phase: 'cover_image_generation_race_check',
          message: 'Frische Prüfung: Cover-Bild wurde von anderem Prozess bereits gesetzt',
          coverImageUrl: existingCoverImage,
        })
      }
    } catch (error) {
      // Frische Prüfung fehlgeschlagen - mit lokalen Daten fortfahren
      bufferLog(jobId, {
        phase: 'cover_image_generation_race_check_error',
        message: 'Frische Prüfung fehlgeschlagen - fahre mit lokalen Daten fort',
        error: error instanceof Error ? error.message : String(error),
      })
    }
    
    const shouldGenerate = policies.metadata === 'force' || !existingCoverImage
    
    if (shouldGenerate) {
      const title = (mergedMeta.title as string | undefined) || ''
      const summary = (mergedMeta.summary as string | undefined) || ''
      
      // Mindestens Title oder Summary muss vorhanden sein
      if (title || summary) {
        bufferLog(jobId, {
          phase: 'cover_image_generation_start',
          message: 'Starte Cover-Bild-Generierung',
          hasTitle: !!title,
          hasSummary: !!summary,
          forceOverride: policies.metadata === 'force',
          existingCoverImage: existingCoverImage || null,
        })
        
        try {
          // SSE-Event: Cover-Bild wird generiert
          try {
            getJobEventBus().emitUpdate(job.userEmail, {
              type: 'job_update',
              jobId,
              status: 'running',
              phase: 'transform',
              progress: 92,
              updatedAt: new Date().toISOString(),
              message: 'Cover-Bild wird generiert...',
              jobType: job.job_type,
              fileName: job.correlation?.source?.name,
              sourceItemId: job.correlation?.source?.itemId,
            })
          } catch {}
          
          // Prompt erstellen via zentrale Utility
          // Priorität: 1. Template-Frontmatter, 2. Job-Parameter, 3. Library-Config, 4. Standard-Prompt
          const { buildCoverImagePrompt } = await import('@/lib/cover-image/prompt-builder')
          const frontmatterCoverImagePrompt = (mergedMeta.coverImagePrompt as string | undefined)
          
          const promptResult = buildCoverImagePrompt({
            frontmatterPrompt: frontmatterCoverImagePrompt,
            jobParameterPrompt: args.coverImagePrompt,
            libraryConfigPrompt: args.libraryConfig?.coverImagePrompt,
            title,
            summary,
          })
          
          const finalPrompt = promptResult.prompt
          
          // Secretary Service direkt aufrufen (gleiche Logik wie der Proxy /api/secretary/text2image/generate)
          // Library-spezifische Overrides haben Vorrang (Desktop-Modus)
          const { getSecretaryConfig } = await import('@/lib/env')
          const envConfig = getSecretaryConfig()
          const coverBaseUrl = args.libraryConfig?.apiUrl || envConfig.baseUrl
          const coverApiKey = args.libraryConfig?.apiKey || envConfig.apiKey
          
          if (!coverBaseUrl) {
            throw new Error('Cover-Bild-Generierung: SECRETARY_SERVICE_URL ist nicht konfiguriert')
          }
          if (!coverApiKey) {
            throw new Error('Cover-Bild-Generierung: SECRETARY_SERVICE_API_KEY ist nicht konfiguriert')
          }
          
          // URL: baseUrl enthält bereits /api, daher nur /text2image/generate anhängen
          const text2imageUrl = `${coverBaseUrl}/text2image/generate`
          
          bufferLog(jobId, {
            phase: 'cover_image_generation',
            message: 'Rufe Secretary Service für Bildgenerierung auf',
            url: text2imageUrl,
            promptLength: finalPrompt.length,
            // Prompt für Debugging loggen (erste 500 Zeichen)
            promptPreview: finalPrompt.substring(0, 500),
          })
          
          // Trace-Event für Cover-Bild-Anfrage
          try {
            await repo.traceAddEvent(jobId, {
              spanId: 'template',
              name: 'cover_image_request',
              attributes: {
                url: text2imageUrl,
                promptLength: finalPrompt.length,
                promptPreview: finalPrompt.substring(0, 300),
                title: title.substring(0, 100),
                summaryLength: summary.length,
              },
            })
          } catch {}
          
          const response = await fetch(text2imageUrl, {
            method: 'POST',
            headers: {
              // Welle K1: Library, Job und Quelldatei an die Metrik des Secretary.
              ...jobKorrelationsHeader(job),
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${coverApiKey}`,
              'X-Secretary-Api-Key': coverApiKey,
            },
            body: JSON.stringify({
              prompt: finalPrompt,
              size: '1024x1024',
              quality: 'standard',
              n: 1,
              useCache: false, // Keine Cache für Job-Generierung
            }),
          })
          
          // Welle K4: Verbrauch des Cover-Bilds je Job ablegen.
          await erfasseVerbrauchAusAntwort(response, jobKorrelationsHeader(job), 'cover')
          if (!response.ok) {
            const errorText = await response.text()
            throw new Error(`Cover-Bild-Generierung fehlgeschlagen: HTTP ${response.status} - ${errorText}`)
          }
          
          // Secretary Service Response-Format:
          // { status: 'success', data: { image_base64: string, image_format: string, size: string, images?: [...] } }
          const result = await response.json() as { 
            status: string
            data?: {
              image_base64?: string
              image_format?: string
              images?: Array<{ image_base64: string; image_format: string }>
            }
            error?: { code: string; message: string }
          }
          
          // Fehlerprüfung
          if (result.status === 'error' || result.error) {
            throw new Error(`Cover-Bild-Generierung: ${result.error?.message || 'Unbekannter Fehler'}`)
          }
          
          if (!result.data) {
            throw new Error('Cover-Bild-Generierung: Keine data in API-Antwort')
          }
          
          // Bild-Daten extrahieren (einzelnes Bild oder erstes aus Array)
          const imageBase64 = result.data.images?.[0]?.image_base64 || result.data.image_base64
          if (!imageBase64) {
            throw new Error('Cover-Bild-Generierung: Keine Bilddaten (image_base64) in API-Antwort')
          }
          
          // Base64-Daten zu Buffer konvertieren
          const imageBuffer = Buffer.from(imageBase64, 'base64')
          
          // Dateiname generieren
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
          const coverFileName = `cover_generated_${timestamp}.png`
          
          // Bild via ShadowTwinService hochladen
          const service = await ShadowTwinService.create({
            library,
            userEmail: job.userEmail,
            sourceId: sourceItemId,
            sourceName: job.correlation?.source?.name || baseName,
            parentId: targetParentId,
          })
          
          // uploadCoverImageAndPatchFrontmatter verwenden
          const uploadResult = await service.uploadCoverImageAndPatchFrontmatter({
            buffer: imageBuffer,
            fileName: coverFileName,
            mimeType: 'image/png',
            kind: 'transformation',
            targetLanguage: lang,
            templateName: usedTemplate,
          })
          
          // Metadaten aktualisieren
          // WICHTIG: Verwende resolvedUrl (Azure-URL) statt fragment.name,
          // damit die URLs direkt in der Galerie funktionieren.
          mergedMeta.coverImageUrl = uploadResult.fragment.resolvedUrl || uploadResult.fragment.name
          if (uploadResult.thumbnailFragment) {
            mergedMeta.coverThumbnailUrl =
              uploadResult.thumbnailFragment.resolvedUrl || uploadResult.thumbnailFragment.name
          }

          bufferLog(jobId, {
            phase: 'cover_image_generation_success',
            message: 'Cover-Bild erfolgreich generiert und gespeichert',
            fileName: uploadResult.fragment.name,
            resolvedUrl: uploadResult.fragment.resolvedUrl,
            artifactId: uploadResult.artifactId,
          })
          
          try {
            await repo.traceAddEvent(jobId, {
              spanId: 'template',
              name: 'cover_image_generated',
              attributes: {
                fileName: uploadResult.fragment.name,
                resolvedUrl: uploadResult.fragment.resolvedUrl,
                promptLength: finalPrompt.length,
                // Prompt-Preview für Debugging im Trace
                promptPreview: finalPrompt.substring(0, 200),
                title: title.substring(0, 100),
                artifactId: uploadResult.artifactId,
              },
            })
          } catch {}
          
          // Meta im Job aktualisieren
          // WICHTIG: Verwende resolvedUrl (Azure-URL) statt fragment.name
          await repo.appendMeta(
            jobId,
            {
              coverImageUrl: uploadResult.fragment.resolvedUrl || uploadResult.fragment.name,
              ...(uploadResult.thumbnailFragment
                ? {
                    coverThumbnailUrl:
                      uploadResult.thumbnailFragment.resolvedUrl ||
                      uploadResult.thumbnailFragment.name,
                  }
                : {}),
            },
            'cover_image'
          )
          
          // SSE-Event: Cover-Bild generiert
          try {
            getJobEventBus().emitUpdate(job.userEmail, {
              type: 'job_update',
              jobId,
              status: 'running',
              phase: 'transform',
              progress: 95,
              updatedAt: new Date().toISOString(),
              message: 'Cover-Bild generiert',
              jobType: job.job_type,
              fileName: job.correlation?.source?.name,
              sourceItemId: job.correlation?.source?.itemId,
            })
          } catch {}
          
        } catch (error) {
          // Cover-Bild-Fehler = Job-Fehler (kein Fallback)
          const errorMessage = error instanceof Error ? error.message : String(error)
          
          FileLogger.error('phase-template', 'Cover-Bild-Generierung fehlgeschlagen', {
            jobId,
            error: errorMessage,
          })
          
          bufferLog(jobId, {
            phase: 'cover_image_generation_failed',
            message: errorMessage,
          })
          
          try {
            await repo.traceAddEvent(jobId, {
              spanId: 'template',
              name: 'cover_image_failed',
              attributes: {
                error: errorMessage,
              },
            })
          } catch {}
          
          // Job als failed markieren
          await repo.updateStep(jobId, 'transform_template', { status: 'failed', endedAt: new Date() })
          await handleJobError(
            new Error(`Cover-Bild-Generierung fehlgeschlagen: ${errorMessage}`),
            {
              jobId,
              userEmail: job.userEmail,
              jobType: job.job_type,
              fileName: job.correlation?.source?.name,
              sourceItemId: job.correlation?.source?.itemId,
            },
            repo,
            'cover_image_failed',
            'template'
          )
          
          return {
            metadata: mergedMeta,
            savedItemId,
            status: 'failed',
            skipped: false,
            errorMessage: `Cover-Bild-Generierung fehlgeschlagen: ${errorMessage}`,
          }
        }
      } else {
        // Kein Title und Summary → Warnung, aber kein Fehler
        bufferLog(jobId, {
          phase: 'cover_image_generation_skipped',
          message: 'Cover-Bild-Generierung übersprungen: Kein Titel und keine Zusammenfassung verfügbar',
        })
        
        try {
          await repo.traceAddEvent(jobId, {
            spanId: 'template',
            name: 'cover_image_skipped',
            attributes: {
              reason: 'no_title_and_no_summary',
            },
          })
        } catch {}
      }
    } else {
      // Bild existiert bereits
      bufferLog(jobId, {
        phase: 'cover_image_generation_skipped',
        message: 'Cover-Bild-Generierung übersprungen: Bild existiert bereits',
        existingCoverImage,
      })
    }
  }

  return {
    metadata: mergedMeta,
    savedItemId,
    status: templateStatus,
    skipped: templateSkipped,
  }
}

function omitTranscriptFromFrontmatter(meta: Record<string, unknown>): Record<string, unknown> {
  // WICHTIG:
  // Das Transkript existiert bereits als eigenes Artefakt (`*.de.md`).
  // In der Transformationsdatei (`*.{template}.de.md`) erzeugt ein zusätzliches `transcript` Feld
  // nur Duplikate (und wirkt so, als wäre der Body nicht transformiert).
  const next: Record<string, unknown> = { ...meta }
  delete next['transcript']
  return next
}




