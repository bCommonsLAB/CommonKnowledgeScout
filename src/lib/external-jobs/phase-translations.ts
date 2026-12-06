/**
 * @fileoverview External-Job Phase: phase-translations
 *
 * @description
 * Worker-Phase fuer die Doc-Translations Refactor: pro External Job
 * (`job_type: 'translation'`, `operation: 'translate'`) wird genau EINE
 * Ziel-Locale berechnet und atomar in `docMetaJson.translations.*.<locale>`
 * geschrieben. Status pro Locale wird in `docMetaJson.translationStatus.<locale>`
 * gefuehrt.
 *
 * Single Source of Truth fuer „welche Felder muessen uebersetzt werden?":
 * `getTranslatableFieldsForScope(viewType, scope)` aus dem ViewType-Registry.
 *
 * Diese Phase ist bewusst klein gehalten: sie laedt das Original aus Mongo,
 * delegiert die eigentliche LLM-Translation an `translateBookData` /
 * `translateSessionData` (oder einen generischen Translator) und schreibt das
 * Ergebnis zurueck. Sie ist NICHT mit der RAG-Pipeline gekoppelt.
 *
 * @module external-jobs/phase-translations
 */

import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import {
  getCollectionNameForLibrary,
  getMetaByFileId,
  setDocTranslationForLocale,
} from '@/lib/repositories/vector-repo'
import { LibraryService } from '@/lib/services/library-service'
import { getTranslatableFieldsForScope } from '@/lib/detail-view-types/registry'
import {
  translateBookData,
  translateSessionData,
  translateRefurbedDeviceData,
  translateGenericData,
} from '@/lib/chat/common/document-translation'
import { translateWebsiteData } from '@/lib/website/website-translation'
import { mapToBookDetail, mapToSessionDetail, mapToRefurbedDeviceDetail } from '@/lib/mappers/doc-meta-mappers'
import { finalizeMachineTranslation, uebersetzungPasstZumOriginal, type FinalizedTranslation } from '@/lib/doc-translations/machine-result'
import { zieheVerzeichnisNach } from '@/lib/library/verzeichnis-nachziehen'
import type { ExternalJob } from '@/types/external-job'
import { jobKorrelationsHeader } from '@/lib/external-jobs/job-korrelation'
import { mitVerbrauchsSchritt } from '@/lib/verbrauch/erschliessung-erfassen'
import type { TargetLanguage } from '@/lib/chat/constants'

/** Erwartete Optionen aus job.correlation.options (gesetzt vom Enqueue-Helper). */
interface PhaseTranslationsOptions {
  phase?: string
  sourceLocale?: string
  targetLocale?: string
  detailViewType?: string
  force?: boolean
}

/**
 * Fuehrt die Translation-Phase fuer einen einzelnen Job aus.
 *
 * Vorgehen:
 *  1. Lade Library + Original-DocMeta.
 *  2. Bestimme uebersetzbare Felder (Registry).
 *  3. Wenn nicht `force` und `translationStatus.<locale> === 'done'`, ueberspringen.
 *  4. Rufe LLM-Translation (BookDetail/SessionDetail) auf.
 *  5. Splitte das Resultat in `gallery` und `detail` gemaess Scope-Definition.
 *  6. Schreibe atomar via `setDocTranslationForLocale`.
 *
 * @returns kurzes Ergebnis-Objekt fuer Logging/Tracing.
 */
