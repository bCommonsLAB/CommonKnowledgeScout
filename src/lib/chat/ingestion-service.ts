import { randomUUID } from 'crypto'
import { fordereTeppichAuffrischungNachArbeit } from '@/lib/external-jobs/teppich-auffrischung'
import { FileLogger } from '@/lib/debug/logger'
import { splitByPages } from '@/lib/ingestion/page-split'
import { embedDocumentWithSecretary } from '@/lib/chat/rag-embeddings'
import { bufferLog } from '@/lib/external-jobs-log-buffer'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { getTopLevelValue, validateAndSanitizeFrontmatter } from '@/lib/chat/dynamic-facets'
import { upsertVectors, upsertVectorMeta, deleteVectorsByFileId, ensureFacetIndexes, getMetaByFileId } from '@/lib/repositories/vector-repo'
import { publicationStatusAus, setChunkPublicationStatus } from '@/lib/repositories/chunk-publication-status'
import { getRetrieverContext } from '@/lib/chat/retriever-context'
import type { DocMeta, ChapterMetaEntry } from '@ks/contracts'
import type { StorageProvider } from '@/lib/storage/types'
import { ImageProcessor } from '@/lib/ingestion/image-processor'
import { medienFreigabeDerQuelle } from '@/lib/freigabe/freigabe-start'
import { publiziereInterneMedien } from '@/lib/ingestion/interne-medien'
import { originaleImIngest, originalPdfHochladen, wendeOriginaleAufLesersichtAn } from '@/lib/ingestion/originale-im-ingest'
import { entscheidungAttribute, pdfAttribute, pdfAusgangslage, warumKeineKopie, type OriginalPdfErgebnis } from '@/lib/ingestion/originale-ereignisse'
import { bildUeberWeiche, ingestMedienWeiche, meldungNichtHochgeladen, nichtBildGesperrt } from '@/lib/ingestion/ingest-medien-geraet'
import { einbettungsSenderFuer, pruefeEinbettungPasst } from '@/lib/external-jobs/einbettung-vom-geraet'
import { resolveSlideImagesFromTwinFragments } from '@/lib/ingestion/slide-image-resolver'
import { medienAusEigenenFragmenten, type MedienAusEigenenFragmenten } from '@/lib/ingestion/medien-aus-eigenen-fragmenten'
import { parseJsonListFields, JSON_LIST_FIELDS } from '@/lib/ingestion/frontmatter-json-lists'
import { ladeGeordneteQuellen, type QuellenTwin } from '@/lib/ingestion/quellen-fragmente'
import { COVER_QUELLE_TEXT, coverAufloesung, coverAusQuellenErlaubt, istCoverAusQuellen, waehleCover } from '@/lib/ingestion/cover-aus-quellen'
import { coverKandidatAusMedienliste } from '@/lib/ingestion/cover-aus-medienliste'
import { frontmatterDateiHerkunft } from '@/lib/ingestion/cover-herkunft'
import { medienVerzeichnisAusFragmenten } from '@/lib/ingestion/medien-verzeichnis'
import { anhaengeAusQuellen, anhangReihenfolge, ersetzePdfLinks, quelldateienAusMeta } from '@/lib/ingestion/anhaenge-aus-quellen'
import { haengeAnhaengeAn, ladeUntertitelAnhaenge, untertitelAnhangErlaubt } from '@/lib/ingestion/untertitel-anhang'
import { entscheideSlug, ladeBestehendenSlug } from '@/lib/ingestion/adresse-bewahren'
import { anhangPageSpans, markiereAnhangChunks } from '@/lib/ingestion/source-appendix-chunks'
import { kapitelGliederung } from '@/lib/ingestion/kapitel-gliederung'
import type { SourceAppendix } from '@/types/external-jobs'
import { buildMetadataPrefix, DOKUMENT_BODY_MARKER } from '@/lib/ingestion/metadata-formatter'
import { extractFacetValues, buildVectorDocuments } from '@/lib/ingestion/vector-builder'
import { buildMetaDocument } from '@/lib/ingestion/meta-document-builder'
import { hashId } from '@/lib/utils/string-utils'
import { AzureStorageService } from '@/lib/services/azure-storage-service'
import { calculateImageHash } from '@/lib/services/azure-storage-service'
import { resolveMediaConfig } from '@/lib/media/create-media-store'
import { getShadowTwinBinaryFragments } from '@/lib/repositories/shadow-twin-repo'
import { parseTwinRelativeImageRef } from '@ks/util'
import { buildDocumentSlugFallback } from '@ks/util'
import { tryDecodeRelativePathFromFileId } from '@/utils/decode-storage-file-id'
import { INGEST_META_SOURCE_FILE_NAME_KEY } from '@/lib/ingestion/ingest-meta-keys'
import { zieheVerzeichnisNach, type VerzeichnisNachzug } from '@/lib/library/verzeichnis-nachziehen'
import { bewahreUebersetzungen } from '@/lib/ingestion/uebersetzungen-bewahren'
import type { VorberechneteEinbettung } from '@/lib/ingestion/vorberechnete-einbettung'
import { baueKapitelVektoren } from '@/lib/ingestion/kapitel-vektoren'
import { meldeSichtbarkeit } from '@/lib/urheberschaft/ereignisse-schreiben'
import { meldeSeitenAenderung } from '@/lib/website/website-meldung'
import { ohneUrheberFelder, urheberFelderFuerIndex } from '@/lib/urheberschaft/felder'
import * as fs from 'fs/promises'

/**
 * Best-effort Trace-Emitter fuer die Telemetry-Pfade in dieser Datei.
 * Loggt Fehler explizit, statt sie in stillen catch-Bloecken zu schlucken
 * (Welle 2.3 Schritt 4, siehe chat-contracts.mdc §2).
 */
async function emitIngestTraceEvent(
  repo: ExternalJobsRepository,
  jobId: string,
  name: string,
  attributes: Record<string, unknown>,
): Promise<void> {
  try {
    await repo.traceAddEvent(jobId, { spanId: 'ingest', name, attributes })
  } catch (err) {
    console.warn(
      `[chat/ingest] Trace-Event "${name}" konnte nicht persistiert werden:`,
      err,
    )
  }
}

/**
 * Stub-Service zum Enqueue einer Ingestion.
 * Hier später: Markdown scannen → Summaries erzeugen → Embeddings upserten.
 */
export class IngestionService {
  static async enqueueLibraryIngestion(userEmail: string, libraryId: string): Promise<{ jobId: string }> {
    const jobId = randomUUID()
    // eslint-disable-next-line no-console
    console.log('[Ingestion] Enqueued library ingestion', { userEmail, libraryId, jobId })
    // TODO: Job in DB persistieren / Worker triggern
    return { jobId }
  }

  /**
   * Minimaler Ingestion-Lauf: erzeugt für einen Testtext ein Embedding und upsertet ihn in MongoDB.
   * Dient als End-to-End-Validierung der Pipeline.
   * Verwendet jetzt Secretary Service RAG API für Embeddings.
   */
  static async runMinimalTest(userEmail: string, libraryId: string): Promise<{ index: string; id: string }> {
    const retrieverCtx = await getRetrieverContext(userEmail, libraryId)
    const { ctx, libraryKey, ort, dimension } = retrieverCtx

    const text = `Testchunk for ${ctx.library.label} at ${new Date().toISOString()}`
    const { embedQuestionWithSecretary } = await import('@/lib/chat/rag-embeddings')
    const embedding = await embedQuestionWithSecretary(text, ctx)
    const id = `test-${randomUUID()}`
    
      await upsertVectors(ort, [{
      _id: id,
      kind: 'chunk',
      libraryId,
      user: userEmail,
      fileId: 'test',
      fileName: 'test.txt',
      chunkIndex: 0,
      text,
      embedding,
      upsertedAt: new Date().toISOString(),
    }], dimension, retrieverCtx.ctx.library)
    
    return { index: libraryKey, id }
  }

  // Bild-Verarbeitungs-Funktionen wurden nach ImageProcessor ausgelagert
  // Siehe: src/lib/ingestion/image-processor.ts

