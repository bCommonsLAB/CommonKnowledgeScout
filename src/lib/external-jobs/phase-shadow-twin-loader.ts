/**
 * @fileoverview Shadow-Twin-Markdown-Loader für Phasen-Orchestrierung
 *
 * @description
 * Lädt Shadow-Twin-Markdown-Dateien und parst Frontmatter. Konsolidiert die wiederholte
 * Logik aus Start-Route und Callback-Route für einheitliche Verwendung in Template- und
 * Ingest-Phasen.
 *
 * WICHTIG - DETERMINISTISCHE QUELLENWAHL:
 * ========================================
 * Die Funktion `loadShadowTwinMarkdown()` erfordert einen expliziten `purpose` Parameter,
 * der bestimmt, welche Quelle geladen wird:
 *
 * - `'forTemplateTransformation'`: Lädt das TRANSKRIPT (Phase 1 Ergebnis)
 *   → Verwendung: Wenn die Template-Phase AUSGEFÜHRT wird
 *   → Logik: Der Transformer darf NIEMALS seine eigenen Daten als Quelle verwenden
 *
 * - `'forIngestOrPassthrough'`: Lädt die TRANSFORMATION (Phase 2 Ergebnis)
 *   → Verwendung: Für Ingest-Phase oder wenn Template übersprungen wird
 *   → Logik: Ingest braucht das transformierte Markdown mit Metadaten
 *
 * Diese explizite Unterscheidung verhindert den Bug, dass bei Re-Transformation
 * die vorherige (möglicherweise fehlerhafte) Transformation als Quelle verwendet wird.
 *
 * @module external-jobs
 */

import type { RequestContext } from '@/types/external-jobs'
import type { StorageProvider } from '@/lib/storage/types'
import { parseSecretaryMarkdownStrict } from '@/lib/secretary/response-parser'
import { FileLogger } from '@/lib/debug/logger'
import { resolveArtifact } from '@/lib/shadow-twin/artifact-resolver'
import { buildArtifactName } from '@/lib/shadow-twin/artifact-naming'
import { isMongoShadowTwinId, parseMongoShadowTwinId } from '@/lib/shadow-twin/mongo-shadow-twin-id'
import { ShadowTwinService } from '@/lib/shadow-twin/store/shadow-twin-service'
import { getShadowTwinConfig } from '@/lib/shadow-twin/shadow-twin-config'
import { LibraryService } from '@/lib/services/library-service'
import type { Library } from '@/types/library'
import { gleicheEinsZuEinsKopieAb, istEinsZuEinsKopie } from '@/lib/external-jobs/eins-zu-eins-kopie'

/** Traegt einen Fehler des Kopie-Abgleichs am Prio-0-Rueckfall vorbei (laut statt Prio 1). */
class KopieAbgleichFehler extends Error {
  constructor(readonly ursache: unknown) {
    super(ursache instanceof Error ? ursache.message : String(ursache))
  }
}

/**
 * DETERMINISTISCHE QUELLENWAHL - Purpose Enum
 *
 * Der `purpose` Parameter ist REQUIRED und bestimmt die Quellenstrategie:
 *
 * @example
 * // Template-Phase wird AUSGEFÜHRT → braucht Transkript als Quelle
 * loadShadowTwinMarkdown(ctx, provider, 'forTemplateTransformation')
 *
 * @example
 * // Ingest-Phase oder Template übersprungen → braucht transformierte Datei
 * loadShadowTwinMarkdown(ctx, provider, 'forIngestOrPassthrough')
 */
export type ShadowTwinLoadPurpose =
  /**
   * Lädt das TRANSKRIPT (Phase 1 Ergebnis).
   *
   * Verwendung: Wenn die Template-Phase AUSGEFÜHRT wird.
   *
   * WICHTIG: Der Transformer darf NIEMALS seine eigenen Daten als Quelle verwenden!
   * Andernfalls würde eine fehlerhafte Transformation (z.B. nur Summary) bei
   * Re-Transformation wieder als Input dienen → Garbage In, Garbage Out.
   */
  | 'forTemplateTransformation'

  /**
   * Lädt die TRANSFORMATION (Phase 2 Ergebnis), Fallback: Transkript.
   *
   * Verwendung:
   * - Ingest-Phase: Braucht das transformierte Markdown mit Metadaten
   * - Template übersprungen: Bestehendes Ergebnis wird an nächste Phase weitergegeben
   */
  | 'forIngestOrPassthrough'

export interface ShadowTwinMarkdownResult {
  markdown: string
  meta: Record<string, unknown>
  fileId: string
  fileName: string
  /**
   * Welche Art von Artefakt wurde geladen?
   * Hilft beim Debugging und bei der Verifizierung der Quellenwahl.
   */
  loadedArtifactKind: 'transcript' | 'transformation'
}