export async function runPhaseTranslations(job: ExternalJob): Promise<{
  fileId: string
  targetLocale: string
  written: { gallery: number; detail: number }
  skipped?: 'already_done'
}> {
  const repo = new ExternalJobsRepository()
  const opts = (job.correlation?.options || {}) as PhaseTranslationsOptions

  // ── 1) Source-Item & Library laden ────────────────────────────────────────
  const fileId = job.correlation?.source?.itemId
  if (!fileId) throw new Error('phase-translations: fileId (source.itemId) fehlt')
  const targetLocale = opts.targetLocale
  if (!targetLocale) throw new Error('phase-translations: targetLocale fehlt')
  const sourceLocale = opts.sourceLocale || 'de'

  const libraryService = LibraryService.getInstance()
  const library = await libraryService.getLibraryById(job.libraryId)
  if (!library) throw new Error('phase-translations: Library nicht gefunden')
  const libraryKey = getCollectionNameForLibrary(library)

  const meta = await getMetaByFileId(libraryKey, fileId)
  if (!meta) throw new Error('phase-translations: Doc-Meta nicht gefunden')
  const docMetaJson = (meta as { docMetaJson?: Record<string, unknown> }).docMetaJson || {}

  // ── 2) Detail-View-Typ + uebersetzbare Felder aus Registry ────────────────
  const viewType =
    opts.detailViewType ||
    (docMetaJson.detailViewType as string | undefined) ||
    'session'
  const galleryFields = getTranslatableFieldsForScope(viewType, 'gallery')
  const detailFields = getTranslatableFieldsForScope(viewType, 'detail')

  // ── 3) Idempotenz: bereits 'done' und noch fuer dieses Original? ─────────
  // Der Ingest behaelt Uebersetzungen (ADR 0015); ein geaendertes Original wird neu uebersetzt.
  const status = (docMetaJson.translationStatus as Record<string, string> | undefined) || {}
  if (!opts.force && status[targetLocale] === 'done' && uebersetzungPasstZumOriginal(docMetaJson, viewType, targetLocale)) {
    await repo.updateStep(job.jobId, 'phase-translations', {
      status: 'completed',
      details: { skipped: true, reason: 'already_done', targetLocale },
    })
    await repo.setStatus(job.jobId, 'completed')
    return { fileId, targetLocale, written: { gallery: 0, detail: 0 }, skipped: 'already_done' }
  }

  // ── 4) LLM-Translation (verwendet bestehende Translator-Helfer) ──────────
  await repo.updateStep(job.jobId, 'phase-translations', {
    status: 'running',
    startedAt: new Date(),
  })
  // Welle K1: Library, Job und uebersetztes Dokument an die Metrik des Secretary.
  const korrelation = jobKorrelationsHeader(job, { sourceItemId: fileId })
  let llmGallery: Record<string, unknown> = {}
  let llmDetail: Record<string, unknown> = {}
  let finalized: FinalizedTranslation
  try {
    if (viewType === 'book') {
      const bookData = mapToBookDetail({
        exists: true,
        fileId,
        docMetaJson,
        chapters: Array.isArray(meta.chapters) ? meta.chapters : undefined,
        fileName: typeof meta.fileName === 'string' ? meta.fileName : undefined,
        chunkCount: typeof meta.chunkCount === 'number' ? meta.chunkCount : undefined,
        chaptersCount: typeof meta.chaptersCount === 'number' ? meta.chaptersCount : undefined,
        upsertedAt: typeof meta.upsertedAt === 'string' ? meta.upsertedAt : undefined,
      } as unknown as Parameters<typeof mapToBookDetail>[0])
      const translated = await mitVerbrauchsSchritt('uebersetzung', () => translateBookData(
        bookData,
        targetLocale as TargetLanguage,
        sourceLocale,
        library.config?.publicPublishing?.apiKey,
        korrelation,
      ))
      ;({ gallery: llmGallery, detail: llmDetail } = splitByScope(
        translated as unknown as Record<string, unknown>,
        galleryFields,
        detailFields,
      ))
    } else if (viewType === 'session') {
      const sessionData = mapToSessionDetail({
        exists: true,
        fileId,
        docMetaJson,
        fileName: typeof meta.fileName === 'string' ? meta.fileName : undefined,
        chunkCount: typeof meta.chunkCount === 'number' ? meta.chunkCount : undefined,
        upsertedAt: typeof meta.upsertedAt === 'string' ? meta.upsertedAt : undefined,
      } as unknown as Parameters<typeof mapToSessionDetail>[0])
      const translated = await mitVerbrauchsSchritt('uebersetzung', () => translateSessionData(
        sessionData,
        targetLocale as TargetLanguage,
        sourceLocale,
        library.config?.publicPublishing?.apiKey,
        korrelation,
      ))
      ;({ gallery: llmGallery, detail: llmDetail } = splitByScope(
        translated as unknown as Record<string, unknown>,
        galleryFields,
        detailFields,
      ))
    } else if (viewType === 'refurbedDevice') {
      // RefurbedDevice (gebrauchte PCs/Notebooks): nur textuelle Felder uebersetzen
      // (title, summary, markdown, wofuerGeeignet, tags). Hardware-Specs und Modellname
      // bleiben unveraendert (universal).
      const refurbedData = mapToRefurbedDeviceDetail({
        exists: true,
        fileId,
        docMetaJson,
        fileName: typeof meta.fileName === 'string' ? meta.fileName : undefined,
        chunkCount: typeof meta.chunkCount === 'number' ? meta.chunkCount : undefined,
        upsertedAt: typeof meta.upsertedAt === 'string' ? meta.upsertedAt : undefined,
      } as unknown as Parameters<typeof mapToRefurbedDeviceDetail>[0])
      const translated = await mitVerbrauchsSchritt('uebersetzung', () => translateRefurbedDeviceData(
        refurbedData,
        targetLocale as TargetLanguage,
        sourceLocale,
        library.config?.publicPublishing?.apiKey,
        korrelation,
      ))
      ;({ gallery: llmGallery, detail: llmDetail } = splitByScope(
        translated as unknown as Record<string, unknown>,
        galleryFields,
        detailFields,
      ))
    } else {
      // Fallback: generischer Translator fuer alle ViewTypes ohne spezialisierte
      // Logik (testimonial, blog, climateAction, divaDocument, divaTexture, ...).
      //
      // Liest die `translatable`-Spec aus dem Registry und uebersetzt automatisch
      // alle dort gelisteten text/arrayOfText/topicLike-Felder. Bei leerer Spec
      // (z.B. divaTexture) ist es ein no-op und gibt das Original unveraendert
      // zurueck.
      //
      // Spezialisierte Translator (book, session, refurbedDevice) gehen hier nicht
      // hindurch - sie haben eigene Branches oben, weil sie Sub-Strukturen wie
      // chapters/slides oder spezielle Extraktoren brauchen.
      // Website-Seiten (Befund 02.12.2026): Body abschnittsweise, die Sektions-Marker
      // sieht das Modell nicht — sonst legte es gelegentlich Sektionen zusammen.
      const translated = await mitVerbrauchsSchritt('uebersetzung', () => viewType === 'website'
        ? translateWebsiteData(
          docMetaJson as Record<string, unknown>,
          targetLocale as TargetLanguage,
          sourceLocale,
          library.config?.publicPublishing?.apiKey,
          korrelation,
        )
        : translateGenericData(
          docMetaJson as Record<string, unknown>,
          viewType,
          targetLocale as TargetLanguage,
          sourceLocale,
          library.config?.publicPublishing?.apiKey,
          korrelation,
        ))
      ;({ gallery: llmGallery, detail: llmDetail } = splitByScope(
        translated as Record<string, unknown>,
        galleryFields,
        detailFields,
      ))
    }

    // ── Hand-Korrekturen wieder einsetzen + Marker-Guard (C4) ────────────────
    // Was ein Mensch im Archiv korrigiert hat, uebersteht jedes Neu-Uebersetzen.
    // Der Guard prueft die WIRKSAME Fassung: website-Markdown muss Sektions-Marker
    // und Bild-/Video-URLs behalten. Verstoss oder nicht zuordenbare Korrektur ->
    // Translation schlaegt fehl (Status 'failed'), nichts Kaputtes wird persistiert.
    finalized = finalizeMachineTranslation({ docMetaJson, viewType, locale: targetLocale, gallery: llmGallery, detail: llmDetail })
    llmGallery = finalized.gallery
    llmDetail = finalized.detail
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    await setDocTranslationForLocale(libraryKey, fileId, targetLocale, {
      status: 'failed',
      error: msg,
    })
    await repo.updateStep(job.jobId, 'phase-translations', {
      status: 'failed',
      endedAt: new Date(),
      error: { message: msg, code: 'translation_failed' },
    })
    await repo.setStatus(job.jobId, 'failed', {
      error: { code: 'translation_failed', message: msg },
    })
    // ADR 0015: auch der Fehlerstand steht in uebersetzungen.json. Wirft nicht.
    await zieheVerzeichnisNach({ library, userEmail: job.userEmail, fileIds: [fileId], anlass: 'uebersetzt' })
    throw err
  }

  // ── 5) Atomar in Mongo schreiben ─────────────────────────────────────────
  await setDocTranslationForLocale(libraryKey, fileId, targetLocale, {
    gallery: llmGallery,
    detail: llmDetail,
    status: 'done',
    machine: finalized.machine,
    source: { ...finalized.source },
  })
  // ADR 0015: uebersetzungen.json im Twin-Ordner nachziehen. Wirft nicht; das Ergebnis steht im Schritt.
  const verzeichnis = await zieheVerzeichnisNach({ library, userEmail: job.userEmail, fileIds: [fileId], anlass: 'uebersetzt' })

  await repo.updateStep(job.jobId, 'phase-translations', {
    status: 'completed',
    endedAt: new Date(),
    details: {
      targetLocale,
      galleryFieldCount: Object.keys(llmGallery).length,
      detailFieldCount: Object.keys(llmDetail).length,
      verzeichnis: verzeichnis.nachgezogen ? { offen: verzeichnis.offen } : { grund: verzeichnis.grund },
    },
  })
  await repo.setStatus(job.jobId, 'completed')

  return {
    fileId,
    targetLocale,
    written: {
      gallery: Object.keys(llmGallery).length,
      detail: Object.keys(llmDetail).length,
    },
  }
}