  static async upsertMarkdown(
    userEmail: string,
    libraryId: string,
    fileId: string,
    fileName: string,
    markdown: string,
    meta?: Record<string, unknown>,
    jobId?: string,
    provider?: StorageProvider,
    shadowTwinFolderId?: string,
    sourceParentId?: string,
    /** Transkripte der verbundenen Quellen — nur fuer den eingebetteten Text, nie fuer die Anzeige. */
    sourceAppendix?: SourceAppendix,
    /**
     * ADR 0015, Stufe 2: Abschnitte und Vektoren aus der Embedding-Datei — dann KEIN Embedding-Aufruf,
     * und der Ordner wird nicht nachgezogen (der Aufbau liest aus dem Ordner, er schreibt nicht hinein).
     */
    vorberechnet?: VorberechneteEinbettung,
  ): Promise<{
    chunksUpserted: number
    docUpserted: boolean
    index: string
    imageErrors?: Array<{ slideIndex: number; imageUrl: string; error: string }>
    /** Welle J2: Folienbilder, die ueber Twin-/Quellen-Fragmente aufgeloest wurden bzw. ohne Treffer blieben. */
    slideImages?: { resolved: number; unresolved: string[] }
    /** ADR 0015: Embedding-Datei und Frontmatter im Twin-Ordner nachgezogen? */
    verzeichnis?: VerzeichnisNachzug
    /** Welle Q2: Befunde zu Ablage und Anzeige des Originals (leer = nichts zu melden). */
    originalBefunde?: string[]
  }> {
    const repo = new ExternalJobsRepository()
    const retrieverCtx = await getRetrieverContext(userEmail, libraryId)
    const { ctx, libraryKey, ort, facetDefs } = retrieverCtx
    /** Azure: Library-spezifische ingestionStorage oder globale ENV */
    const libraryConfig = ctx.library.config

    // Frontmatter strikt parsen: Meta als Single Source, Body zum Chunken
    const { meta: metaFromMarkdown, body } = await (async () => {
      try {
        const fm = await import('@/lib/markdown/frontmatter')
        const parsed = typeof fm.parseFrontmatter === 'function' ? fm.parseFrontmatter(markdown) : { meta: meta || {}, body: markdown }
        return parsed
      } catch {
        return { meta: meta || {}, body: markdown }
      }
    })()
    // Welle J1: Listenfelder (slides, galleryImageUrls, attachments_*) kommen aus dem
    // flachen Twin-Frontmatter als JSON-Text — hier parsen, damit Session-Modus und
    // Folienbild-Verarbeitung sie als Listen sehen. Unlesbare bleiben String, gemeldet.
    const listenfelder = parseJsonListFields({ ...(metaFromMarkdown || {}), ...(meta || {}) }, JSON_LIST_FIELDS, { fileId })
    const metaEffective: Record<string, unknown> = listenfelder.meta
    if (jobId && listenfelder.fehlerhaft.length > 0) {
      bufferLog(jobId, {
        phase: 'frontmatter_json_list_invalid',
        message: `Listenfeld als JSON-Text nicht lesbar: ${listenfelder.fehlerhaft.map((f) => `${f.field} (${f.error})`).join(', ')}`,
      })
    }
    // E16/F3: Freigabe der Datei samt einzeln freigegebener Bilder — eine Regel mit dem
    // Waechter der Medienablage. Bei „intern" laedt der Ingest weder Original noch
    // Anhaenge noch Bilder hoch (ausser freigegebenen), siehe `publiziereInterneMedien`.
    const medienFreigabe = await medienFreigabeDerQuelle({
      libraryId, libraryConfig, sourceId: fileId,
      zusaetzlich: { wo: `Frontmatter von „${fileName}“`, frontmatter: metaEffective },
    })
    const medienOeffentlich = medienFreigabe.freigabe === 'oeffentlich'
    // H4b-4: Auf dem Geraet (verbundene Library) gehen nur Bilder an die Web-Instanz; der Rest wird vermerkt.
    const medienWeiche = await ingestMedienWeiche(libraryId)
    if (!medienOeffentlich && jobId) {
      bufferLog(jobId, { phase: 'freigabe_intern', message: `Interne Datei: nur Text, Metadaten und Vektoren; freigegebene Bilder: ${medienFreigabe.freigegebeneBilder.size}` })
    }
    // Welle Q2: Ablage und Anzeige des Originals — EINE Entscheidung fuer alle Upload-Stellen
    // unten (src/lib/originale/ablage-entscheidung.ts). Ohne Einstellung = Verhalten vor Q2.
    const originale = originaleImIngest({ libraryConfig, meta: metaEffective, freigabe: medienFreigabe.freigabe, wo: `„${fileName}“` })
    if (jobId && (originale.einstellungen.storage.herkunft !== 'vorgabe' || originale.einstellungen.display.herkunft !== 'vorgabe')) {
      bufferLog(jobId, {
        phase: 'originale_einstellungen',
        message: `Original: ${originale.einstellungen.storage.wert} (${originale.einstellungen.storage.herkunft}), Anzeige ${originale.einstellungen.display.wert} (${originale.einstellungen.display.herkunft}); Kopie im Web-Speicher: ${originale.originalKopie ? 'ja' : 'nein'}, Seitenbilder: ${originale.seitenbilder ? 'ja' : 'nein'}`,
      })
    }
    // Welle Q2-Sichtbarkeit: bufferLog kommt nicht in den Job — das Ereignis macht die
    // Entscheidung ueber job_status pruefbar.
    if (jobId) await emitIngestTraceEvent(repo, jobId, 'originale_entscheidung', entscheidungAttribute(originale))
    for (const befund of originale.befunde) {
      FileLogger.warn('ingestion', 'Befund Original', { fileId, befund })
      if (jobId) bufferLog(jobId, { phase: 'originale_befund', message: befund })
    }
    // Facetten-validierung und Parsing: fehlende Felder warnen, Typen parse/prüfen
    try {
      validateAndSanitizeFrontmatter(metaEffective, facetDefs, jobId)
    } catch (err) {
      // Frontmatter-Validierung darf den Ingest nicht blockieren —
      // sie liefert nur Warnings ueber den jobId-Logger. Wir loggen
      // hier explizit (chat-contracts.mdc §2).
      console.warn('[chat/ingest] validateAndSanitizeFrontmatter fehlgeschlagen:', err)
    }
    let spans = splitByPages(body)
    if (!Array.isArray(spans) || spans.length === 0) {
      // Fallback: Gesamten Body als eine Seite behandeln
      spans = [{ page: 1, startIdx: 0, endIdx: body.length }]
    }
    // Bevorzugt deklarierte Seitenzahl aus Meta (Frontmatter)
    const declaredPagesRaw = metaEffective && typeof metaEffective === 'object' ? (metaEffective as { pages?: unknown }).pages : undefined
    const declaredPages = typeof declaredPagesRaw === 'number' && declaredPagesRaw > 0 ? declaredPagesRaw : undefined
    const totalPages = declaredPages || spans.length
    FileLogger.info('ingestion', 'Start kapitelgeführte Ingestion', { libraryId, fileId, pages: totalPages })
    if (jobId) bufferLog(jobId, { phase: 'ingest_start', message: `Ingestion start (pages=${totalPages})` })
    // Kapitel aus Meta lesen
    const chaptersRaw = metaEffective && typeof metaEffective === 'object' ? (metaEffective as { chapters?: unknown }).chapters : undefined
    const chaptersInput = Array.isArray(chaptersRaw) ? chaptersRaw as Array<Record<string, unknown>> : []

    // Idempotenz: Alte Vektoren dieses Dokuments löschen
    await deleteVectorsByFileId(ort, fileId)
    FileLogger.info('ingestion', 'Vorherige Vektoren gelöscht', { fileId })
    if (jobId) bufferLog(jobId, { phase: 'indextidy', message: 'Alte Vektoren entfernt' })

    // Slide-Bilder auf Azure Storage hochladen (vor docMetaJsonObj Erstellung)
    // imageErrors muss außerhalb des try-Blocks initialisiert werden, damit es immer im Scope ist
    let imageErrors: Array<{ slideIndex: number; imageUrl: string; error: string }> | undefined = undefined
    let slideImages: { resolved: number; unresolved: string[] } | undefined = undefined

    // Hilfsfunktionen sind jetzt in src/lib/utils/string-utils.ts

    // Vorab-Checks aus Frontmatter (Warnungen, aber kein Abbruch)
    try {
      const summaryRaw = meta && typeof meta === 'object' ? (meta as { summary?: unknown }).summary : undefined
      if (!(typeof summaryRaw === 'string' && summaryRaw.trim().length > 0)) {
        FileLogger.warn('ingestion', 'Frontmatter summary fehlt oder leer', { fileId })
        if (jobId) bufferLog(jobId, { phase: 'frontmatter_missing', message: 'summary fehlt' })
      }
      // Prüfe ob Session-Modus (Slides vorhanden) → dann keine Warnung für fehlende Chapters
      const slidesRaw = metaEffective && typeof metaEffective === 'object' ? (metaEffective as { slides?: unknown }).slides : undefined
      const isSessionMode = Array.isArray(slidesRaw) && (slidesRaw as Array<unknown>).length > 0
      if (!Array.isArray(chaptersInput) || chaptersInput.length === 0) {
        if (!isSessionMode) {
          // Nur warnen wenn KEIN Session-Modus (keine Slides vorhanden)
          FileLogger.warn('ingestion', 'Frontmatter chapters fehlen oder leer', { fileId })
          if (jobId) bufferLog(jobId, { phase: 'frontmatter_missing', message: 'chapters fehlen' })
        } else {
          // Session-Modus: Chapters sind normalerweise leer → kein Warnung
          FileLogger.info('ingestion', 'Session-Modus erkannt (keine Chapters erwartet)', { fileId })
        }
      }
    } catch (err) {
      // Vorab-Checks sind reine Warnungen — Fehler hier blockieren
      // den Ingest nicht. Logging trotzdem Pflicht
      // (chat-contracts.mdc §2, no-silent-fallbacks.mdc).
      console.warn('[chat/ingest] Frontmatter-Vorab-Check fehlgeschlagen:', err)
    }

    // Kapitel-Infos für MongoDB sammeln (ohne Chunking)
    const chaptersForMongo: ChapterMetaEntry[] = []
    for (const ch of chaptersInput) {
      const title = typeof (ch as { title?: unknown }).title === 'string' ? (ch as { title: string }).title : 'Kapitel'
      const order = typeof (ch as { order?: unknown }).order === 'number' ? (ch as { order: number }).order : undefined
      const summary = typeof (ch as { summary?: unknown }).summary === 'string' ? (ch as { summary: string }).summary : ''
      const chapterId = hashId(`${fileId}|${order ?? 0}|${title}`)
      
      chaptersForMongo.push({
        index: typeof order === 'number' ? order : chaptersForMongo.length,
        id: chapterId,
        title,
        summary: summary || undefined,
        chunkCount: 0, // Wird später aus RAG-Response aktualisiert
        // Gliederung und Ueberblick (Buch-Ablauf) fuer Buchansicht und Library-Uebersicht.
        ...kapitelGliederung(ch),
      })
    }
    // Doc‑Meta finalisieren: counts + ingest_status + upsertedAt (ein finales Upsert)
    try {
      const chaptersCount = chaptersInput.length
      
      // Slide-Bilder auf Azure Storage hochladen (vor docMetaJsonObj Erstellung)
      // imageErrors wurde bereits außerhalb des try-Blocks initialisiert
      // E16/F3: nur bei „oeffentlich"; interne Dateien → publiziereInterneMedien unten.
      // Welle Q2 (O-Q2): Folienbilder sind Seitenbilder — bei process_only nicht in den Web-Speicher.
      if (provider && medienOeffentlich && !originale.seitenbilder && jobId) {
        bufferLog(jobId, { phase: 'originale_seitenbilder', message: 'original_storage process_only: Folienbilder werden nicht in den Web-Speicher geladen' })
      }
      if (provider && medienOeffentlich && originale.seitenbilder) {
        const slidesRaw = metaEffective && typeof metaEffective === 'object' ? (metaEffective as { slides?: unknown }).slides : undefined
        const slidesInput = Array.isArray(slidesRaw) ? slidesRaw as Array<Record<string, unknown>> : []
        
        if (slidesInput.length > 0) {
          FileLogger.info('ingestion', 'Verarbeite Slide-Bilder für Azure Upload', { fileId, slidesCount: slidesInput.length })
          if (jobId) {
            bufferLog(jobId, { phase: 'slide_images_processing', message: `Verarbeite ${slidesInput.length} Slide-Bilder für Azure Upload` })
          }
          
          try {
            // Welle J2: Nackte Dateinamen und Seitenzahlen ueber die Fragmente des
            // eigenen Twins und der Quellen-Twins (compositeSources) heben — die
            // Seitenbilder liegen am Twin der Folien-PDF. Rest geht in den Pfad-Upload.
            const viaFragments = await resolveSlideImagesFromTwinFragments(libraryId, fileId, slidesInput)
            slideImages = { resolved: viaFragments.resolved, unresolved: viaFragments.unresolved }
            if (jobId) {
              await emitIngestTraceEvent(repo, jobId, 'slide_images_resolved', {
                resolved: viaFragments.resolved,
                unresolved: viaFragments.unresolved.length,
                sources: viaFragments.sources,
              })
              if (viaFragments.unresolved.length > 0) {
                bufferLog(jobId, {
                  phase: 'slide_images_unresolved',
                  message: `${viaFragments.unresolved.length} Folienbild(er) ohne Fragment an Twin oder Quellen: ${viaFragments.unresolved.join(', ')}`,
                })
                await emitIngestTraceEvent(repo, jobId, 'slide_images_unresolved', { unresolved: viaFragments.unresolved })
              }
            }
            const result = await ImageProcessor.processSlideImages(
              viaFragments.slides,
              provider,
              libraryId,
              fileId,
              jobId,
              libraryConfig
            )
            
            // Aktualisiere Slides in metaEffective
            metaEffective.slides = result.slides
            
            // WICHTIG: Aktualisiere auch __jsonClean und __sanitized, damit die Azure-URLs in docMetaJsonObj übernommen werden
            if ((metaEffective as Record<string, unknown>)['__jsonClean']) {
              ((metaEffective as Record<string, unknown>)['__jsonClean'] as Record<string, unknown>).slides = result.slides
            }
            if ((metaEffective as Record<string, unknown>)['__sanitized']) {
              ((metaEffective as Record<string, unknown>)['__sanitized'] as Record<string, unknown>).slides = result.slides
            }
            
            // Wenn Fehler aufgetreten sind, diese sammeln
            imageErrors = result.errors.length > 0 ? result.errors : undefined
            
            FileLogger.info('ingestion', 'Slide-Bilder verarbeitet', {
              fileId,
              processed: result.slides.length,
              errors: result.errors.length,
            })
            if (jobId) {
              bufferLog(jobId, {
                phase: 'slide_images_processed',
                message: `${result.slides.length} Slide-Bilder verarbeitet${result.errors.length > 0 ? `, ${result.errors.length} Fehler` : ''}`,
              })
            }
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error)
            FileLogger.error('ingestion', 'Fehler beim Verarbeiten der Slide-Bilder', {
              fileId,
              error: errorMessage,
            })
            
            // Wenn Container-Fehler: Fehler weiterwerfen, damit er im Frontend angezeigt wird
            if (errorMessage.includes('Container') && errorMessage.includes('existiert nicht')) {
              if (jobId) {
                bufferLog(jobId, {
                  phase: 'slide_images_container_error',
                  message: errorMessage,
                })
              }
              throw error // Fehler weiterwerfen für Frontend-Anzeige
            }
            
            // Andere Fehler: Original-Slides beibehalten, weitermachen
            FileLogger.warn('ingestion', 'Bild-Upload fehlgeschlagen, verwende Original-Pfade', { fileId })
          }
        }
      }
      
      // Mongo-Dokument vorbereiten (vollständige Metadaten)
      // WICHTIG: Verwende metaEffective als Basis (enthält ALLE Frontmatter-Felder),
      // nicht nur __jsonClean (enthält nur Facetten-Felder).
      // Merge __jsonClean für Facetten-Validierung, aber behalte alle anderen Felder aus metaEffective.
      const jsonClean = ((metaEffective as Record<string, unknown>)['__jsonClean'] as Record<string, unknown>) || {}
      // Basis: metaEffective mit allen Frontmatter-Feldern
      // Merge: Facetten-validierte Werte aus __jsonClean haben Priorität
      // Welle Z1: Urheber-Felder sind intern — nie in docMetaJson, Facetten oder Chunks (siehe unten am Meta-Dokument).
      const docMetaJsonObj = ohneUrheberFelder({ ...metaEffective, ...jsonClean } as Record<string, unknown>)
      // Welle Q2: Anzeige-Wert in die Lesersicht; Anhaenge, die nicht hochgeladen werden
      // duerfen, vor der Medien-Aufloesung zurueckhalten (laut im Job-Log).
      const zurueckgehalteneAnhaenge = wendeOriginaleAufLesersichtAn(docMetaJsonObj, originale)
      if (zurueckgehalteneAnhaenge.length > 0 && jobId) {
        bufferLog(jobId, { phase: 'originale_anhaenge', message: `Anhaenge nicht in den Web-Speicher (original_display ${originale.einstellungen.display.wert}, original_storage ${originale.einstellungen.storage.wert}): ${zurueckgehalteneAnhaenge.join(', ')}` })
        await emitIngestTraceEvent(repo, jobId, 'originale_anhaenge', { zurueckgehalten: zurueckgehalteneAnhaenge, warum: warumKeineKopie(originale) })
      }
      // Entferne interne Felder
      delete (docMetaJsonObj as Record<string, unknown>)['__jsonClean']
      delete (docMetaJsonObj as Record<string, unknown>)['__sanitized']
      
      // Reparatur-Logik für Array-Felder, die fälschlicherweise als JSON-String gespeichert wurden
      // Beispiel: tags: '["abfallvermeidung", "recycling"]' → tags: ["abfallvermeidung", "recycling"]
      const arrayFields = ['tags', 'authors', 'topics']
      for (const field of arrayFields) {
        const value = docMetaJsonObj[field]
        if (typeof value === 'string' && value.trim().startsWith('[')) {
          try {
            const parsed = JSON.parse(value)
            if (Array.isArray(parsed)) {
              docMetaJsonObj[field] = parsed
            }
          } catch {
            // Parsing fehlgeschlagen - behalte Original
          }
        }
      }
      
      // Verarbeite Markdown-Bilder und Cover-Bild für Bücher (nur wenn kein Session-Modus)
      // WICHTIG: Verwende shadowTwinFolderId aus Parameter (kommt von job.shadowTwinState)
      // Dies ist die zentrale Logik, die auch Template-Phase verwendet
      let coverImageUrl: string | null = null
      const isSessionMode = chaptersInput.length === 0 && Array.isArray((metaEffective as { slides?: unknown }).slides) && ((metaEffective as { slides?: unknown }).slides as Array<unknown>).length > 0
      
      // Die Medien-Aufloesung (Cover, Anhaenge, Galerie, Markdown-Bilder) laeuft
      // auch im Session-Modus: Vortrags-Sammeldateien tragen Cover und Anhaenge
      // als Dateinamen UND Slides. Frueher war der Block mit `!isSessionMode`
      // gesperrt (Sessions kamen fertig aus dem Secretary-Archiv), dann blieb
      // `coverImageUrl: preview_002.jpg` als nackter Name stehen. `isSessionMode`
      // steuert weiterhin nur den Blob-Bereich (`sessions`/`books`).
      if (medienOeffentlich && provider && body && typeof body === 'string' && body.trim().length > 0) {
        // Lokale Referenz: In verschachtelten async-Closures bleibt `provider` sonst `| undefined` (TS)
        const storageProvider: StorageProvider = provider
        // Welle J3/J4: Quellen-Twins der Sammeldatei (compositeSources) einmal laden;
        // Cover und Anhaenge rechnen darauf. Anhaenge, die aus den Quellen stammen,
        // kennt STUFE-2 ueber ihre sourceId statt ueber eine Namenssuche im Ordner.
        let quellenTwins: QuellenTwin[] | null = null
        const ladeQuellenTwins = async (): Promise<QuellenTwin[]> => {
          if (quellenTwins === null) quellenTwins = await ladeGeordneteQuellen(libraryId, fileId)
          return quellenTwins
        }
        const anhangIdByName = new Map<string, string>()
        try {
          // shadowTwinFolderId kommt bereits aus job.shadowTwinState (zentrale Logik)
          if (shadowTwinFolderId) {
            FileLogger.info('ingestion', 'Verwende Shadow-Twin-Verzeichnis aus Job-State für Bild-Verarbeitung', {
              fileId,
              shadowTwinFolderId,
            })
          } else {
            FileLogger.warn('ingestion', 'Kein Shadow-Twin-Verzeichnis im Job-State verfügbar', {
              fileId,
            })
          }
          
          // PRIORITÄT 0: Prüfe ob Azure-URL bereits im Frontmatter oder in binaryFragments vorhanden ist
          // Dies verhindert Doppelverarbeitung: Wenn das Bild bereits hochgeladen wurde,
          // verwenden wir die vorhandene URL direkt ohne erneutes Laden/Hochladen
          let frontmatterCoverImageUrl = (metaEffective as { coverImageUrl?: string })?.coverImageUrl
          let frontmatterCoverThumbnailUrl = (metaEffective as { coverThumbnailUrl?: string })?.coverThumbnailUrl
          // Schalter cover_from_sources: false gilt auch fuer ein Cover, das ein frueherer Lauf aus den
          // Quellen gerechnet hat und das die Template-Phase weitergetragen hat (Befund der Abnahme:
          // das alte Bild blieb stehen). Erkennbar daran, dass es ein Seitenbild einer Quelle ist.
          let altesQuellenCoverEntfernt = false
          try {
            if (typeof frontmatterCoverImageUrl === 'string' && frontmatterCoverImageUrl.trim() && !coverAusQuellenErlaubt(metaEffective)
              && istCoverAusQuellen(frontmatterCoverImageUrl, await ladeQuellenTwins())) {
              frontmatterCoverImageUrl = undefined
              frontmatterCoverThumbnailUrl = undefined
              delete docMetaJsonObj.coverImageUrl
              delete docMetaJsonObj.coverThumbnailUrl
              altesQuellenCoverEntfernt = true
              FileLogger.info('ingestion', 'Altes Cover aus den Quellen entfernt (cover_from_sources: false)', { fileId })
            }
          } catch (error) {
            FileLogger.warn('ingestion', 'Altes Cover nicht pruefbar (cover_from_sources)', { fileId, error: error instanceof Error ? error.message : String(error) })
          }
          
          if (frontmatterCoverImageUrl && typeof frontmatterCoverImageUrl === 'string' && frontmatterCoverImageUrl.trim().length > 0) {
            // FALL A: coverImageUrl ist bereits eine vollständige URL (http/https)
            // Dies ist der Fall nach der Fix-Änderung in shadow-twin-service.ts
            if (frontmatterCoverImageUrl.startsWith('http://') || frontmatterCoverImageUrl.startsWith('https://')) {
              coverImageUrl = frontmatterCoverImageUrl
              docMetaJsonObj.coverImageUrl = coverImageUrl
              
              // Auch coverThumbnailUrl übernehmen wenn vorhanden und bereits URL
              if (frontmatterCoverThumbnailUrl && 
                  typeof frontmatterCoverThumbnailUrl === 'string' && 
                  (frontmatterCoverThumbnailUrl.startsWith('http://') || frontmatterCoverThumbnailUrl.startsWith('https://'))) {
                docMetaJsonObj.coverThumbnailUrl = frontmatterCoverThumbnailUrl
              }
              
              docMetaJsonObj.cover_source = 'frontmatter'
              FileLogger.info('ingestion', 'Cover-Bild URL bereits vollständig im Frontmatter (direkt übernommen)', {
                fileId,
                coverImageUrl,
                coverThumbnailUrl: frontmatterCoverThumbnailUrl,
              })
              if (jobId) {
                bufferLog(jobId, {
                  phase: 'cover_image_processed',
                  message: `Cover-Bild URL bereits vollständig im Frontmatter: ${coverImageUrl}`,
                })
                // Erzeugt, von Hand gesetzt oder (vor 2.123.0) aus einem frueheren Lauf weitergetragen
                await emitIngestTraceEvent(repo, jobId, 'cover_source', { source: 'frontmatter' })
              }
            } else {
              // FALL B: coverImageUrl ist Dateiname oder `_Quelle.pdf/fragment.jpeg` — binaryFragments (Anker + ggf. Quell-PDF)
              try {
                const { findSourceFileMatchingTwinFolder } = await import('@/lib/storage/shadow-twin')
                const baseItem = await storageProvider.getItemById(fileId)

                async function fragmentUrlForRef(ref: string): Promise<string | null> {
                  const parsed = parseTwinRelativeImageRef(ref)
                  const leaf = parsed?.imageFileName ?? ref
                  const sourceIds: string[] = [fileId]
                  if (parsed && baseItem) {
                    const src = await findSourceFileMatchingTwinFolder(
                      baseItem.parentId,
                      parsed.twinFolderName,
                      storageProvider,
                    )
                    if (src && !sourceIds.includes(src.id)) sourceIds.push(src.id)
                  }
                  for (const sid of sourceIds) {
                    const frags = await getShadowTwinBinaryFragments(libraryId, sid)
                    const hit = frags?.find(f => f.name === leaf && f.url)
                    if (hit?.url) return hit.url
                  }
                  return null
                }

                const coverFromFrag = await fragmentUrlForRef(frontmatterCoverImageUrl)
                if (coverFromFrag) {
                  coverImageUrl = coverFromFrag
                  docMetaJsonObj.coverImageUrl = coverImageUrl

                  if (frontmatterCoverThumbnailUrl &&
                      typeof frontmatterCoverThumbnailUrl === 'string' &&
                      !frontmatterCoverThumbnailUrl.startsWith('http://') &&
                      !frontmatterCoverThumbnailUrl.startsWith('https://')) {
                    const thumbUrl = await fragmentUrlForRef(frontmatterCoverThumbnailUrl)
                    if (thumbUrl) {
                      docMetaJsonObj.coverThumbnailUrl = thumbUrl
                    }
                  }

                  FileLogger.info('ingestion', 'Cover-Bild URL aus binaryFragments übernommen (keine Doppelverarbeitung)', {
                    fileId,
                    coverImageUrl,
                    frontmatterCoverImageUrl,
                    coverThumbnailUrl: docMetaJsonObj.coverThumbnailUrl,
                  })
                  docMetaJsonObj.cover_source = 'frontmatter_datei'
                  if (jobId) {
                    bufferLog(jobId, {
                      phase: 'cover_image_processed',
                      message: `Cover-Bild aus MongoDB binaryFragments übernommen: ${coverImageUrl}`,
                    })
                    await emitIngestTraceEvent(repo, jobId, 'cover_source', frontmatterDateiHerkunft(fileId, frontmatterCoverImageUrl))
                  }
                }
              } catch (error) {
                FileLogger.warn('ingestion', 'Fehler beim Prüfen der binaryFragments', {
                  fileId,
                  frontmatterCoverImageUrl,
                  error: error instanceof Error ? error.message : String(error),
                })
                // Fallback auf normale Verarbeitung
              }
            }
          }
          
          // PRIORITÄT 1: Prüfe ob coverImageUrl explizit im Frontmatter gesetzt ist
          // Nur ausführen, wenn noch keine URL aus binaryFragments gefunden wurde
          if (!coverImageUrl && frontmatterCoverImageUrl && typeof frontmatterCoverImageUrl === 'string' && frontmatterCoverImageUrl.trim().length > 0) {
            FileLogger.info('ingestion', 'Verwende coverImageUrl aus Frontmatter (Fallback auf Dateisystem)', {
              fileId,
              coverImageUrl: frontmatterCoverImageUrl,
            })
            
            // Lade das explizit gesetzte Cover-Bild aus dem Shadow-Twin-Verzeichnis
            try {
              const baseItem = await storageProvider.getItemById(fileId)
              if (baseItem) {
                const { findShadowTwinImageFromAnchorContext } = await import('@/lib/storage/shadow-twin')
                const imageItem = await findShadowTwinImageFromAnchorContext(
                  baseItem,
                  frontmatterCoverImageUrl,
                  storageProvider,
                  shadowTwinFolderId,
                )
                
                if (imageItem) {
                  // Verarbeite das explizit gesetzte Cover-Bild (lade auf Azure hoch)
                  coverImageUrl = await ImageProcessor.processCoverImage(
                    storageProvider,
                    shadowTwinFolderId,
                    libraryId,
                    fileId,
                    jobId,
                    isSessionMode,
                    frontmatterCoverImageUrl, // Expliziter Dateiname
                    libraryConfig
                  )
                  
                  if (coverImageUrl) {
                    docMetaJsonObj.coverImageUrl = coverImageUrl
                    docMetaJsonObj.cover_source = 'frontmatter_datei'
                    FileLogger.info('ingestion', 'Cover-Bild aus Frontmatter verarbeitet', { fileId, coverImageUrl, frontmatterCoverImageUrl, isSessionMode })
                    if (jobId) {
                      bufferLog(jobId, {
                        phase: 'cover_image_processed',
                        message: `Cover-Bild aus Frontmatter erfolgreich verarbeitet: ${coverImageUrl}`,
                      })
                      await emitIngestTraceEvent(repo, jobId, 'cover_source', frontmatterDateiHerkunft(fileId, frontmatterCoverImageUrl))
                    }
                  } else {
                    FileLogger.warn('ingestion', 'Cover-Bild aus Frontmatter konnte nicht verarbeitet werden', {
                      fileId,
                      frontmatterCoverImageUrl,
                    })
                  }
                } else {
                  FileLogger.warn('ingestion', 'Cover-Bild aus Frontmatter nicht gefunden', {
                    fileId,
                    frontmatterCoverImageUrl,
                    shadowTwinFolderId,
                  })
                }
              }
            } catch (error) {
              FileLogger.warn('ingestion', 'Fehler beim Verarbeiten des Cover-Bildes aus Frontmatter', {
                fileId,
                frontmatterCoverImageUrl,
                error: error instanceof Error ? error.message : String(error),
              })
            }
          }
          
          // Webseite als Quelle: Medium und Cover liegen als Fragmente am EIGENEN Twin
          // (aus _media_files). Einmal laden; Cover `cover.*`/`<Basis>.cover.*` geht
          // vor dem Folien-/Flyer-Weg, Audio wird unten zu audio_url.
          let eigeneMedien: MedienAusEigenenFragmenten | null = null
          const ladeEigeneMedien = async (): Promise<MedienAusEigenenFragmenten> => {
            if (eigeneMedien === null) eigeneMedien = await medienAusEigenenFragmenten(libraryId, fileId)
            return eigeneMedien
          }
          const frontmatterCoverLeerVorab = !(typeof frontmatterCoverImageUrl === 'string' && frontmatterCoverImageUrl.trim().length > 0)
          if (!coverImageUrl && frontmatterCoverLeerVorab) {
            try {
              const eigenesCover = (await ladeEigeneMedien()).cover
              if (eigenesCover) {
                coverImageUrl = eigenesCover.url
                docMetaJsonObj.coverImageUrl = eigenesCover.url
                docMetaJsonObj.cover_source = 'own_fragment'
                FileLogger.info('ingestion', 'Cover aus eigenem Fragment', { fileId, name: eigenesCover.name })
                if (jobId) {
                  bufferLog(jobId, { phase: 'cover_image_processed', message: `Cover aus eigenem Fragment (${eigenesCover.name})` })
                  await emitIngestTraceEvent(repo, jobId, 'cover_source', { source: 'own_fragment', sourceId: fileId, sourceName: eigenesCover.name })
                }
              }
            } catch (error) {
              FileLogger.warn('ingestion', 'Eigene Fragmente nicht lesbar (Cover)', { fileId, error: error instanceof Error ? error.message : String(error) })
            }
          }

          // Welle J3: Kein Cover im Frontmatter → aus den Seitenbildern der Quellen
          // rechnen (zweite Seite der Folien-PDF, sonst erste; sonst Flyer). Die
          // Herkunft geht in den Trace (cover_source), ein Fehlschlag ebenso.
          const frontmatterCoverLeer = !(typeof frontmatterCoverImageUrl === 'string' && frontmatterCoverImageUrl.trim().length > 0)
          // Letzter Ersatzweg (07.11.2026): ein Cover-Name aus `_media_files` der Quelle
          // (die Template-Phase reicht das Feld in den Twin durch). Das Ereignis
          // „none" faellt erst, wenn auch dieser Weg nichts findet.
          const coverKandidatMedienliste = coverKandidatAusMedienliste(metaEffective)
          // Grund fuer `cover_source: none` — gemeldet erst, wenn auch der Twin-Ordner
          // (PRIORITAET 2 unten) kein Cover hat. Vorher stand „none" im Trace, obwohl die
          // Vorschau der ersten Seite danach doch Cover wurde (Befund 12.12.2026).
          let coverOhneQuelleGrund: string | null = null
          // Schalter cover_from_sources: false — kein Cover aus den Seitenbildern der Quellen, gemeldet.
          let coverAusQuellenAus = false
          try {
            coverAusQuellenAus = !coverAusQuellenErlaubt(metaEffective)
            if (coverAusQuellenAus && !coverImageUrl && frontmatterCoverLeer && !coverKandidatMedienliste) {
              coverOhneQuelleGrund = altesQuellenCoverEntfernt
                ? 'cover_from_sources: false — das Cover aus einem frueheren Lauf (Seitenbild einer Quelle) wurde entfernt'
                : 'cover_from_sources: false — Cover aus den Quellen ist abgeschaltet'
            }
          } catch (error) {
            const grund = error instanceof Error ? error.message : String(error)
            FileLogger.warn('ingestion', 'Schalter cover_from_sources nicht lesbar', { fileId, error: grund })
            coverOhneQuelleGrund = grund
            coverAusQuellenAus = true
          }
          if (!coverImageUrl && frontmatterCoverLeer && !coverAusQuellenAus) {
            try {
              const cover = waehleCover(await ladeQuellenTwins())
              if (cover) {
                coverImageUrl = cover.coverImageUrl
                docMetaJsonObj.coverImageUrl = cover.coverImageUrl
                docMetaJsonObj.cover_source = cover.quelle
                if (cover.coverThumbnailUrl) docMetaJsonObj.coverThumbnailUrl = cover.coverThumbnailUrl
                FileLogger.info('ingestion', 'Cover aus Quellen-Twin gerechnet', { fileId, ...cover })
                if (jobId) {
                  bufferLog(jobId, { phase: 'cover_image_processed', message: `Cover aus ${COVER_QUELLE_TEXT[cover.quelle]} (${cover.sourceName}, Seite ${cover.page})` })
                  await emitIngestTraceEvent(repo, jobId, 'cover_source', { source: cover.quelle, sourceId: cover.sourceId, sourceName: cover.sourceName, page: cover.page })
                }
              } else if (!coverKandidatMedienliste) {
                coverOhneQuelleGrund = 'kein PDF mit registrierten Seitenbildern und keine Seite 1 im Twin-Ordner'
              }
            } catch (error) {
              FileLogger.warn('ingestion', 'Cover aus Quellen-Twins nicht rechenbar', { fileId, error: error instanceof Error ? error.message : String(error) })
            }
          }

          if (!coverImageUrl && frontmatterCoverLeer && coverKandidatMedienliste) {
            try {
              // Aufloesung wie beim expliziten Frontmatter-Namen: Twin-Ordner, dann Nachbar der Quelle.
              const coverAusListe = await ImageProcessor.processCoverImage(
                storageProvider, shadowTwinFolderId, libraryId, fileId, jobId, isSessionMode, coverKandidatMedienliste, libraryConfig,
              )
              if (coverAusListe) {
                coverImageUrl = coverAusListe
                docMetaJsonObj.coverImageUrl = coverAusListe
                docMetaJsonObj.cover_source = 'media_files'
                FileLogger.info('ingestion', 'Cover aus _media_files der Quelle', { fileId, name: coverKandidatMedienliste })
                if (jobId) {
                  bufferLog(jobId, { phase: 'cover_image_processed', message: `Cover aus _media_files (${coverKandidatMedienliste})` })
                  await emitIngestTraceEvent(repo, jobId, 'cover_source', { source: 'media_files', sourceId: fileId, sourceName: coverKandidatMedienliste })
                }
              } else {
                coverOhneQuelleGrund = `_media_files nennt "${coverKandidatMedienliste}", aber die Datei liegt weder im Twin-Ordner noch neben der Quelle`
              }
            } catch (error) {
              FileLogger.warn('ingestion', 'Cover aus _media_files nicht ladbar', { fileId, name: coverKandidatMedienliste, error: error instanceof Error ? error.message : String(error) })
            }
          }

          // PRIORITÄT 2: Erste PDF-Seite aus dem Twin-Ordner (page_001 vor preview_001),
          // nur wenn noch kein Cover feststeht. Herkunft und Aufloesung gehen in den Trace.
          if (!coverImageUrl) {
            const ausOrdner = await ImageProcessor.ladeCoverAusTwinOrdner(
              storageProvider,
              shadowTwinFolderId,
              libraryId,
              fileId,
              jobId,
              isSessionMode,
              undefined,
              libraryConfig
            )
            if (ausOrdner) {
              coverImageUrl = ausOrdner.url
              docMetaJsonObj.coverImageUrl = ausOrdner.url
              docMetaJsonObj.cover_source = 'own_pdf'
              const aufloesung = coverAufloesung(ausOrdner.name)
              FileLogger.info('ingestion', 'Cover aus Seite 1 im Twin-Ordner', { fileId, coverImageUrl, datei: ausOrdner.name, aufloesung })
              if (jobId) {
                bufferLog(jobId, { phase: 'cover_image_processed', message: `Cover aus Seite 1 des PDFs (${ausOrdner.name}, ${aufloesung})` })
                await emitIngestTraceEvent(repo, jobId, 'cover_source', { source: 'own_pdf', sourceId: fileId, datei: ausOrdner.name, page: 1, aufloesung })
              }
            } else if (jobId && coverOhneQuelleGrund && frontmatterCoverLeer) {
              await emitIngestTraceEvent(repo, jobId, 'cover_source', { source: 'none', grund: coverOhneQuelleGrund })
            }
          }
          
          // Webseite als Quelle: audio_url aus dem Audio-Fragment am eigenen Twin. Eine
          // vollstaendige Adresse im Frontmatter bleibt; ein nackter Dateiname oder ein
          // leeres Feld wird gerechnet. Nichts gefunden bei genanntem Namen = Ereignis none.
          try {
            const fmAudio = typeof metaEffective['audio_url'] === 'string' ? (metaEffective['audio_url'] as string).trim() : ''
            if (!/^https?:\/\//i.test(fmAudio)) {
              const eigenesAudio = (await ladeEigeneMedien()).audio
              // Welle Q2: Das Tonspur-Fragment ist eine Kopie des Originals — nur bei erlaubter Kopie.
              if (eigenesAudio && !originale.originalKopie && jobId) {
                await emitIngestTraceEvent(repo, jobId, 'audio_source', { source: 'none', grund: `original_display ${originale.einstellungen.display.wert}: keine Kopie des Originals` })
              }
              if (eigenesAudio && originale.originalKopie && (!fmAudio || eigenesAudio.name === fmAudio)) {
                docMetaJsonObj.audio_url = eigenesAudio.url
                FileLogger.info('ingestion', 'audio_url aus eigenem Fragment', { fileId, name: eigenesAudio.name })
                if (jobId) await emitIngestTraceEvent(repo, jobId, 'audio_source', { source: 'own_fragment', sourceId: fileId, sourceName: eigenesAudio.name })
              } else if (fmAudio && jobId) {
                await emitIngestTraceEvent(repo, jobId, 'audio_source', { source: 'none', grund: `audio_url "${fmAudio}" ist kein Fragment am Twin` })
              }
            }
          } catch (error) {
            FileLogger.warn('ingestion', 'Eigene Fragmente nicht lesbar (Audio)', { fileId, error: error instanceof Error ? error.message : String(error) })
          }

          // Welle J4: Keine Anhaenge im Frontmatter → alle PDF-Quellen der Sammeldatei
          // (Folien, Unterlagen, Flyer zuletzt) als Dateinamen eintragen; STUFE-2 hebt
          // sie ueber die sourceId in den Blob. Ohne PDF-Quelle bleibt das Feld leer, gemeldet.
          try {
            const vorhandeneAnhaenge = docMetaJsonObj.attachments_url
            const anhaengeLeer = vorhandeneAnhaenge == null
              || (Array.isArray(vorhandeneAnhaenge) && vorhandeneAnhaenge.length === 0)
              || (typeof vorhandeneAnhaenge === 'string' && vorhandeneAnhaenge.trim() === '')
            // Welle Q2: Anhaenge aus den Quellen sind Originale — nur bei erlaubter Kopie.
            if (anhaengeLeer && originale.originalKopie) {
              // Schalter attachments_order: source_files — Reihenfolge der Sammeldatei statt „Folien zuerst".
              const reihenfolge = anhangReihenfolge(metaEffective)
              const anhaenge = anhaengeAusQuellen(await ladeQuellenTwins(), reihenfolge === 'source_files' ? quelldateienAusMeta(metaEffective) : undefined)
              for (const a of anhaenge) anhangIdByName.set(a.name, a.sourceId)
              if (anhaenge.length > 0) {
                docMetaJsonObj.attachments_url = anhaenge.map((a) => a.name)
                docMetaJsonObj.attachments_names = anhaenge.map((a) => a.name)
              }
              FileLogger.info('ingestion', 'Anhaenge aus Quellen-Twins gerechnet', { fileId, anhaenge })
              if (jobId) await emitIngestTraceEvent(repo, jobId, 'attachments_source', { anzahl: anhaenge.length, namen: anhaenge.map((a) => a.name), reihenfolge })
            }
          } catch (error) {
            const grund = error instanceof Error ? error.message : String(error)
            FileLogger.warn('ingestion', 'Anhaenge aus Quellen-Twins nicht rechenbar', { fileId, error: grund })
            // Nicht nur ins Log: Ohne Ereignis saehe der Job aus, als gaebe es schlicht keine Anhaenge.
            if (jobId) await emitIngestTraceEvent(repo, jobId, 'attachments_source', { anzahl: 0, grund })
          }

          // Medien-Felder: Dateiname, `_Quelle.pdf/fragment.jpeg` oder URL — Auflösung über Anker- + Quell-Shadow-Twin-Fragmente
          try {
            const baseItemMedia = await storageProvider.getItemById(fileId)
            const resolveOneMediaRef = async (ref: string): Promise<string> => {
              if (!ref || ref.trim().length === 0) return ref
              if (ref.startsWith('http://') || ref.startsWith('https://')) return ref
              const parsed = parseTwinRelativeImageRef(ref)
              const ids: string[] = [fileId]
              if (parsed && baseItemMedia) {
                const { findSourceFileMatchingTwinFolder } = await import('@/lib/storage/shadow-twin')
                const src = await findSourceFileMatchingTwinFolder(
                  baseItemMedia.parentId,
                  parsed.twinFolderName,
                  storageProvider,
                )
                if (src && !ids.includes(src.id)) ids.push(src.id)
              }
              const leaf = parsed?.imageFileName ?? ref
              for (const sid of ids) {
                const frags = await getShadowTwinBinaryFragments(libraryId, sid)
                const hit = frags?.find(f => f.name === leaf && f.url)
                if (hit?.url) {
                  FileLogger.info('ingestion', '[STUFE-1] binaryFragment-Treffer', {
                    fileId, ref, leaf, resolvedUrl: hit.url.slice(0, 120), sourceId: sid,
                  })
                  return hit.url
                }
              }
              FileLogger.info('ingestion', '[STUFE-1] Kein binaryFragment gefunden — Dateiname bleibt', {
                fileId, ref, leaf, searchedSourceIds: ids,
              })
              return ref
            }

            const mediaFields = [
              'coverImageUrl',
              'coverThumbnailUrl',
              'speakers_image_url',
              'authors_image_url',
              'attachments_url',
              'author_image_url',
              'galleryImageUrls',
            ] as const

            for (const fieldKey of mediaFields) {
              const rawValue = docMetaJsonObj[fieldKey]
              if (rawValue == null) continue
              const before = JSON.stringify(rawValue).slice(0, 200)
              if (Array.isArray(rawValue)) {
                docMetaJsonObj[fieldKey] = await Promise.all(
                  rawValue.map(async (v) => (typeof v === 'string' ? resolveOneMediaRef(v) : v)),
                )
                // Anhaenge: die Dateinamen gehen durch die Blob-URL (Hash-Name) verloren —
                // als `attachments_names` parallel behalten, damit die Ansicht sie beschriften kann.
                if (fieldKey === 'attachments_url' && !Array.isArray(docMetaJsonObj.attachments_names)) {
                  docMetaJsonObj.attachments_names = rawValue.map((v) =>
                    typeof v === 'string' ? v.split('/').filter(Boolean).pop() ?? v : v,
                  )
                }
              } else if (typeof rawValue === 'string') {
                docMetaJsonObj[fieldKey] = await resolveOneMediaRef(rawValue)
              }
              const after = JSON.stringify(docMetaJsonObj[fieldKey]).slice(0, 200)
              FileLogger.info('ingestion', '[STUFE-1] Medien-Feld nach binaryFragments-Auflösung', {
                fileId, field: fieldKey, before, after, changed: before !== after,
              })
            }

            /**
             * Frontmatter hat oft nur coverImageUrl als https (nach Azure-Upload), aber kein coverThumbnailUrl.
             * Dann bleibt docMetaJson ohne Thumbnail → Galerie lädt das Vollbild. Thumbnail liegt aber als
             * binaryFragment (variant thumbnail / thumb_*) im Shadow-Twin — hier nachträglich verknüpfen.
             */
            const coverUrlOnly = docMetaJsonObj.coverImageUrl
            if (
              typeof coverUrlOnly === 'string' &&
              (coverUrlOnly.startsWith('http://') || coverUrlOnly.startsWith('https://')) &&
              !docMetaJsonObj.coverThumbnailUrl
            ) {
              const frags = await getShadowTwinBinaryFragments(libraryId, fileId)
              if (frags && frags.length > 0) {
                const originals = frags.filter(
                  (f) =>
                    f.kind === 'image' &&
                    f.url &&
                    f.variant !== 'thumbnail' &&
                    !f.name?.startsWith('thumb_'),
                )
                const original =
                  originals.find((f) => f.url === coverUrlOnly) ?? originals[0]
                let thumb =
                  original?.hash
                    ? frags.find(
                        (f) =>
                          f.kind === 'image' &&
                          f.url &&
                          (f.variant === 'thumbnail' || !!f.name?.startsWith('thumb_')) &&
                          f.sourceHash === original.hash,
                      )
                    : undefined
                if (!thumb) {
                  thumb = frags.find(
                    (f) =>
                      f.kind === 'image' &&
                      f.url &&
                      (f.variant === 'thumbnail' || !!f.name?.startsWith('thumb_')),
                  )
                }
                if (thumb?.url) {
                  docMetaJsonObj.coverThumbnailUrl = thumb.url
                  FileLogger.info(
                    'ingestion',
                    'coverThumbnailUrl aus binaryFragments ergänzt (Cover war nur Blob-URL ohne Frontmatter-Feld)',
                    { fileId, thumbnailName: thumb.name },
                  )
                }
              }
            }

            // Medienverzeichnis: Bild-Dateinamen, die Vorlagenfelder ausserhalb der festen
            // Liste nennen (z. B. Vorder-/Rueckseite), bekommen ihre Blob-Adresse in
            // `media_names`/`media_urls`. Die Felder selbst bleiben Dateinamen.
            const eigeneFragmente = (await getShadowTwinBinaryFragments(libraryId, fileId)) ?? []
            const medienVerzeichnis = medienVerzeichnisAusFragmenten(docMetaJsonObj, eigeneFragmente)
            if (medienVerzeichnis.names.length > 0) {
              docMetaJsonObj.media_names = medienVerzeichnis.names
              docMetaJsonObj.media_urls = medienVerzeichnis.urls
              FileLogger.info('ingestion', '[STUFE-1] Medienverzeichnis aus eigenen Fragmenten', {
                fileId, names: medienVerzeichnis.names,
              })
            }

            FileLogger.info('ingestion', 'Medien-Felder (inkl. Twin-Pfade) aus binaryFragments aufgelöst', { fileId })
          } catch (error) {
            FileLogger.warn('ingestion', 'Fehler beim Auflösen der Medien-Felder', {
              fileId, error: error instanceof Error ? error.message : String(error),
            })
          }

          // Zweiter Pass für Publish: verbleibende Dateinamen auf Blob-URLs heben
          // (wichtig für public views ohne Storage-Provider/Session).
          try {
            if (storageProvider) {
              const azureConfig = resolveMediaConfig(libraryConfig)
              const azureStorage = new AzureStorageService(libraryConfig)
              const scope: 'books' | 'sessions' = isSessionMode ? 'sessions' : 'books'
              const mediaFieldsToPromote = [
                'coverImageUrl',
                'coverThumbnailUrl',
                'speakers_image_url',
                'authors_image_url',
                'attachments_url',
                'galleryImageUrls',
              ] as const

              FileLogger.info('ingestion', '[STUFE-2] Start Blob-Promote', {
                fileId, azureConfigured: !!azureConfig, azureServiceReady: azureStorage.isConfigured(), scope,
                sourceParentId: sourceParentId || '(nicht übergeben)',
              })

              const sourceItem = await storageProvider.getItemById(fileId).catch(() => null)
              const candidateFolderIds: string[] = []
              if (shadowTwinFolderId) candidateFolderIds.push(shadowTwinFolderId)
              if (sourceItem?.parentId && !candidateFolderIds.includes(sourceItem.parentId)) {
                candidateFolderIds.push(sourceItem.parentId)
              }
              // Expliziter Parent-Ordner aus Job-Kontext: stellt sicher, dass
              // Sibling-Dateien (Bilder im selben Verzeichnis) auch dann gefunden werden,
              // wenn getItemById(fileId) fehlschlägt (z.B. bei Nextcloud-Encoding-Problemen).
              if (sourceParentId && !candidateFolderIds.includes(sourceParentId)) {
                candidateFolderIds.push(sourceParentId)
              }

              FileLogger.info('ingestion', '[STUFE-2] Kandidaten-Ordner für Dateisuche', {
                fileId, candidateFolderIds,
                sourceItemParentId: sourceItem?.parentId || '(getItemById fehlgeschlagen)',
                sourceParentIdFromJob: sourceParentId || '(nicht übergeben)',
                shadowTwinFolderId,
              })

              const findItemByName = async (name: string): Promise<string | undefined> => {
                for (const folderId of candidateFolderIds) {
                  try {
                    const siblings = await storageProvider.listItemsById(folderId)
                    const match = siblings.find((it) =>
                      it.type === 'file' && it.metadata?.name?.toLowerCase() === name.toLowerCase()
                    )
                    if (match?.id) {
                      FileLogger.info('ingestion', '[STUFE-2] Datei gefunden via listItemsById', {
                        fileId, name, folderId, matchedId: match.id.slice(0, 80),
                      })
                      return match.id
                    }
                  } catch {
                    FileLogger.warn('ingestion', '[STUFE-2] listItemsById fehlgeschlagen', { fileId, name, folderId })
                  }
                }
                FileLogger.warn('ingestion', '[STUFE-2] Datei NICHT gefunden in Kandidaten-Ordnern', {
                  fileId, name, candidateFolderIds,
                })
                return undefined
              }

              const promoteToBlobUrl = async (nameOrUrl: string): Promise<string> => {
                const value = nameOrUrl.trim()
                if (!value) return value
                if (value.startsWith('http://') || value.startsWith('https://')) {
                  FileLogger.info('ingestion', '[STUFE-2] Bereits URL — übersprungen', { fileId, url: value.slice(0, 120) })
                  return value
                }
                if (!azureConfig || !azureStorage.isConfigured()) {
                  FileLogger.warn('ingestion', '[STUFE-2] Azure nicht konfiguriert — Dateiname bleibt', { fileId, value })
                  return value
                }

                // Bild aus `_Quelle.pdf/fragment.jpeg` (Storage-Twin), wenn kein Mongo-URL-Schritt greifen konnte
                if (parseTwinRelativeImageRef(value) && sourceItem) {
                  try {
                    const { findShadowTwinImageFromAnchorContext } = await import('@/lib/storage/shadow-twin')
                    const imageItem = await findShadowTwinImageFromAnchorContext(
                      sourceItem,
                      value,
                      storageProvider,
                      shadowTwinFolderId,
                    )
                    if (imageItem) {
                      const fileBinary = await storageProvider.getBinary(imageItem.id)
                      const fileBuffer = Buffer.from(await fileBinary.blob.arrayBuffer())
                      const leaf = value.split('/').pop() || value
                      const ext = leaf.split('.').pop()?.toLowerCase() || 'jpg'
                      const anWeb = await bildUeberWeiche(medienWeiche, { quelle: fileId, bereich: scope, endung: ext, inhalt: fileBuffer, name: value })
                      if (anWeb) return anWeb
                      const hash = calculateImageHash(fileBuffer)
                      const azureUrl = await azureStorage.uploadImageToScope(
                        azureConfig.containerName,
                        libraryId,
                        scope,
                        fileId,
                        hash,
                        ext,
                        fileBuffer
                      )
                      FileLogger.info('ingestion', '[STUFE-2] Twin-Pfad → Azure Upload OK', {
                        fileId, value, azureUrl: azureUrl.slice(0, 120), size: fileBuffer.length,
                      })
                      return azureUrl
                    }
                  } catch (e) {
                    FileLogger.warn('ingestion', '[STUFE-2] Twin-Pfad Blob-Promote fehlgeschlagen', {
                      fileId, value, error: e instanceof Error ? e.message : String(e),
                    })
                  }
                }

                // Welle J4: Anhang aus den Quellen-Twins → Datei ueber ihre sourceId, keine Namenssuche
                const matchedFileId = anhangIdByName.get(value) ?? await findItemByName(value)
                if (!matchedFileId) {
                  FileLogger.warn('ingestion', '[STUFE-2] Datei nicht im Storage gefunden — Dateiname bleibt', { fileId, value })
                  return value
                }

                const fileBinary = await storageProvider.getBinary(matchedFileId)
                const fileBuffer = Buffer.from(await fileBinary.blob.arrayBuffer())
                const ext = value.split('/').pop()?.split('.').pop()?.toLowerCase() || ''
                const isPdf = ext === 'pdf'
                const isImage = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext)

                if (isPdf) {
                  // Welle Q2: Ein PDF in einem Medienfeld ist ein Original (Anhang) — nur bei erlaubter Kopie.
                  if (!originale.originalKopie) return value
                  if (nichtBildGesperrt(medienWeiche, value)) return value
                  const pdfUrl = await azureStorage.uploadPdfToScope(
                    azureConfig.containerName,
                    libraryId,
                    scope,
                    fileId,
                    value,
                    fileBuffer
                  )
                  FileLogger.info('ingestion', '[STUFE-2] PDF → Azure Upload OK', {
                    fileId, value, azureUrl: pdfUrl.slice(0, 120), size: fileBuffer.length,
                  })
                  return pdfUrl
                }

                if (isImage) {
                  const anWeb = await bildUeberWeiche(medienWeiche, { quelle: fileId, bereich: scope, endung: ext || 'jpg', inhalt: fileBuffer, name: value })
                  if (anWeb) return anWeb
                  const hash = calculateImageHash(fileBuffer)
                  const imgUrl = await azureStorage.uploadImageToScope(
                    azureConfig.containerName,
                    libraryId,
                    scope,
                    fileId,
                    hash,
                    ext || 'jpg',
                    fileBuffer
                  )
                  FileLogger.info('ingestion', '[STUFE-2] Bild → Azure Upload OK', {
                    fileId, value, azureUrl: imgUrl.slice(0, 120), ext, hash, size: fileBuffer.length,
                  })
                  return imgUrl
                }

                FileLogger.warn('ingestion', '[STUFE-2] Datei ist weder Bild noch PDF — übersprungen', {
                  fileId, value, ext,
                })
                return value
              }

              for (const fieldKey of mediaFieldsToPromote) {
                const raw = docMetaJsonObj[fieldKey]
                if (!raw) continue
                const before = JSON.stringify(raw).slice(0, 200)
                if (Array.isArray(raw)) {
                  const promoted = await Promise.all(
                    raw.map(async (entry) =>
                      typeof entry === 'string' ? promoteToBlobUrl(entry) : entry
                    )
                  )
                  docMetaJsonObj[fieldKey] = promoted
                } else if (typeof raw === 'string') {
                  docMetaJsonObj[fieldKey] = await promoteToBlobUrl(raw)
                }
                const after = JSON.stringify(docMetaJsonObj[fieldKey]).slice(0, 200)
                FileLogger.info('ingestion', '[STUFE-2] Medien-Feld nach Blob-Promote', {
                  fileId, field: fieldKey, before, after, changed: before !== after,
                })
              }
            }
          } catch (error) {
            FileLogger.warn('ingestion', 'Fehler beim Blob-Publish von Medien-Feldern', {
              fileId,
              error: error instanceof Error ? error.message : String(error),
            })
          }

          // Schalter attachments_subtitles: true — Transkripte aus Untertiteln als einsehbares
          // Textdokument an die Anhaenge (untertitel-anhang.ts). Sonst zitiert der Story-Modus
          // eine Quelle, die die Leserin nicht nachsehen kann. Vorgabe aus; Ergebnis im Trace.
          try {
            if (untertitelAnhangErlaubt(metaEffective)) {
              const untertitel = await ladeUntertitelAnhaenge(libraryId, await ladeQuellenTwins())
              const azureConfigText = resolveMediaConfig(libraryConfig)
              const veroeffentlicht: Array<{ url: string; name: string }> = []
              if (untertitel.length > 0 && nichtBildGesperrt(medienWeiche, `Untertitel-Anhänge (${untertitel.length})`)) {
                // H4b-4: Text geht vom Geraet nicht in die Medienablage; vermerkt, Meldung am Ende.
              } else if (untertitel.length > 0) {
                if (!azureConfigText) throw new Error('Azure Storage nicht konfiguriert — Untertitel nicht veroeffentlicht')
                const azureStorageText = new AzureStorageService(libraryConfig)
                for (const u of untertitel) {
                  const url = await azureStorageText.uploadTextToScope(azureConfigText.containerName, libraryId, isSessionMode ? 'sessions' : 'books', fileId, u.dateiname, u.text)
                  veroeffentlicht.push({ url, name: u.titel })
                }
                haengeAnhaengeAn(docMetaJsonObj, veroeffentlicht)
              }
              FileLogger.info('ingestion', 'Untertitel als Anhang veroeffentlicht', { fileId, anzahl: veroeffentlicht.length })
              if (jobId) await emitIngestTraceEvent(repo, jobId, 'attachments_subtitles', { anzahl: veroeffentlicht.length, namen: veroeffentlicht.map((v) => v.name) })
            }
          } catch (error) {
            const grund = error instanceof Error ? error.message : String(error)
            FileLogger.warn('ingestion', 'Untertitel nicht als Anhang veroeffentlicht', { fileId, error: grund })
            if (jobId) await emitIngestTraceEvent(repo, jobId, 'attachments_subtitles', { anzahl: 0, grund })
          }

          // Verarbeite Markdown-Bilder
          const markdownResult = await ImageProcessor.processMarkdownImages(
            body,
            storageProvider,
            libraryId,
            fileId,
            shadowTwinFolderId,
            jobId,
            isSessionMode,
            libraryConfig
          )
          
          // Verwende aktualisiertes Markdown (mit Azure-URLs)
          docMetaJsonObj.markdown = markdownResult.markdown.trim()

          // Welle J4: Markdown-Links auf PDF-Namen (`[Flyer](Einladung.pdf)`) auf die
          // veroeffentlichte Adresse des Anhangs umschreiben.
          {
            const urls = Array.isArray(docMetaJsonObj.attachments_url) ? docMetaJsonObj.attachments_url : []
            const namen = Array.isArray(docMetaJsonObj.attachments_names) ? docMetaJsonObj.attachments_names : []
            const adressen = new Map<string, string>()
            urls.forEach((url, i) => {
              const name = namen[i]
              if (typeof url === 'string' && typeof name === 'string') adressen.set(name, url)
            })
            if (adressen.size > 0 && typeof docMetaJsonObj.markdown === 'string') {
              const umgeschrieben = ersetzePdfLinks(docMetaJsonObj.markdown, adressen)
              docMetaJsonObj.markdown = umgeschrieben.markdown
              if (umgeschrieben.ersetzt > 0) {
                FileLogger.info('ingestion', 'PDF-Links im Body auf Anhang-Adressen umgeschrieben', { fileId, ersetzt: umgeschrieben.ersetzt })
                if (jobId) await emitIngestTraceEvent(repo, jobId, 'attachments_links_rewritten', { ersetzt: umgeschrieben.ersetzt })
              }
            }
          }
          
          if (markdownResult.imageErrors.length > 0) {
            FileLogger.warn('ingestion', 'Fehler beim Verarbeiten einiger Markdown-Bilder', {
              fileId,
              errorCount: markdownResult.imageErrors.length,
            })
            if (jobId) {
              bufferLog(jobId, {
                phase: 'markdown_images_errors',
                message: `${markdownResult.imageErrors.length} Fehler beim Verarbeiten der Markdown-Bilder`,
              })
            }
          }
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error)
          FileLogger.warn('ingestion', 'Fehler beim Verarbeiten der Markdown-Bilder/Cover', {
            fileId,
            error: errorMessage,
          })
          // Bei Fehlern: Original-Markdown verwenden
          if (body && typeof body === 'string' && body.trim().length > 0) {
            docMetaJsonObj.markdown = body.trim()
          }
        }
      } else if (!medienOeffentlich) {
        // E16/F3: interne Datei — nur einzeln freigegebene Bilder gehen in die Medienablage.
        const intern = await publiziereInterneMedien({
          medien: medienFreigabe, provider, shadowTwinFolderId, libraryId, fileId,
          scope: isSessionMode ? 'sessions' : 'books', libraryConfig,
          docMeta: docMetaJsonObj, markdown: typeof body === 'string' ? body.trim() : '',
        })
        for (const key of Object.keys(docMetaJsonObj)) delete docMetaJsonObj[key]
        Object.assign(docMetaJsonObj, intern.docMeta)
        if (intern.markdown.length > 0) docMetaJsonObj.markdown = intern.markdown
        // Der Slides-Abgleich unten liest metaEffective: dieselbe Fassung dort.
        if (Array.isArray(intern.docMeta.slides)) metaEffective.slides = intern.docMeta.slides
        else delete metaEffective.slides
        FileLogger.info('ingestion', 'Interne Datei: Medien ohne Medienablage', {
          fileId, hochgeladen: [...intern.hochgeladen.keys()], fehler: intern.fehler, entfernteAdressen: intern.entfernteAdressen,
        })
        if (jobId) {
          await emitIngestTraceEvent(repo, jobId, 'freigabe_intern_medien', {
            hochgeladen: [...intern.hochgeladen.keys()], fehler: intern.fehler.map((f) => `${f.name}: ${f.grund}`), entfernteAdressen: intern.entfernteAdressen,
          })
          if (intern.fehler.length > 0 || intern.entfernteAdressen.length > 0) {
            bufferLog(jobId, {
              phase: 'freigabe_intern_medien',
              message: [
                intern.fehler.length > 0 ? `Freigegebene Bilder nicht veröffentlicht: ${intern.fehler.map((f) => `${f.name} (${f.grund})`).join(', ')}` : '',
                intern.entfernteAdressen.length > 0 ? `Adressen eines früheren Laufs aus der Lesersicht entfernt: ${intern.entfernteAdressen.join(', ')}` : '',
              ].filter(Boolean).join('; '),
            })
          }
        }
      } else {
        // Kein Provider oder kein Body: Markdown unverändert verwenden
        if (body && typeof body === 'string' && body.trim().length > 0) {
          docMetaJsonObj.markdown = body.trim()
        }
      }
      // E16/F3: Eine interne Datei traegt den Wert in der Lesersicht, auch wenn er aus der
      // Mindest-Freigabe kommt — die Besucher-Filter lesen `docMetaJson.freigabe`. Bei
      // „oeffentlich" bleibt die Lesersicht wie vor F3 (Feld nur, wenn das Frontmatter es hat).
      if (!medienOeffentlich) docMetaJsonObj.freigabe = medienFreigabe.freigabe
      // Zusammenfassung: finaler Stand aller Medien-Felder nach Stufe 1 + 2 + Markdown-Bilder
      {
        const summaryFields = ['coverImageUrl', 'coverThumbnailUrl', 'galleryImageUrls', 'speakers_image_url', 'authors_image_url', 'attachments_url'] as const
        const summary: Record<string, { value: string; isUrl: boolean }> = {}
        for (const fk of summaryFields) {
          const v = docMetaJsonObj[fk]
          if (v == null) continue
          if (Array.isArray(v)) {
            (v as unknown[]).forEach((entry, i) => {
              const s = typeof entry === 'string' ? entry : JSON.stringify(entry)
              summary[`${fk}[${i}]`] = { value: s.slice(0, 140), isUrl: s.startsWith('http') }
            })
          } else if (typeof v === 'string') {
            summary[fk] = { value: v.slice(0, 140), isUrl: v.startsWith('http') }
          }
        }
        const allResolved = Object.values(summary).every(e => e.isUrl)
        const unresolvedCount = Object.values(summary).filter(e => !e.isUrl).length
        FileLogger.info('ingestion', '[MEDIEN-SUMMARY] Finaler Stand aller Medien-Felder vor Upsert', {
          fileId, allResolved, unresolvedCount, totalFields: Object.keys(summary).length, summary,
        })
        if (unresolvedCount > 0) {
          FileLogger.warn('ingestion', '[MEDIEN-SUMMARY] Nicht alle Medien-Felder enthalten Azure-URLs!', {
            fileId,
            unresolvedFields: Object.entries(summary).filter(([, e]) => !e.isUrl).map(([k, e]) => `${k}=${e.value}`),
          })
        }

        // Trace-Event in MongoDB speichern, damit es im Job-Dokument sichtbar ist
        if (jobId) {
          try {
            const fieldEntries = Object.entries(summary).map(([k, e]) => `${k}: ${e.isUrl ? '✓ URL' : '✗ ' + e.value.slice(0, 60)}`)
            await repo.traceAddEvent(jobId, {
              spanId: 'ingest',
              name: 'media_fields_resolved',
              level: allResolved ? 'info' : 'warn',
              attributes: {
                allResolved,
                unresolvedCount,
                totalFields: Object.keys(summary).length,
                fields: fieldEntries,
              },
            })
          } catch { /* Trace-Fehler ignorieren */ }
        }
      }

      // WICHTIG: Stelle sicher, dass die aktualisierten Slides (mit Azure-URLs) in docMetaJsonObj sind
      if (metaEffective.slides && Array.isArray(metaEffective.slides)) {
        docMetaJsonObj.slides = metaEffective.slides
      }
      
      // PDF-Upload des Originals. Welle Q2 schliesst N7: Es entscheidet `original_display`
      // (mit Freigabe und original_storage, `ablage-entscheidung.ts`), nicht mehr `url`.
      // Bestandsschutz: Ist nichts eingestellt (Vorgabe) und `url` gesetzt, bleibt es beim
      // alten Verhalten (kein Upload) — laut im Job-Log, siehe `originalPdfHochladen`.
      const pdfUpload = originalPdfHochladen({ originale, url: docMetaJsonObj.url })
      if (pdfUpload.hinweis && jobId) bufferLog(jobId, { phase: 'originale_pdf', message: pdfUpload.hinweis })
      // Welle Q2-Sichtbarkeit: EIN Ergebnis je Lauf (hochgeladen ja/nein mit Grund) als Ereignis original_pdf.
      let pdfErgebnis: OriginalPdfErgebnis | null = pdfAusgangslage({ originale, hochladen: pdfUpload.hochladen, hinweis: pdfUpload.hinweis, providerDa: Boolean(provider) })
      if (pdfUpload.hochladen && provider) {
        try {
          // Bestimme Scope basierend auf Dokumenttyp
          const scope: 'books' | 'sessions' = isSessionMode ? 'sessions' : 'books'
          
          // Lade Original-PDF vom Storage Provider
          // fileId sollte das Original-PDF sein (aus job.correlation.source.itemId)
          const pdfItem = await provider.getItemById(fileId)
          if (pdfItem && pdfItem.type === 'file') {
            const pdfMimeType = pdfItem.metadata?.mimeType || ''
            // Nur PDFs hochladen
            const istPdf = pdfMimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf')
            if (istPdf && nichtBildGesperrt(medienWeiche, 'Original-PDF (url)')) {
              // H4b-4: Das Original geht vom Geraet nicht in die Medienablage; vermerkt, Meldung am Ende.
              pdfErgebnis = { hochgeladen: false, grund: 'geraet' }
            } else if (istPdf) {
              // Bleibt stehen, wenn unten Konfiguration oder Container fehlen.
              pdfErgebnis = { hochgeladen: false, grund: 'kein_web_speicher' }
              FileLogger.info('ingestion', 'Lade Original-PDF für Azure-Upload', {
                fileId,
                fileName: pdfItem.metadata?.name || fileName,
              })
              if (jobId) {
                bufferLog(jobId, {
                  phase: 'pdf_upload_start',
                  message: `Lade Original-PDF hoch: ${pdfItem.metadata?.name || fileName}`,
                })
              }
              
              // Bestimme Original-Dateiname (aus PDF-Item oder fileName)
              const originalPdfFileName = pdfItem.metadata?.name || fileName
              
              // Stelle sicher, dass Dateiname .pdf Endung hat
              const sanitizedPdfFileName = originalPdfFileName.toLowerCase().endsWith('.pdf')
                ? originalPdfFileName
                : `${originalPdfFileName.replace(/\.[^/.]+$/, '')}.pdf`
              
              // Azure Storage Service für PDF-Upload
              const azureConfig = resolveMediaConfig(libraryConfig)
              if (azureConfig) {
                const azureStorageInstance = new AzureStorageService(libraryConfig)
                
                if (azureStorageInstance.isConfigured()) {
                  // Prüfe ob Container existiert
                  const containerExists = await azureStorageInstance.containerExists(azureConfig.containerName)
                  if (containerExists) {
                    // Prüfe ob PDF bereits existiert (Deduplizierung)
                    const pdfExists = await azureStorageInstance.pdfExistsWithScope(
                      azureConfig.containerName,
                      libraryId,
                      scope,
                      fileId,
                      sanitizedPdfFileName
                    )
                    
                    let pdfUrl: string
                    if (pdfExists) {
                      // PDF bereits vorhanden - verwende vorhandene URL
                      pdfUrl = azureStorageInstance.getPdfUrlWithScope(
                        azureConfig.containerName,
                        libraryId,
                        scope,
                        fileId,
                        sanitizedPdfFileName
                      )
                      FileLogger.info('ingestion', 'PDF bereits vorhanden, verwende vorhandene URL', {
                        fileId,
                        pdfUrl,
                      })
                      if (jobId) {
                        bufferLog(jobId, {
                          phase: 'pdf_upload_deduplicated',
                          message: `PDF bereits vorhanden: ${sanitizedPdfFileName}`,
                        })
                      }
                    } else {
                      // Versuche Streaming-Upload, wenn möglich (direkt vom Dateisystem)
                      // Prüfe, ob Provider einen direkten Dateipfad liefern kann
                      let useStreaming = false
                      let filePath: string | undefined = undefined
                      
                      try {
                        // Prüfe, ob Provider getPathById unterstützt
                        // getPathById gibt einen relativen Pfad zurück - wir müssen den Library-Path kennen
                        if ('getPathById' in provider && typeof provider.getPathById === 'function') {
                          const relativePath = await provider.getPathById(fileId)
                          
                          if (typeof relativePath === 'string' && relativePath !== '/') {
                            // Hole Library-Path aus Library-Service
                            try {
                              const { LibraryService } = await import('@/lib/services/library-service')
                              const libService = LibraryService.getInstance()
                              const library = await libService.getLibrary(userEmail, libraryId)
                              
                              if (library && library.path) {
                                // Konstruiere absoluten Pfad: library.path + relativePath
                                const pathLib = await import('path')
                                // Entferne führenden Slash vom relativen Pfad, falls vorhanden
                                const cleanRelativePath = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath
                                const absolutePath = pathLib.join(library.path, cleanRelativePath)
                                
                                // Prüfe, ob Datei existiert
                                try {
                                  const stats = await fs.stat(absolutePath)
                                  if (stats.isFile()) {
                                    filePath = absolutePath
                                    useStreaming = true
                                    FileLogger.info('ingestion', 'Streaming-Upload möglich - verwende direkten Dateipfad', {
                                      fileId,
                                      filePath,
                                      relativePath,
                                      libraryPath: library.path,
                                      fileSize: stats.size,
                                    })
                                  }
                                } catch {
                                  // Datei nicht gefunden oder kein Zugriff - Fallback auf Buffer
                                  FileLogger.debug('ingestion', 'Datei nicht gefunden oder kein Zugriff, verwende Buffer-Fallback', {
                                    fileId,
                                    absolutePath,
                                  })
                                }
                              }
                            } catch (libError) {
                              // Library-Service Fehler - Fallback auf Buffer
                              FileLogger.debug('ingestion', 'Library-Path konnte nicht ermittelt werden, verwende Buffer-Fallback', {
                                fileId,
                                error: libError instanceof Error ? libError.message : String(libError),
                              })
                            }
                          }
                        }
                      } catch {
                        // getPathById nicht verfügbar oder Fehler - Fallback auf Buffer
                      }
                      
                      if (useStreaming && filePath) {
                        // Streaming-Upload direkt vom Dateisystem
                        pdfUrl = await azureStorageInstance.uploadPdfToScopeFromFile(
                          azureConfig.containerName,
                          libraryId,
                          scope,
                          fileId,
                          sanitizedPdfFileName,
                          filePath
                        )
                        FileLogger.info('ingestion', 'PDF erfolgreich auf Azure hochgeladen (via Stream)', {
                          fileId,
                          pdfUrl,
                          fileName: sanitizedPdfFileName,
                          filePath,
                        })
                      } else {
                        // Fallback: Buffer-basierter Upload (für OneDrive oder wenn Streaming nicht möglich)
                        FileLogger.info('ingestion', 'Verwende Buffer-basierten Upload (Streaming nicht möglich)', {
                          fileId,
                          fileName: sanitizedPdfFileName,
                        })
                        const pdfBinary = await provider.getBinary(fileId)
                        const pdfBuffer = Buffer.from(await pdfBinary.blob.arrayBuffer())
                        
                        pdfUrl = await azureStorageInstance.uploadPdfToScope(
                          azureConfig.containerName,
                          libraryId,
                          scope,
                          fileId,
                          sanitizedPdfFileName,
                          pdfBuffer
                        )
                        FileLogger.info('ingestion', 'PDF erfolgreich auf Azure hochgeladen', {
                          fileId,
                          pdfUrl,
                          fileName: sanitizedPdfFileName,
                        })
                        if (jobId) {
                          bufferLog(jobId, {
                            phase: 'pdf_upload_completed',
                            message: `PDF hochgeladen: ${sanitizedPdfFileName}`,
                          })
                          await emitIngestTraceEvent(repo, jobId, 'pdf_uploaded', {
                            fileId,
                            fileName: sanitizedPdfFileName,
                            pdfUrl,
                            scope,
                          })
                        }
                      }
                    }
                    
                    // Setze URL in docMetaJsonObj
                    docMetaJsonObj.url = pdfUrl
                    pdfErgebnis = { hochgeladen: true, grund: pdfExists ? 'bereits_vorhanden' : 'hochgeladen', adresse: pdfUrl }
                    FileLogger.info('ingestion', 'PDF-URL in docMetaJson gesetzt', {
                      fileId,
                      url: pdfUrl,
                    })
                  } else {
                    FileLogger.warn('ingestion', 'Azure Container existiert nicht, überspringe PDF-Upload', {
                      fileId,
                      containerName: azureConfig.containerName,
                    })
                    if (jobId) {
                      bufferLog(jobId, {
                        phase: 'pdf_upload_skipped',
                        message: `Azure Container existiert nicht: ${azureConfig.containerName}`,
                      })
                    }
                  }
                } else {
                  FileLogger.warn('ingestion', 'Azure Storage nicht konfiguriert, überspringe PDF-Upload', {
                    fileId,
                  })
                }
              } else {
                FileLogger.warn('ingestion', 'Azure Storage Config nicht verfügbar, überspringe PDF-Upload', {
                  fileId,
                })
              }
            } else {
              pdfErgebnis = { hochgeladen: false, grund: 'kein_pdf' }
              FileLogger.debug('ingestion', 'Item ist kein PDF, überspringe PDF-Upload', {
                fileId,
                mimeType: pdfMimeType,
                fileName: pdfItem.metadata?.name || fileName,
              })
            }
          } else {
            pdfErgebnis = { hochgeladen: false, grund: 'nicht_gefunden' }
            FileLogger.warn('ingestion', 'PDF-Item nicht gefunden oder kein File', {
              fileId,
              itemType: pdfItem?.type,
            })
          }
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error)
          pdfErgebnis = { hochgeladen: false, grund: 'fehler', meldung: errorMessage }
          FileLogger.warn('ingestion', 'Fehler beim PDF-Upload (nicht kritisch)', {
            fileId,
            error: errorMessage,
          })
          if (jobId) {
            bufferLog(jobId, {
              phase: 'pdf_upload_error',
              message: `PDF-Upload fehlgeschlagen: ${errorMessage}`,
            })
            await emitIngestTraceEvent(repo, jobId, 'pdf_upload_failed', {
              fileId,
              error: errorMessage,
            })
          }
          // Fehler nicht werfen - PDF-Upload ist optional
        }
      } else if (docMetaJsonObj.url) {
        FileLogger.info('ingestion', 'docMetaJson.url bereits vorhanden, überspringe PDF-Upload', {
          fileId,
          existingUrl: docMetaJsonObj.url,
        })
      }
      if (jobId && pdfErgebnis) await emitIngestTraceEvent(repo, jobId, 'original_pdf', pdfAttribute(pdfErgebnis))
      
      // chunksUpserted wird später nach dem Embedding gesetzt, initialisiere mit 0
      let chunksUpserted = 0
      
      // Adresse stabil halten (Owner 26.11.2026, adresse-bewahren.ts): Traegt das Dokument im Index
      // schon eine Adresse, bleibt sie — der neue Vorschlag aus dem Frontmatter wird verworfen und genannt.
      try {
        const adresse = entscheideSlug(docMetaJsonObj.slug, await ladeBestehendenSlug(ort, fileId))
        if (adresse.herkunft === 'bestehend') {
          docMetaJsonObj.slug = adresse.slug
          if (adresse.verworfen) {
            FileLogger.info('ingestion', 'Bestehende Adresse behalten', { fileId, slug: adresse.slug, verworfen: adresse.verworfen })
            if (jobId) await emitIngestTraceEvent(repo, jobId, 'slug_preserved', { slug: adresse.slug, verworfen: adresse.verworfen })
          }
        }
      } catch (error) {
        // Ohne den bisherigen Eintrag ist die alte Adresse unbekannt; der Lauf nimmt die neue und sagt es.
        const grund = error instanceof Error ? error.message : String(error)
        FileLogger.warn('ingestion', 'Bestehende Adresse nicht lesbar — neue Adresse gilt', { fileId, error: grund })
        if (jobId) await emitIngestTraceEvent(repo, jobId, 'slug_preserved', { slug: null, grund })
      }

      if (typeof (docMetaJsonObj as { slug?: unknown }).slug !== 'string' || !(docMetaJsonObj as { slug?: string }).slug?.trim()) {
        docMetaJsonObj.slug = buildDocumentSlugFallback(
          fileName,
          (docMetaJsonObj as { source_file?: unknown }).source_file as string | undefined,
          (docMetaJsonObj as { title?: unknown }).title as string | undefined,
        )
      }

      // Herkunft nur informativ (Tooltip): Ordner + Dateiname ohne Client-Dekodierung von fileId
      {
        const hintedRaw = metaEffective[INGEST_META_SOURCE_FILE_NAME_KEY]
        const hinted =
          typeof hintedRaw === 'string' && hintedRaw.trim().length > 0 ? hintedRaw.trim() : ''
        delete (docMetaJsonObj as Record<string, unknown>)[INGEST_META_SOURCE_FILE_NAME_KEY]
        delete (metaEffective as Record<string, unknown>)[INGEST_META_SOURCE_FILE_NAME_KEY]

        const decoded = tryDecodeRelativePathFromFileId(fileId)
        let sourcePath = ''
        let sourceFileName = ''
        if (decoded) {
          const norm = decoded.replace(/\\/g, '/')
          const lastSlash = norm.lastIndexOf('/')
          sourcePath = lastSlash >= 0 ? norm.slice(0, lastSlash) : ''
          const baseFromDecode = lastSlash >= 0 ? norm.slice(lastSlash + 1) : norm
          sourceFileName = hinted || baseFromDecode
        } else {
          sourcePath = ''
          sourceFileName = hinted || fileName
        }
        ;(docMetaJsonObj as Record<string, unknown>).sourcePath = sourcePath
        ;(docMetaJsonObj as Record<string, unknown>).sourceFileName = sourceFileName
      }

      const mongoDoc: DocMeta = {
        user: userEmail,
        libraryId,
        fileId,
        fileName,
        authors: Array.isArray((docMetaJsonObj as { authors?: unknown }).authors) ? ((docMetaJsonObj as { authors?: unknown[] }).authors as string[]) : undefined,
        year: ((): number | undefined => {
          const y = (docMetaJsonObj as { year?: unknown }).year;
          if (typeof y === 'number' && Number.isFinite(y)) return y;
          if (typeof y === 'string' && y.trim().length > 0) {
            const parsed = Number(y.trim());
            if (Number.isFinite(parsed)) return parsed;
          }
          return undefined;
        })(),
        region: typeof (docMetaJsonObj as { region?: unknown }).region === 'string' ? (docMetaJsonObj as { region: string }).region : undefined,
        docType: typeof (docMetaJsonObj as { docType?: unknown }).docType === 'string' ? (docMetaJsonObj as { docType: string }).docType : undefined,
        source: typeof (docMetaJsonObj as { source?: unknown }).source === 'string' ? (docMetaJsonObj as { source: string }).source : undefined,
        tags: Array.isArray((docMetaJsonObj as { tags?: unknown }).tags) ? ((docMetaJsonObj as { tags?: unknown[] }).tags as string[]) : undefined,
        // Zusätzliche Metadaten-Felder aus Frontmatter extrahieren
        title: typeof (docMetaJsonObj as { title?: unknown }).title === 'string' ? (docMetaJsonObj as { title: string }).title : undefined,
        shortTitle: typeof (docMetaJsonObj as { shortTitle?: unknown }).shortTitle === 'string' ? (docMetaJsonObj as { shortTitle: string }).shortTitle : undefined,
        slug: typeof (docMetaJsonObj as { slug?: unknown }).slug === 'string' ? (docMetaJsonObj as { slug: string }).slug : undefined,
        summary: typeof (docMetaJsonObj as { summary?: unknown }).summary === 'string' ? (docMetaJsonObj as { summary: string }).summary : undefined,
        teaser: typeof (docMetaJsonObj as { teaser?: unknown }).teaser === 'string' ? (docMetaJsonObj as { teaser: string }).teaser : undefined,
        topics: Array.isArray((docMetaJsonObj as { topics?: unknown }).topics) ? ((docMetaJsonObj as { topics?: unknown[] }).topics as string[]) : undefined,
        chunkCount: chunksUpserted, // Wird später aktualisiert
        chaptersCount,
        upsertedAt: new Date().toISOString(),
        docMetaJson: docMetaJsonObj,
        chapters: chaptersForMongo,
      }
      // Collection-Name aus Config holen (bereits oben definiert)
      // Index-Aufbau ist best-effort: Aufrufer erwartet, dass Indizes
      // lazy/idempotent angelegt werden. Fehler hier sollen den
      // Ingest nicht blockieren, aber sichtbar bleiben
      // (chat-contracts.mdc §2).
      try {
        await ensureFacetIndexes(ort, facetDefs)
      } catch (err) {
        console.warn('[chat/ingest] ensureFacetIndexes fehlgeschlagen:', err)
      }
      // Facettenwerte dynamisch zusätzlich in mongoDoc spiegeln
      try {
        const sanitized = ((metaEffective as Record<string, unknown>)['__sanitized'] as Record<string, unknown>) || (metaEffective || {}) as Record<string, unknown>
        for (const d of facetDefs) {
          const v = getTopLevelValue(sanitized, d)
          if (v !== undefined && v !== null) {
            // Spezielle Behandlung für year: Validierung um NaN zu vermeiden
            if (d.metaKey === 'year') {
              let yearValue: number | undefined = undefined;
              if (typeof v === 'number' && Number.isFinite(v)) {
                yearValue = v;
              } else if (typeof v === 'string' && v.trim().length > 0) {
                const parsed = Number(v.trim());
                if (Number.isFinite(parsed)) {
                  yearValue = parsed;
                }
              }
              // Nur setzen wenn gültig, sonst undefined (wird nicht gesetzt)
              if (yearValue !== undefined) {
                (mongoDoc as Record<string, unknown>)[d.metaKey] = yearValue;
              }
            } else {
              (mongoDoc as Record<string, unknown>)[d.metaKey] = v
            }
          }
        }
      } catch (err) {
        // Facet-Spiegelung ist best-effort: Fehler in der Konvertierung
        // einzelner Felder darf nicht den ganzen Ingest brechen.
        console.warn('[chat/ingest] Facet-Mirroring in mongoDoc fehlgeschlagen:', err)
      }
      // WICHTIG: Das finale Markdown verwenden (mit Azure-Bild-URLs)
      // Dieses Markdown wird an Secretary Service RAG API gesendet
      const baseMarkdown = typeof docMetaJsonObj.markdown === 'string' && docMetaJsonObj.markdown.trim().length > 0
        ? docMetaJsonObj.markdown.trim()
        : (body && typeof body === 'string' && body.trim().length > 0 ? body.trim() : '')
      
      if (!baseMarkdown || baseMarkdown.length === 0) {
        FileLogger.warn('ingestion', 'Kein Markdown für Embedding verfügbar', { fileId })
        if (jobId) bufferLog(jobId, { phase: 'ingest_no_markdown', message: 'Kein Markdown für Embedding verfügbar' })
        return { chunksUpserted: 0, docUpserted: true, index: libraryKey, imageErrors: imageErrors ?? undefined, slideImages, originalBefunde: originale.befunde }
      }
      
      // Metadaten als Text-Präfix vor das Markdown setzen, um Embedding-Qualität zu verbessern
      // m5: Facetten mit Ingest-Kontext (z. B. Status mit Bedeutung) in jeden Chunk
      const metadataPrefix = buildMetadataPrefix(docMetaJsonObj, facetDefs)
      const bodyMarkdown = metadataPrefix ? `${metadataPrefix}\n\n${DOKUMENT_BODY_MARKER}\n\n${baseMarkdown}` : baseMarkdown
      // Unsichtbarer Anhang (Transkripte der verbundenen Quellen) nur im
      // eingebetteten Text; `docMetaJsonObj.markdown` (Anzeige) bleibt der Body.
      const anhangOffset = bodyMarkdown.length + 2
      const finalMarkdown = sourceAppendix ? `${bodyMarkdown}\n\n${sourceAppendix.markdown}` : bodyMarkdown

      // Secretary Service RAG Embedding aufrufen
      FileLogger.info('ingestion', 'Starte RAG Embedding über Secretary Service', {
        fileId, markdownLength: finalMarkdown.length, metadataPrefixLength: metadataPrefix?.length || 0,
        anhangLength: sourceAppendix?.markdown.length || 0, anhangKapitel: sourceAppendix?.sections.length || 0,
      })
      if (jobId) bufferLog(jobId, { phase: 'ingest_rag_start', message: `RAG Embedding gestartet: ${finalMarkdown.length} Zeichen (${metadataPrefix?.length || 0} Zeichen Metadaten-Präfix, ${sourceAppendix?.markdown.length || 0} Zeichen Anhang in ${sourceAppendix?.sections.length || 0} Kapiteln)` })
      
      if (vorberechnet && vorberechnet.dimension !== retrieverCtx.dimension) {
        throw new Error(`Embedding-Datei ${vorberechnet.herkunft} hat Dimension ${vorberechnet.dimension}, die Library ${retrieverCtx.dimension}`)
      }
      // H4b-4 (E17 a): Auf dem Geraet rechnet der Secretary mit Ticket; Modell und Dimension muessen passen.
      const geraetSenden = vorberechnet ? undefined : await einbettungsSenderFuer(libraryId, jobId)
      const einbettungSoll = () => ({ modell: retrieverCtx.embeddingConfig.model, dimension: retrieverCtx.dimension })
      let ragResult
      try {
        ragResult = vorberechnet
          ? { chunks: vorberechnet.chunks, dimensions: vorberechnet.dimension, model: vorberechnet.modell }
          : await embedDocumentWithSecretary(finalMarkdown, ctx, {
          documentId: fileId,
          meta: {
            fileName,
            libraryId,
            userEmail,
          },
          // Welle K1: auch ohne Job (Publizieren, Promotion) traegt die Metrik die Library.
          korrelation: { libraryId, jobId, sourceItemId: fileId },
          senden: geraetSenden,
        })
        if (geraetSenden) {
          pruefeEinbettungPasst(
            { modell: ragResult.model, dimension: ragResult.dimensions, vektoren: ragResult.chunks.map((c) => c.embedding) },
            einbettungSoll(), `von „${fileName}“`,
          )
        }
        FileLogger.info('ingestion', 'RAG Embedding erfolgreich', { fileId, chunks: ragResult.chunks.length, dimensions: ragResult.dimensions, model: ragResult.model })
        if (jobId) bufferLog(jobId, { phase: 'ingest_rag_done', message: `RAG Embedding abgeschlossen: ${ragResult.chunks.length} Chunks, ${ragResult.dimensions} Dimensionen` })
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error)
        FileLogger.error('ingestion', 'RAG Embedding fehlgeschlagen', { fileId, error: errorMessage })
        if (jobId) bufferLog(jobId, { phase: 'ingest_rag_failed', message: `RAG Embedding fehlgeschlagen: ${errorMessage}` })
        throw error
      }
      
      // MongoDB-Vektoren aus RAG-Chunks bauen (mit Facetten-Metadaten)
      const facetValues = extractFacetValues(mongoDoc, docMetaJsonObj, facetDefs)
      // D7: Seite je Chunk aus den Ankern DESSELBEN Textes, der eingebettet wurde
      // (Chunk-Offsets beziehen sich auf finalMarkdown); ohne Anker keine Seiten.
      // Mit Anhang: Body-Anker und Anhang-Anker getrennt, sonst faerben PDF-Seiten des Anhangs auf den Body ab.
      const pageSpans = anhangPageSpans(bodyMarkdown, sourceAppendix, anhangOffset)
      const vectors = buildVectorDocuments(ragResult, fileId, fileName, libraryId, userEmail, facetValues, pageSpans)
      const anhangChunks = markiereAnhangChunks(vectors, sourceAppendix, anhangOffset)
      if (sourceAppendix) {
        FileLogger.info('ingestion', 'Anhang-Chunks markiert', { fileId, anhangChunks, gesamt: vectors.length })
        if (jobId) bufferLog(jobId, { phase: 'ingest_anhang', message: `${anhangChunks} von ${vectors.length} Chunks stammen aus dem Anhang (${sourceAppendix.sections.length} Quellen)` })
        // Welle Q1-Sichtbarkeit: bufferLog landet nicht im Job — erst der Trace macht ueber job_status
        // pruefbar, ob der Volltext in der Suche ist.
        if (jobId) {
          await emitIngestTraceEvent(repo, jobId, 'ingest_anhang_chunks', {
            anhangChunks,
            gesamt: vectors.length,
            quellen: sourceAppendix.sections.map((s) => s.sourceName),
            zeichen: sourceAppendix.markdown.length,
          })
        }
      }

      // Aktualisiere chunksUpserted mit der tatsächlichen Anzahl der Vektoren
      chunksUpserted = vectors.length
      
      // Aktualisiere chaptersForMongo mit korrekter chunkCount (falls Kapitel vorhanden)
      if (chaptersForMongo.length > 0 && chunksUpserted > 0) {
        // Vereinfachte Annahme: Chunks gleichmäßig auf Kapitel verteilt
        const chunksPerChapter = Math.ceil(chunksUpserted / chaptersForMongo.length)
        for (const chapter of chaptersForMongo) {
          chapter.chunkCount = chunksPerChapter
        }
      }
      
      // Dimension aus Retriever-Context verwenden
      const dimension = retrieverCtx.dimension
      
      // MongoDB-Vektoren upserten
      if (vectors.length > 0) {
        await upsertVectors(ort, vectors, dimension, retrieverCtx.ctx.library)
        FileLogger.info('ingestion', 'MongoDB-Vektoren upsertet', { fileId, chunks: chunksUpserted })
        if (jobId) bufferLog(jobId, { phase: 'ingest_vectors_upserted', message: `${chunksUpserted} Chunks in MongoDB upsertet` })
      }
      // Aufbau aus dem Ordner: Kapitel-Vektoren der Embedding-Datei (ADR 0015) — sonst bettet der Ingest keine Kapitel ein.
      if (vorberechnet && vorberechnet.kapitel.length > 0) {
        const kapitelVektoren = baueKapitelVektoren({ kapitel: vorberechnet.kapitel, fileId, fileName, libraryId, userEmail })
        await upsertVectors(ort, kapitelVektoren, dimension, retrieverCtx.ctx.library)
        FileLogger.info('ingestion', 'Kapitel-Vektoren aus der Embedding-Datei', { fileId, herkunft: vorberechnet.herkunft, kapitel: kapitelVektoren.length })
      }
      
      // Dokument-Embedding für globale Dokumentensuche erstellen
      let documentEmbedding: number[] | undefined = undefined
      try {
        const { buildDocumentTextForEmbedding } = await import('@/lib/ingestion/document-text-builder')
        const { embedQuestionWithSecretary } = await import('@/lib/chat/rag-embeddings')
        
        const documentText = buildDocumentTextForEmbedding(docMetaJsonObj, mongoDoc, facetDefs)
        if (vorberechnet) {
          // Aus der Embedding-Datei; traegt sie keinen Dokument-Vektor, bleibt das Meta-Dokument ohne (wie im Original).
          documentEmbedding = vorberechnet.dokumentVektor ?? undefined
          FileLogger.info('ingestion', 'Dokument-Vektor aus der Embedding-Datei', { fileId, herkunft: vorberechnet.herkunft, vorhanden: !!documentEmbedding })
        } else if (documentText.trim().length > 0) {
          FileLogger.info('ingestion', 'Erstelle Dokument-Embedding für globale Suche', { fileId, textLength: documentText.length })
          if (jobId) bufferLog(jobId, { phase: 'doc_embedding_start', message: 'Erstelle Dokument-Embedding für globale Suche' })
          
          documentEmbedding = await embedQuestionWithSecretary(documentText, retrieverCtx.ctx, undefined, geraetSenden)
          FileLogger.info('ingestion', 'Dokument-Embedding erstellt', { fileId, dimensions: documentEmbedding.length })
          if (jobId) bufferLog(jobId, { phase: 'doc_embedding_done', message: `Dokument-Embedding erstellt: ${documentEmbedding.length} Dimensionen` })
        } else {
          FileLogger.warn('ingestion', 'Kein Text für Dokument-Embedding verfügbar', { fileId })
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error)
        FileLogger.warn('ingestion', 'Fehler beim Erstellen des Dokument-Embeddings', { fileId, error: errorMessage })
        if (jobId) bufferLog(jobId, { phase: 'doc_embedding_failed', message: `Dokument-Embedding fehlgeschlagen: ${errorMessage}` })
        // Nicht werfen, da Hauptfunktionalität (Chunk-Embeddings) bereits erfüllt ist
      }
      // H4b-4: Ein Dokument-Vektor in falscher Laenge ginge an der Web-Instanz nicht durch — hier laut statt spaeter still.
      if (geraetSenden && documentEmbedding) {
        const soll = einbettungSoll()
        pruefeEinbettungPasst({ ...soll, vektoren: [documentEmbedding] }, soll, `des Dokuments „${fileName}“`)
      }
      
      // Debug: Logge docMetaJsonObj-Inhalt vor buildMetaDocument
      FileLogger.info('ingestion', 'docMetaJsonObj vor buildMetaDocument', {
        fileId,
        docMetaJsonObjKeys: Object.keys(docMetaJsonObj),
        docMetaJsonObjSample: {
          title: docMetaJsonObj.title,
          shortTitle: docMetaJsonObj.shortTitle,
          slug: docMetaJsonObj.slug,
          summary: typeof docMetaJsonObj.summary === 'string' ? docMetaJsonObj.summary.substring(0, 100) : docMetaJsonObj.summary,
          authors: docMetaJsonObj.authors,
          year: docMetaJsonObj.year,
          topics: docMetaJsonObj.topics,
        },
      })
      
      // Cover-Bild bewahren: upsertVectorMeta ersetzt docMetaJson per $set komplett.
      // Liefert die (neue) Transformation kein coverImageUrl — etwa weil
      // generateCoverImage=false ist oder das neue Template kein Cover-Feld im
      // Frontmatter mitbringt — wuerde ein bereits vorhandenes Cover sonst aus dem
      // bestehenden Mongo-Dokument geloescht. Darum hier das Cover des aktuell
      // gespeicherten Dokuments (gleiche fileId) als expliziten Carry-Forward
      // uebernehmen. Wird ein neues Cover generiert, ist coverImageUrl bereits
      // gesetzt und dieser Block greift nicht.
      // Diagnose-Felder: landen im Job-Trace (sichtbar im Job-Dokument als
      // 'cover_preserve'-Event) UND in der lokalen Dev-Konsole (FileLogger).
      const coverPreserveDiag: Record<string, unknown> = {
        fileId,
        isSessionMode,
        newCoverPresent:
          typeof docMetaJsonObj.coverImageUrl === 'string' &&
          (docMetaJsonObj.coverImageUrl as string).trim().length > 0,
        existingDocFound: false,
        existingHadCover: false,
        preserved: false,
        preservedThumbnail: false,
      }
      // Bestehendes Meta-Dokument EINMAL lesen — fuer die Cover-Bewahrung unten
      // und den Veroeffentlichungs-Status (upsertVectorMeta ersetzt docMetaJson komplett).
      let existingMetaDoc: Awaited<ReturnType<typeof getMetaByFileId>> = null
      if (!isSessionMode) {
        try {
          existingMetaDoc = await getMetaByFileId(ort, fileId)
        } catch (error) {
          coverPreserveDiag.error = error instanceof Error ? error.message : String(error)
          FileLogger.warn('ingestion', 'Bestehendes Meta-Dokument nicht lesbar', { fileId, error: coverPreserveDiag.error })
        }
      }
      if (!isSessionMode && !coverPreserveDiag.newCoverPresent) {
        try {
          coverPreserveDiag.existingDocFound = !!existingMetaDoc
          const existingDocMeta = existingMetaDoc?.docMetaJson as Record<string, unknown> | undefined
          const prevCover = existingDocMeta?.coverImageUrl
          coverPreserveDiag.existingHadCover = typeof prevCover === 'string' && prevCover.trim().length > 0
          coverPreserveDiag.existingCoverPreview = typeof prevCover === 'string' ? prevCover.slice(0, 120) : null
          if (typeof prevCover === 'string' && prevCover.trim().length > 0) {
            docMetaJsonObj.coverImageUrl = prevCover
            coverPreserveDiag.preserved = true
            const prevThumb = existingDocMeta?.coverThumbnailUrl
            if (typeof prevThumb === 'string' && prevThumb.trim().length > 0) {
              docMetaJsonObj.coverThumbnailUrl = prevThumb
              coverPreserveDiag.preservedThumbnail = true
            }
          }
        } catch (error) {
          coverPreserveDiag.error = error instanceof Error ? error.message : String(error)
        }
      } else {
        coverPreserveDiag.skippedReason = isSessionMode ? 'session_mode' : 'new_cover_present'
      }
      FileLogger.info('ingestion', 'Cover-Bewahrung (Mongo)', coverPreserveDiag)
      if (jobId) {
        try {
          await repo.traceAddEvent(jobId, {
            spanId: 'ingest',
            name: 'cover_preserve',
            level: coverPreserveDiag.error ? 'warn' : 'info',
            attributes: coverPreserveDiag,
          })
        } catch { /* Trace-Fehler nicht eskalieren */ }
      }

      // Veroeffentlichungs-Status bewahren (Befund 06.11.2026): ein Entwurf bleibt
      // beim Neu-Einlesen ein Entwurf — vorher ging `publication` mit dem
      // ersetzten docMetaJson verloren und der Eintrag wurde fuer Gaeste sichtbar.
      const existingPublication = (existingMetaDoc?.docMetaJson as Record<string, unknown> | undefined)?.publication
      if (docMetaJsonObj.publication === undefined && existingPublication && typeof existingPublication === 'object') {
        docMetaJsonObj.publication = existingPublication
      }
      // Uebersetzungen bewahren (ADR 0015, Owner 05.12.2026): Hand-Korrekturen, wirksame und
      // maschinelle Fassung, Fingerabdruck und Status. Hat sich das Original geaendert, zeigt
      // der Reiter „Uebersetzungen" sie als ueberholt, und der naechste Uebersetzungs-Job
      // uebersetzt neu (`uebersetzungPasstZumOriginal`). Vorher gingen sie hier verloren.
      bewahreUebersetzungen(docMetaJsonObj, existingMetaDoc?.docMetaJson)
      const publicationStatus = publicationStatusAus(docMetaJsonObj)

      // Meta-Dokument erstellen und speichern (ersetzt doc_meta Collection)
      // `user` ist, wer den Ingest ausgeloest hat; die Urheber stehen daneben (Welle Z1).
      const metaDoc = Object.assign(buildMetaDocument(
        mongoDoc,
        docMetaJsonObj,
        chaptersForMongo,
        chaptersCount,
        chunksUpserted,
        facetValues,
        userEmail
      ), urheberFelderFuerIndex(metaEffective))
      
      // Debug: Logge metaDoc-Inhalt nach buildMetaDocument
      FileLogger.info('ingestion', 'metaDoc nach buildMetaDocument', {
        fileId,
        metaDocKeys: Object.keys(metaDoc),
        metaDocSample: {
          title: metaDoc.title,
          shortTitle: metaDoc.shortTitle,
          slug: metaDoc.slug,
          summary: typeof metaDoc.summary === 'string' ? metaDoc.summary.substring(0, 100) : metaDoc.summary,
          authors: metaDoc.authors,
          year: metaDoc.year,
          topics: metaDoc.topics,
          docMetaJsonKeys: Object.keys(metaDoc.docMetaJson || {}),
        },
      })
      
      // Embedding zum Meta-Dokument hinzufügen (falls erstellt)
      if (documentEmbedding) {
        (metaDoc as Record<string, unknown>).embedding = documentEmbedding
      }
      
      // Vorheriger Stand fuer „Was ist neu?“; `null` = nicht lesbar, dann wird nichts behauptet.
      let vorherigerStand: Record<string, unknown> | undefined
      const warSichtbar = await getMetaByFileId(ort, fileId).then(
        (vorher) => {
          vorherigerStand = vorher?.docMetaJson as Record<string, unknown> | undefined
          return vorher !== null && publicationStatusAus(vorherigerStand) === 'published'
        },
        (error) => {
          FileLogger.warn('ingestion', 'Vorheriger Stand nicht lesbar — kein Vermerk „veroeffentlicht“', { fileId, error: String(error) })
          return null
        },
      )
      try {
        await upsertVectorMeta(ort, metaDoc, dimension, retrieverCtx.ctx.library)
        // Spiegel an den Chunks (siehe chunk-publication-status.ts); die Chunks liegen schon in MongoDB.
        const chunksMitStatus = await setChunkPublicationStatus(ort, fileId, publicationStatus)
        FileLogger.info('ingestion', 'Veroeffentlichungs-Status an Chunks gespiegelt', { fileId, publicationStatus, chunks: chunksMitStatus })
        // Welle Z1: Zum ersten Mal sichtbar (nicht beim Neu-Einlesen, nicht beim Aufbau aus dem Ordner).
        if (publicationStatus === 'published' && warSichtbar === false && !vorberechnet) {
          await meldeSichtbarkeit({ libraryId, userEmail, kanal: 'auftrag' }, 'veroeffentlicht', { id: fileId, name: fileName })
        }
        // Teil B (25.12.2026): Mail an den Owner, wenn Fremde jetzt etwas anderes sehen.
        if (!vorberechnet) {
          await meldeSeitenAenderung({ library: retrieverCtx.ctx.library, akteur: userEmail, name: fileName, vorher: vorherigerStand, nachher: docMetaJsonObj })
        }
        FileLogger.info('ingestion', 'Meta-Dokument gespeichert', { fileId, chunks: chunksUpserted, hasEmbedding: !!documentEmbedding })
        // Der Index hat sich geaendert: Nachbarn und Teppich ziehen von selbst nach (Owner 29.11.2026).
        const auffrischung = await fordereTeppichAuffrischungNachArbeit({ library: retrieverCtx.ctx.library, libraryId, userEmail, anlass: 'ingest' })
        if (auffrischung !== 'aus') FileLogger.info('ingestion', 'Auffrischung von Nachbarn und Teppich', { fileId, auffrischung })
        if (jobId) {
          bufferLog(jobId, { phase: 'meta_doc_upserted', message: `Meta-Dokument gespeichert: chunks=${chunksUpserted}, chapters=${chaptersCount}, embedding=${documentEmbedding ? 'ja' : 'nein'}` })
          await emitIngestTraceEvent(repo, jobId, 'meta_doc_upsert_done', {
            fileId,
            chunks: chunksUpserted,
            chapters: chaptersCount,
            hasEmbedding: !!documentEmbedding,
          })
        }
      } catch (e) {
        FileLogger.warn('ingestion', 'Fehler beim Speichern des Meta-Dokuments', { fileId, error: String(e) })
        // H4b-4: Lehnt die Web-Instanz das Meta-Dokument ab (Freigabe, Modell, Rechte), ist der Index unvollstaendig — laut.
        if (medienWeiche.ablage.art === 'web-instanz') throw e
        // Nicht werfen, da Hauptfunktionalität bereits erfüllt ist
      }
      const geraetMedien = meldungNichtHochgeladen(medienWeiche)
      if (geraetMedien) {
        FileLogger.warn('ingestion', 'Medien auf dem Gerät nicht hochgeladen', { fileId, nichtHochgeladen: medienWeiche.nichtHochgeladen })
        if (jobId) {
          bufferLog(jobId, { phase: 'geraet_medien_nicht_hochgeladen', message: geraetMedien })
          await emitIngestTraceEvent(repo, jobId, 'geraet_medien_nicht_hochgeladen', { nichtHochgeladen: medienWeiche.nichtHochgeladen })
        }
      }
      
      FileLogger.info('ingestion', 'Upsert abgeschlossen', { fileId, chunks: chunksUpserted, vectors: vectors.length, imageErrors: imageErrors?.length ?? 0 })
      if (jobId) bufferLog(jobId, { phase: 'ingest_completed', message: `Upsert abgeschlossen: ${chunksUpserted} Chunks (${vectors.length} Vektoren)` })
      // ADR 0015: Embedding-Datei und Veroeffentlichungsstand im Twin-Ordner nachziehen. Wirft nicht; der Grund steht im Ergebnis.
      // Beim Aufbau aus dem Ordner (vorberechnet) nicht: Die Dateien sind dort die Quelle.
      if (vorberechnet) return { chunksUpserted, docUpserted: true, index: libraryKey, imageErrors: imageErrors ?? undefined, slideImages, originalBefunde: originale.befunde }
      const verzeichnis = await zieheVerzeichnisNach({ library: retrieverCtx.ctx.library, userEmail, fileIds: [fileId], anlass: 'ingest', provider })
      if (jobId) {
        bufferLog(jobId, {
          phase: 'verzeichnis_nachgezogen',
          message: verzeichnis.nachgezogen ? `Verzeichnis nachgezogen (offen: ${verzeichnis.offen})` : `Verzeichnis nicht nachgezogen: ${verzeichnis.grund}`,
        })
      }
      return { chunksUpserted, docUpserted: true, index: libraryKey, imageErrors: imageErrors ?? undefined, slideImages, verzeichnis, originalBefunde: originale.befunde }
    } catch (err) {
      FileLogger.warn('ingestion', 'Doc‑Meta finales Update fehlgeschlagen', { fileId, err: String(err) })
      if (jobId) {
        bufferLog(jobId, { phase: 'doc_meta_final_failed', message: 'Doc‑Meta finales Update fehlgeschlagen' })
        await emitIngestTraceEvent(repo, jobId, 'doc_meta_upsert_failed', {
          vectorFileId: fileId,
          error: String(err),
        })
      }
      // Kritisch: Fehler weiterwerfen, damit Orchestrator den Step/Job als failed markiert
      throw err instanceof Error ? err : new Error(String(err))
    }
  }
}

/**
 * Löst einen Dateinamen oder ein Array von Dateinamen gegen binaryFragments auf.
 * Wenn der Wert bereits eine vollständige URL ist, wird er direkt übernommen.
 * Bei relativem Dateinamen wird in den fragments nach einer passenden URL gesucht.
 *
 * Unterstützt: String-Felder (coverImageUrl, author_image_url)
 * und Array-Felder (speakers_image_url, authors_image_url, attachments_url).
 */
export function resolveMediaFieldFromFragments(
  fieldKey: string,
  value: string | string[] | undefined,
  fragments: Array<{ name: string; url?: string }>,
): string | string[] | undefined {
  if (!value) return value

  const resolveOne = (name: string): string => {
    if (!name || name.trim().length === 0) return name
    if (name.startsWith('http://') || name.startsWith('https://')) return name
    const frag = fragments.find(f => f.name === name && f.url)
    return frag?.url || name
  }

  if (Array.isArray(value)) {
    return value.map(v => typeof v === 'string' ? resolveOne(v) : v)
  }

  return resolveOne(value)
}