/**
 * Lädt Shadow-Twin-Markdown-Datei und parst Frontmatter.
 *
 * WICHTIG - DETERMINISTISCHE QUELLENWAHL:
 * Der `purpose` Parameter ist REQUIRED und bestimmt, welche Quelle geladen wird.
 * Siehe `ShadowTwinLoadPurpose` für Details.
 *
 * @param ctx Request-Kontext
 * @param provider Storage-Provider
 * @param purpose REQUIRED - Bestimmt ob Transkript oder Transformation geladen wird
 * @returns Shadow-Twin-Markdown-Daten oder null wenn nicht gefunden
 *
 * @example
 * // Template-Phase wird AUSGEFÜHRT → braucht Transkript
 * const source = await loadShadowTwinMarkdown(ctx, provider, 'forTemplateTransformation')
 *
 * @example
 * // Ingest-Phase → braucht transformierte Datei
 * const source = await loadShadowTwinMarkdown(ctx, provider, 'forIngestOrPassthrough')
 */
/**
 * Ist die QUELLDATEI selbst Markdown (dann ist sie der Text, kein Transkript noetig)?
 * Entscheidend ist der Dateiname. `mediaType: 'markdown'` / `job_type: 'text'` allein
 * reichen nicht: Die Bruecke legt Template-Jobs auf PDFs ebenfalls als Text-Job an
 * (`enqueueTemplateOnTextJob`), die Quelle bleibt dabei eine PDF.
 */
export function istMarkdownQuelle(args: { name: string; mediaType?: string; jobType?: string }): boolean {
  const name = args.name.toLowerCase()
  if (/\.(md|markdown)$/.test(name)) return true
  const hatAndereEndung = /\.[a-z0-9]{2,5}$/.test(name)
  // Ohne erkennbare Endung gilt die Angabe des Jobs.
  return !hatAndereEndung && (args.mediaType === 'markdown' || args.jobType === 'text')
}