/**
 * Splittet ein flaches Translation-Resultat (z.B. uebersetztes BookDetailData)
 * gemaess der Scope-Definition aus dem Registry in zwei Sub-Objekte.
 *
 * Felder mit Scope `'gallery'` oder `'both'` landen in `gallery`,
 * Felder mit Scope `'detail'` oder `'both'` landen in `detail`.
 *
 * Felder, die nicht in der Spec stehen, werden ignoriert (keine Daten-Drift).
 *
 * Exportiert fuer Unit-Tests; produktiv nur intern genutzt.
 */
export function splitByScope(
  translated: Record<string, unknown>,
  galleryFields: ReturnType<typeof getTranslatableFieldsForScope>,
  detailFields: ReturnType<typeof getTranslatableFieldsForScope>,
): { gallery: Record<string, unknown>; detail: Record<string, unknown> } {
  const gallery: Record<string, unknown> = {}
  const detail: Record<string, unknown> = {}

  const collect = (
    target: Record<string, unknown>,
    spec: ReturnType<typeof getTranslatableFieldsForScope>,
  ) => {
    for (const f of spec.text) {
      if (translated[f.key] !== undefined) target[f.key] = translated[f.key]
    }
    for (const f of spec.arrayOfText) {
      if (Array.isArray(translated[f.key])) target[f.key] = translated[f.key]
    }
    // topicLike-Felder werden in der Detail-Translation nicht erneut abgelegt,
    // sondern als Label-Map (wird hier noch nicht erzeugt – bleibt TODO fuer
    // einen dedizierten Topic-Label-Translator).
  }
  collect(gallery, galleryFields)
  collect(detail, detailFields)
  return { gallery, detail }
}