export async function loadShadowTwinMarkdown(
  ctx: RequestContext,
  provider: StorageProvider,
  purpose: ShadowTwinLoadPurpose
): Promise<ShadowTwinMarkdownResult | null> {
  const { jobId, job } = ctx
  const lang = (job.correlation.options?.targetLanguage as string | undefined) || 'de'
  const parentId = job.correlation?.source?.parentId || 'root'
  const originalName = job.correlation.source?.name || 'output'
  const sourceItemId = job.correlation?.source?.itemId || 'unknown'
  const sourceMediaType = job.correlation?.source?.mediaType
  const isMarkdownSource = istMarkdownQuelle({ name: originalName, mediaType: sourceMediaType, jobType: job.job_type })
  if (!isMarkdownSource && (sourceMediaType === 'markdown' || job.job_type === 'text')) {
    // Befund 10.10.2026 (Job 4e25acc5, Bruecke transformation_starten auf eine PDF): der Job war als
    // Text/Markdown angelegt, die Quelle ist aber eine PDF. Die Regel „Markdown-Quelle = Quelldatei
    // lesen" haette die PDF-Bytes (2,6 MB „%PDF-1.4…") an den Transformer geschickt. Laut sagen, Transkript nehmen.
    FileLogger.warn('phase-shadow-twin-loader', 'Job als Text/Markdown angelegt, Quelle ist aber keine Markdown-Datei — Transkript aus dem Twin wird verwendet', {
      jobId, sourceItemId, sourceName: originalName, sourceMediaType, jobType: job.job_type,
    })
  }
  // Bilder haben kein Transkript — die Transformation wird direkt vom Image-Analyzer erzeugt
  const isImageSource = sourceMediaType === 'image' || job.job_type === 'image'
  const templateName = job.parameters?.template as string | undefined

  // ============================================================================
  // DETERMINISTISCHE QUELLENWAHL basierend auf `purpose`
  // ============================================================================
  //
  // forTemplateTransformation:
  //   → Lädt TRANSKRIPT (Phase 1 Ergebnis)
  //   → Der Transformer darf NIEMALS seine eigenen Daten als Quelle verwenden!
  //
  // forIngestOrPassthrough:
  //   → Lädt TRANSFORMATION (Phase 2 Ergebnis), Fallback: Transkript
  //   → Ingest braucht das transformierte Markdown mit Metadaten
  //
  // ============================================================================

  FileLogger.info('phase-shadow-twin-loader', 'Shadow-Twin-Markdown laden', {
    jobId,
    purpose,
    parentId,
    sourceName: originalName,
    lang,
    templateName: templateName || null,
    hasShadowTwinState: !!job.shadowTwinState,
    hasTransformedId: !!job.shadowTwinState?.transformed?.id,
    hasTranscriptFiles: Array.isArray(job.shadowTwinState?.transcriptFiles) && job.shadowTwinState!.transcriptFiles!.length > 0,
  })

  // ============================================================================
  // QUELLEN-STRATEGIE basierend auf purpose
  // ============================================================================

  if (purpose === 'forTemplateTransformation') {
    // =========================================================================
    // TRANSKRIPT LADEN (für Template-Transformation)
    // =========================================================================
    //
    // WICHTIG: Der Transformer darf NIEMALS seine eigenen Daten als Quelle verwenden!
    // Wir laden EXPLIZIT das Transkript (Phase 1 Ergebnis).
    //
    // Prioritäten:
    // 1. shadowTwinState.transcriptFiles[0] (direkt aus Job-State)
    // 2. ShadowTwinService.getMarkdown({ kind: 'transcript' })
    // 3. resolveArtifact mit preferredKind: 'transcript'
    //
    // =========================================================================

    // Bilder haben kein Transkript — die Transformation wird vom Image-Analyzer erzeugt.
    // Für forTemplateTransformation gibt es hier nichts zu laden.
    if (isImageSource) {
      FileLogger.info('phase-shadow-twin-loader', 'Image-Quelle: kein Transkript vorhanden (Transformation via Image-Analyzer)', {
        jobId, purpose, sourceItemId, sourceName: originalName,
      })
      return null
    }

    // Priorität 0: Bei Markdown-Quellen IMMER die aktuelle Quelldatei bevorzugen.
    // Grund: shadowTwinState/transcript kann veraltet sein (extract wurde übersprungen).
    // Dadurch würden Composite-Änderungen (_source_files) nicht wirksam.
    if (isMarkdownSource && sourceItemId) {
      FileLogger.info('phase-shadow-twin-loader', 'Markdown-Quelle als primäre Transkript-Quelle verwenden', {
        jobId,
        purpose,
        sourceItemId,
        sourceName: originalName,
        sourceMediaType,
      })

      const result = await loadMarkdownById(ctx, provider, sourceItemId, originalName, originalName, lang, sourceItemId, parentId)
      if (result) {
        if (result.meta?.kind === 'composite-transcript') {
          FileLogger.info('phase-shadow-twin-loader', 'Composite-Transcript erkannt, starte Resolution', {
            jobId,
            sourceItemId,
            sourceName: originalName,
          })

          try {
            const { resolveCompositeTranscript } = await import('@/lib/creation/composite-transcript')
            const resolved = await resolveCompositeTranscript({
              libraryId: job.libraryId,
              userEmail: job.userEmail,
              targetLanguage: lang,
              compositeMarkdown: result.markdown,
              parentId,
              compositeFileName: originalName,
              compositeSourceId: sourceItemId,
            })
            // Welle E: Quellen der Sammeldatei am Twin vermerken — damit
            // `abhaengige_dokumente` sie nach einer Korrektur ohne Scan findet.
            const { merkeSammeldateiQuellen } = await import('@/lib/shadow-twin/sammeldatei-abhaengigkeit')
            await merkeSammeldateiQuellen({
              libraryId: job.libraryId, userEmail: job.userEmail, sourceId: sourceItemId,
              sourceName: originalName, parentId, quellenIds: resolved.sourceIds,
            })

            if (resolved.unresolvedSources.length > 0) {
              FileLogger.warn('phase-shadow-twin-loader', 'Composite: Nicht alle Quellen aufgelöst', {
                jobId,
                unresolvedSources: resolved.unresolvedSources,
              })

              const message = `Composite-Transcript unvollständig: Quelle(n) nicht aufgelöst: ${resolved.unresolvedSources.join(', ')}`
              FileLogger.error('phase-shadow-twin-loader', message, {
                jobId,
                unresolvedSources: resolved.unresolvedSources,
              })
              throw new Error(message)
            }

            const resolvedMeta = parseSecretaryMarkdownStrict(resolved.markdown)
            return {
              markdown: resolved.markdown,
              meta: (resolvedMeta?.meta as Record<string, unknown>) ?? result.meta,
              fileId: result.fileId,
              fileName: result.fileName,
              loadedArtifactKind: 'transcript' as const,
            }
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            if (message.includes('Composite-Transcript unvollständig')) {
              throw error
            }
            FileLogger.error('phase-shadow-twin-loader', 'Composite-Resolution fehlgeschlagen, verwende Original', {
              jobId,
              error: message,
            })
          }
        }

        // Welle Q1: Datei mit `original_url` — das Transkript ihres Originals am Twin
        // geht als Material mit (Volltext), das Frontmatter bleibt das der Datei.
        const { materialMitVolltext } = await import('@/lib/volltext/volltext-material')
        const material = await materialMitVolltext({ libraryId: job.libraryId, sourceId: sourceItemId, markdown: result.markdown, meta: result.meta })
        if (material.volltext) {
          FileLogger.info('phase-shadow-twin-loader', 'Volltext des Originals als Material angehaengt', { jobId, sourceItemId })
        }
        return { ...result, markdown: material.markdown, loadedArtifactKind: 'transcript' as const }
      }
    }

    // Priorität 1: Direkt aus shadowTwinState.transcriptFiles
    const transcriptFiles = job.shadowTwinState?.transcriptFiles
    if (Array.isArray(transcriptFiles) && transcriptFiles.length > 0) {
      const firstTranscript = transcriptFiles[0]
      const transcriptId = typeof firstTranscript?.id === 'string' ? firstTranscript.id : null
      const transcriptName = typeof firstTranscript?.metadata?.name === 'string' ? firstTranscript.metadata.name : null

      if (transcriptId) {
        FileLogger.info('phase-shadow-twin-loader', 'Transkript aus shadowTwinState.transcriptFiles laden', {
          jobId,
          purpose,
          transcriptId,
          transcriptName,
        })

        const result = await loadMarkdownById(ctx, provider, transcriptId, transcriptName, originalName, lang, sourceItemId, parentId)
        if (result) {
          return { ...result, loadedArtifactKind: 'transcript' }
        }
        // Falls Laden fehlschlägt, versuche Fallback
      }
    }

    // Priorität 2: ShadowTwinService (Mongo-Store)
    try {
      const library = await LibraryService.getInstance().getLibrary(job.userEmail, job.libraryId)
      if (library) {
        const service = new ShadowTwinService({
          library,
          userEmail: job.userEmail,
          sourceId: sourceItemId,
          sourceName: originalName,
          parentId,
          provider,
        })

        // EXPLIZIT Transkript anfordern (NICHT Transformation!)
        const transcriptResult = await service.getMarkdown({
          kind: 'transcript',
          targetLanguage: lang,
        })

        if (transcriptResult) {
          FileLogger.info('phase-shadow-twin-loader', 'Transkript über ShadowTwinService geladen', {
            jobId,
            purpose,
            fileId: transcriptResult.id,
            fileName: transcriptResult.name,
            markdownLength: transcriptResult.markdown.length,
          })

          const parsed = parseSecretaryMarkdownStrict(transcriptResult.markdown)
          const meta = (parsed?.meta && typeof parsed.meta === 'object' && !Array.isArray(parsed.meta))
            ? (parsed.meta as Record<string, unknown>)
            : {}

          return {
            markdown: transcriptResult.markdown,
            meta,
            fileId: transcriptResult.id,
            fileName: transcriptResult.name,
            loadedArtifactKind: 'transcript',
          }
        }
      }
    } catch (error) {
      FileLogger.warn('phase-shadow-twin-loader', 'Fehler beim Laden des Transkripts über ShadowTwinService', {
        jobId,
        purpose,
        error: error instanceof Error ? error.message : String(error),
      })
    }

    // Priorität 3: resolveArtifact mit preferredKind: 'transcript'
    const resolved = await resolveArtifact(provider, {
      sourceItemId,
      sourceName: originalName,
      parentId,
      targetLanguage: lang,
      preferredKind: 'transcript',
    })

    if (resolved) {
      FileLogger.info('phase-shadow-twin-loader', 'Transkript über resolveArtifact geladen', {
        jobId,
        purpose,
        fileId: resolved.fileId,
        fileName: resolved.fileName,
      })

      const result = await loadMarkdownById(ctx, provider, resolved.fileId, resolved.fileName, originalName, lang, sourceItemId, parentId)
      if (result) {
        return { ...result, loadedArtifactKind: 'transcript' }
      }
    }

    // Priorität 4: Fallback für Markdown-Quellen
    // Bei Markdown-Dateien ist die Quelldatei selbst das "Transkript" - 
    // kein separates Artefakt erforderlich
    if (isMarkdownSource && sourceItemId) {
      FileLogger.info('phase-shadow-twin-loader', 'Markdown-Quelle als Transkript-Fallback verwenden', {
        jobId,
        purpose,
        sourceItemId,
        sourceName: originalName,
        sourceMediaType,
      })
      
      // Lade die Quelldatei direkt als "Transkript"
      const result = await loadMarkdownById(ctx, provider, sourceItemId, originalName, originalName, lang, sourceItemId, parentId)
      if (result) {
        // Composite-Transcript erkennen und dynamisch auflösen:
        // Wenn kind=composite-transcript im Frontmatter steht, enthält die Datei
        // nur Wiki-Links. Die Transkripte werden aus den Shadow-Twins geladen
        // und die geflachte Version wird im Speicher erzeugt (nie persistiert).
        if (result.meta?.kind === 'composite-transcript') {
          FileLogger.info('phase-shadow-twin-loader', 'Composite-Transcript erkannt, starte Resolution', {
            jobId,
            sourceItemId,
            sourceName: originalName,
          })

          try {
            const { resolveCompositeTranscript } = await import('@/lib/creation/composite-transcript')
            const resolved = await resolveCompositeTranscript({
              libraryId: job.libraryId,
              userEmail: job.userEmail,
              targetLanguage: lang,
              compositeMarkdown: result.markdown,
              parentId,
              compositeFileName: originalName,
              compositeSourceId: sourceItemId,
            })
            // Welle E: Quellen der Sammeldatei am Twin vermerken — damit
            // `abhaengige_dokumente` sie nach einer Korrektur ohne Scan findet.
            const { merkeSammeldateiQuellen } = await import('@/lib/shadow-twin/sammeldatei-abhaengigkeit')
            await merkeSammeldateiQuellen({
              libraryId: job.libraryId, userEmail: job.userEmail, sourceId: sourceItemId,
              sourceName: originalName, parentId, quellenIds: resolved.sourceIds,
            })

            if (resolved.unresolvedSources.length > 0) {
              FileLogger.warn('phase-shadow-twin-loader', 'Composite: Nicht alle Quellen aufgelöst', {
                jobId,
                unresolvedSources: resolved.unresolvedSources,
              })

              // Harte Validierung: Alle referenzierten Quellen müssen aufgelöst sein.
              // Sonst läuft die Template-Phase mit unvollständigem Kontext weiter.
              const message = `Composite-Transcript unvollständig: Quelle(n) nicht aufgelöst: ${resolved.unresolvedSources.join(', ')}`
              FileLogger.error('phase-shadow-twin-loader', message, {
                jobId,
                unresolvedSources: resolved.unresolvedSources,
              })
              throw new Error(message)
            }

            // Geflachtes Markdown mit geparsten Meta-Daten zurückgeben
            const resolvedMeta = parseSecretaryMarkdownStrict(resolved.markdown)
            return {
              markdown: resolved.markdown,
              meta: (resolvedMeta?.meta as Record<string, unknown>) ?? result.meta,
              fileId: result.fileId,
              fileName: result.fileName,
              loadedArtifactKind: 'transcript' as const,
            }
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            if (message.includes('Composite-Transcript unvollständig')) {
              throw error
            }
            FileLogger.error('phase-shadow-twin-loader', 'Composite-Resolution fehlgeschlagen, verwende Original', {
              jobId,
              error: message,
            })
            // Fallback: Original-Markdown verwenden (mit Wiki-Links)
          }
        }

        return { ...result, loadedArtifactKind: 'transcript' }
      }
    }

    // Priorität 5: Sprach-toleranter Transkript-Fallback (sprach-neutrales Modell).
    // Ein Transkript ist die Originalsprache des Dokuments (rohes OCR/Extraktion) und damit
    // sprach-neutral — die Zielsprache betrifft nur die AUSGABE der Transformation, nicht die
    // EINGABE. Falls die vorherigen Prioritäten kein Transkript geliefert haben (z.B. weil oben
    // die Library-Auflösung scheiterte oder Altdaten unter einer anderen Sprache liegen), laden
    // wir das vorhandene Transkript explizit über das Repo.
    // KEIN stiller Fallback: Verwendung wird geloggt (siehe no-silent-fallbacks.mdc).
    try {
      const { getAllArtifacts } = await import('@/lib/repositories/shadow-twin-repo')
      const all = await getAllArtifacts({ libraryId: job.libraryId, sourceId: sourceItemId })
      const transcripts = all.filter((a) => a.kind === 'transcript')

      if (transcripts.length > 0) {
        const library = await LibraryService.getInstance().getLibrary(job.userEmail, job.libraryId)
        if (library) {
          const service = new ShadowTwinService({
            library,
            userEmail: job.userEmail,
            sourceId: sourceItemId,
            sourceName: originalName,
            parentId,
            provider,
          })

          // Sprach-neutral: getMarkdown ignoriert die Sprache für Transkripte (ein Record pro Quelle).
          const transcriptResult = await service.getMarkdown({
            kind: 'transcript',
            targetLanguage: lang,
          })

          if (transcriptResult) {
            FileLogger.info('phase-shadow-twin-loader', 'Transkript-Sprach-Fallback verwendet (sprach-neutrales Transkript als Transformations-Eingabe)', {
              jobId,
              purpose,
              sourceItemId,
              requestedLanguage: lang,
              availableTranscripts: transcripts.length,
              fileId: transcriptResult.id,
              fileName: transcriptResult.name,
            })

            const parsed = parseSecretaryMarkdownStrict(transcriptResult.markdown)
            const meta = (parsed?.meta && typeof parsed.meta === 'object' && !Array.isArray(parsed.meta))
              ? (parsed.meta as Record<string, unknown>)
              : {}

            return {
              markdown: transcriptResult.markdown,
              meta,
              fileId: transcriptResult.id,
              fileName: transcriptResult.name,
              loadedArtifactKind: 'transcript',
            }
          }
        }
      }
    } catch (error) {
      FileLogger.warn('phase-shadow-twin-loader', 'Transkript-Sprach-Fallback fehlgeschlagen', {
        jobId,
        purpose,
        error: error instanceof Error ? error.message : String(error),
      })
    }

    // Kein Transkript gefunden
    FileLogger.warn('phase-shadow-twin-loader', 'Transkript nicht gefunden (forTemplateTransformation)', {
      jobId,
      purpose,
      parentId,
      sourceName: originalName,
      lang,
      hasShadowTwinState: !!job.shadowTwinState,
      transcriptFilesCount: transcriptFiles?.length || 0,
      isMarkdownSource,
      sourceMediaType,
    })
    return null

  } else {
    // =========================================================================
    // TRANSFORMATION LADEN (für Ingest oder Passthrough)
    // =========================================================================
    //
    // Prioritäten:
    // 0. Transformation mit der Vorlage DIESES Jobs (Mongo, exakt) — siehe unten
    // 1. shadowTwinState.transformed.id (direkt aus Job-State)
    // 2. ShadowTwinService.getMarkdown({ kind: 'transformation' })
    // 3. resolveArtifact mit preferredKind: 'transformation'
    // 4. Fallback: Transkript (falls keine Transformation existiert)
    //
    // =========================================================================

    // Priorität 0 (Befund 23.09.2026): die Vorlage DIESES Jobs, exakt aus Mongo.
    // `shadowTwinState.transformed` (Prio 1) ist der Stand VOR der Template-Phase
    // und zeigt auf die juengste Transformation IRGENDEINER Vorlage. Nach einem
    // abgebrochenen Lauf mit anderer Vorlage veroeffentlichte der Ingest deren
    // Ergebnis statt des eigenen — Schaufenster und Twin gingen auseinander.
    let libraryForLoader: Library | null = null
    if (templateName) {
      try {
        libraryForLoader = await LibraryService.getInstance().getLibrary(job.userEmail, job.libraryId)
        if (libraryForLoader) {
          const service = new ShadowTwinService({
            library: libraryForLoader, userEmail: job.userEmail, sourceId: sourceItemId,
            sourceName: originalName, parentId, provider,
          })
          const exact = await service.getMarkdown({ kind: 'transformation', targetLanguage: lang, templateName })
          if (exact) {
            FileLogger.info('phase-shadow-twin-loader', 'Transformation der Job-Vorlage geladen (Prio 0)', {
              jobId, purpose, templateName, fileId: exact.id, fileName: exact.name,
            })
            // Befund B1 (20.12.2026): Eine 1:1-Kopie (`markdown-page`/`website-page`)
            // ist immer die Datei. Hat die Datei sich seit dem Publizieren geaendert,
            // wird die Kopie hier erneuert — sonst fehlten neue Felder wie
            // `original_url` in Metadaten und Such-Anhang. Fehler hier sind laut
            // (kein Weiter mit Prio 1), darum ausserhalb des try/catch unten.
            const abgleich = isMarkdownSource && istEinsZuEinsKopie(templateName)
              ? await gleicheEinsZuEinsKopieAb({
                service, provider, sourceId: sourceItemId, sourceName: originalName, parentId,
                targetLanguage: lang, templateName, kopie: exact.markdown,
              }).catch((error: unknown) => { throw new KopieAbgleichFehler(error) })
              : { markdown: exact.markdown, erneuert: false }
            if (abgleich.erneuert) {
              FileLogger.info('phase-shadow-twin-loader', '1:1-Kopie war veraltet und wurde aus der Datei erneuert', {
                jobId, templateName, sourceItemId,
              })
            }
            const parsed = parseSecretaryMarkdownStrict(abgleich.markdown)
            const meta = (parsed?.meta && typeof parsed.meta === 'object' && !Array.isArray(parsed.meta))
              ? (parsed.meta as Record<string, unknown>)
              : {}
            return { markdown: abgleich.markdown, meta, fileId: exact.id, fileName: exact.name, loadedArtifactKind: 'transformation' }
          }
        }
      } catch (error) {
        if (error instanceof KopieAbgleichFehler) throw error.ursache
        FileLogger.warn('phase-shadow-twin-loader', 'Prio 0 (Job-Vorlage) fehlgeschlagen, weiter mit Prio 1', {
          jobId, purpose, templateName, error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    // Priorität 1: shadowTwinState.transformed.id
    if (job.shadowTwinState?.transformed?.id) {
      const transformedId = job.shadowTwinState.transformed.id
      const transformedName = typeof job.shadowTwinState.transformed.metadata?.name === 'string'
        ? job.shadowTwinState.transformed.metadata.name
        : null

      FileLogger.info('phase-shadow-twin-loader', 'Transformation aus shadowTwinState.transformed laden', {
        jobId,
        purpose,
        transformedId,
        transformedName,
      })

      const result = await loadMarkdownById(ctx, provider, transformedId, transformedName, originalName, lang, sourceItemId, parentId)
      if (result) {
        return { ...result, loadedArtifactKind: 'transformation' }
      }
      // Falls Laden fehlschlägt, versuche Fallback
    }

    // Priorität 2: ShadowTwinService (Mongo-Store)
    // Library hier laden (wird für primaryStore-Prüfung in Priorität 3 wiederverwendet)
    try {
      libraryForLoader = libraryForLoader ?? await LibraryService.getInstance().getLibrary(job.userEmail, job.libraryId)
      if (libraryForLoader) {
        const service = new ShadowTwinService({
          library: libraryForLoader,
          userEmail: job.userEmail,
          sourceId: sourceItemId,
          sourceName: originalName,
          parentId,
          provider,
        })

        // Transformation bevorzugen. Zuerst exakt (mit templateName, falls vorhanden),
        // sonst template-agnostisch: der Store waehlt via selectShadowTwinArtifact die beste
        // vorhandene Transformation — auch wenn templateName/Sprache nicht exakt passen
        // (z.B. Publish-Job laeuft mit Library-Sprache 'en', Transformation liegt unter 'de').
        // WICHTIG: Verhindert, dass beim Publizieren faelschlich das Transkript (rohes OCR)
        // als "Story" landet, obwohl eine Transformation existiert.
        let transformationResult = templateName
          ? await service.getMarkdown({
              kind: 'transformation',
              targetLanguage: lang,
              templateName,
            })
          : null

        if (!transformationResult) {
          transformationResult = await service.getMarkdown({
            kind: 'transformation',
            targetLanguage: lang,
          })
          if (transformationResult) {
            FileLogger.info('phase-shadow-twin-loader', 'Transformation template-agnostisch geladen (kein exakter templateName/Sprache-Treffer)', {
              jobId,
              purpose,
              requestedTemplateName: templateName || null,
              requestedLanguage: lang,
              fileName: transformationResult.name,
            })
          }
        }

        if (transformationResult) {
          FileLogger.info('phase-shadow-twin-loader', 'Transformation über ShadowTwinService geladen', {
            jobId,
            purpose,
            fileId: transformationResult.id,
            fileName: transformationResult.name,
            markdownLength: transformationResult.markdown.length,
          })

          const parsed = parseSecretaryMarkdownStrict(transformationResult.markdown)
          const meta = (parsed?.meta && typeof parsed.meta === 'object' && !Array.isArray(parsed.meta))
            ? (parsed.meta as Record<string, unknown>)
            : {}

          return {
            markdown: transformationResult.markdown,
            meta,
            fileId: transformationResult.id,
            fileName: transformationResult.name,
            loadedArtifactKind: 'transformation',
          }
        }

        // Fallback zu Transkript
        const transcriptResult = await service.getMarkdown({
          kind: 'transcript',
          targetLanguage: lang,
        })

        if (transcriptResult) {
          // Bewusst WARN: Es existiert KEINE Transformation, daher wird das (rohe) Transkript
          // als Ingest-/Story-Quelle verwendet. Das ist nur fuer echte Passthrough-Faelle
          // (keine Transformation) korrekt — bei vorhandener Transformation darf das nie passieren.
          FileLogger.warn('phase-shadow-twin-loader', 'Fallback: Transkript als Ingest-Quelle (keine Transformation gefunden)', {
            jobId,
            purpose,
            fileId: transcriptResult.id,
            fileName: transcriptResult.name,
          })

          const parsed = parseSecretaryMarkdownStrict(transcriptResult.markdown)
          const meta = (parsed?.meta && typeof parsed.meta === 'object' && !Array.isArray(parsed.meta))
            ? (parsed.meta as Record<string, unknown>)
            : {}

          return {
            markdown: transcriptResult.markdown,
            meta,
            fileId: transcriptResult.id,
            fileName: transcriptResult.name,
            loadedArtifactKind: 'transcript',
          }
        }
      }
    } catch (error) {
      FileLogger.warn('phase-shadow-twin-loader', 'Fehler beim Laden über ShadowTwinService', {
        jobId,
        purpose,
        error: error instanceof Error ? error.message : String(error),
      })
    }

    // Priorität 3: resolveArtifact (Filesystem/Provider)
    // Nur ohne Library (Inbox-Kontrakt) ausfuehren — echte Libraries sind
    // Mongo-primaer, dort reichen Prioritaet 1+2.
    // Siehe docs/rules/ingest-mongo-only.md: Kein Filesystem-Fallback bei Mongo-Mode.
    if (getShadowTwinConfig(libraryForLoader).primaryStore !== 'mongo') {
      let resolved = templateName
        ? await resolveArtifact(provider, {
            sourceItemId,
            sourceName: originalName,
            parentId,
            targetLanguage: lang,
            templateName,
            preferredKind: 'transformation',
          })
        : null

      if (!resolved) {
        // Fallback zu Transcript
        resolved = await resolveArtifact(provider, {
          sourceItemId,
          sourceName: originalName,
          parentId,
          targetLanguage: lang,
          preferredKind: 'transcript',
        })
      }

      if (resolved) {
        const isTransformation = resolved.fileName.includes(templateName || '')
        FileLogger.info('phase-shadow-twin-loader', `${isTransformation ? 'Transformation' : 'Transkript'} über resolveArtifact geladen`, {
          jobId,
          purpose,
          fileId: resolved.fileId,
          fileName: resolved.fileName,
        })

        const result = await loadMarkdownById(ctx, provider, resolved.fileId, resolved.fileName, originalName, lang, sourceItemId, parentId)
        if (result) {
          return { ...result, loadedArtifactKind: isTransformation ? 'transformation' : 'transcript' }
        }
      }
    }

    // REGEL (docs/rules/ingest-mongo-only.md): Alle ingestierten Artefakte MÜSSEN in MongoDB vorhanden sein.
    // Kein Fallback auf Filesystem/Provider – wenn Priorität 1–2 (Mongo) bzw. 1–3 (Filesystem) nichts finden, schlagen wir fehl.

    // Nichts gefunden
    FileLogger.warn('phase-shadow-twin-loader', 'Shadow-Twin-Markdown nicht gefunden (forIngestOrPassthrough)', {
      jobId,
      purpose,
      parentId,
      sourceName: originalName,
      lang,
      hasShadowTwinState: !!job.shadowTwinState,
      shadowTwinStateTransformedId: job.shadowTwinState?.transformed?.id,
    })
    return null
  }
}

/**
 * Hilfsfunktion: Lädt Markdown-Datei anhand der ID.
 * Unterstützt sowohl Mongo-Shadow-Twin-IDs als auch Filesystem-IDs.
 */
async function loadMarkdownById(
  ctx: RequestContext,
  provider: StorageProvider,
  fileId: string,
  fileName: string | null,
  originalName: string,
  lang: string,
  sourceItemId: string,
  parentId: string
): Promise<Omit<ShadowTwinMarkdownResult, 'loadedArtifactKind'> | null> {
  const { jobId, job } = ctx

  try {
    // MongoDB-Shadow-Twin-IDs können NICHT über den Provider geladen werden.
    // In diesem Fall laden wir das Markdown über den ShadowTwinService (Mongo-Store).
    if (isMongoShadowTwinId(fileId)) {
      const parts = parseMongoShadowTwinId(fileId)
      if (!parts) {
        FileLogger.warn('phase-shadow-twin-loader', 'Ungültige Mongo-Shadow-Twin-ID', { jobId, fileId })
        return null
      }

      FileLogger.info('phase-shadow-twin-loader', 'Mongo-Shadow-Twin-ID geparst', {
        jobId,
        fileId,
        parsedSourceId: parts.sourceId,
        parsedKind: parts.kind,
        parsedTargetLanguage: parts.targetLanguage,
        parsedTemplateName: parts.templateName,
        parsedLibraryId: parts.libraryId,
      })

      const library = await LibraryService.getInstance().getLibrary(job.userEmail, job.libraryId)
      if (!library) {
        FileLogger.warn('phase-shadow-twin-loader', 'Library nicht gefunden für Mongo-Shadow-Twin', { jobId, libraryId: job.libraryId })
        return null
      }

      const service = new ShadowTwinService({
        library,
        userEmail: job.userEmail,
        sourceId: parts.sourceId,
        sourceName: originalName,
        parentId,
        provider,
      })

      FileLogger.info('phase-shadow-twin-loader', 'ShadowTwinService erstellt, rufe getMarkdown auf', {
        jobId,
        libraryId: library.id,
        serviceSourceId: parts.sourceId,
        kind: parts.kind,
        targetLanguage: parts.targetLanguage || lang,
        templateName: parts.templateName,
      })

      const result = await service.getMarkdown({
        kind: parts.kind,
        targetLanguage: parts.targetLanguage || lang,
        templateName: parts.templateName,
      })

      if (!result) {
        FileLogger.warn('phase-shadow-twin-loader', 'Markdown nicht gefunden im Mongo-Store', { 
          jobId, 
          fileId, 
          parts,
          libraryId: library.id,
        })
        return null
      }

      const parsed = parseSecretaryMarkdownStrict(result.markdown)
      const meta = (parsed?.meta && typeof parsed.meta === 'object' && !Array.isArray(parsed.meta))
        ? (parsed.meta as Record<string, unknown>)
        : {}

      return {
        markdown: result.markdown,
        meta,
        fileId: result.id,
        fileName: result.name,
      }
    }

    // Filesystem-Provider: Laden über getBinary
    const bin = await provider.getBinary(fileId)
    const markdownText = await bin.blob.text()

    const parsed = parseSecretaryMarkdownStrict(markdownText)
    const meta = (parsed?.meta && typeof parsed.meta === 'object' && !Array.isArray(parsed.meta))
      ? (parsed.meta as Record<string, unknown>)
      : {}

    // Fallback-Dateiname generieren, falls nicht übergeben
    const fallbackFileName = fileName || buildArtifactName({ sourceId: sourceItemId, kind: 'transcript', targetLanguage: lang }, originalName)

    return {
      markdown: markdownText,
      meta,
      fileId,
      fileName: fallbackFileName,
    }
  } catch (error) {
    FileLogger.error('phase-shadow-twin-loader', 'Fehler beim Laden der Markdown-Datei', {
      jobId,
      fileId,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

