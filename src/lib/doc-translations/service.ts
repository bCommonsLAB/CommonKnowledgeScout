/**
 * @fileoverview Server-Dienst fuer den Reiter „Uebersetzungen" im Archiv.
 *
 * @description
 * Laedt den Zustand der Uebersetzungen eines Galerie-Eintrags, speichert
 * Hand-Korrekturen und stoesst das Neu-Uebersetzen einer Sprache an. Die Regeln
 * selbst stehen in den reinen Modulen daneben; hier ist nur Laden und Schreiben.
 *
 * @module doc-translations
 */

import { meldeSeitenAenderung } from '@/lib/website/website-meldung'
import { SUPPORTED_LOCALES } from '@ks/i18n'
import type { Library } from '@/types/library'
import { getMetaByFileId, setDocTranslationForLocale } from '@/lib/repositories/vector-repo'
import { zieheVerzeichnisNach } from '@/lib/library/verzeichnis-nachziehen'
import { patchDocMetaJson } from '@/lib/repositories/doc-translation-overrides-repo'
import { enqueueTranslationJobsForLocales } from '@/lib/external-jobs/enqueue-translations'
import { buildLocaleState, ohneKorrekturPersonen } from './state'
import { buildOverridePatch } from './machine-result'
import { computeMutation, TranslationInputError, type MutationAction } from './mutations'
import type { DocTranslationsState, RowTarget } from './types'
import { indexOrtFuer, type IndexOrt } from '@/lib/repositories/index-ort'

interface LoadedDoc {
  ort: IndexOrt
  docMetaJson: Record<string, unknown>
  title?: string
}

async function loadDoc(library: Library, fileId: string): Promise<LoadedDoc | null> {
  const ort = indexOrtFuer(library)
  const meta = await getMetaByFileId(ort, fileId)
  if (!meta) return null
  const head = meta as { title?: unknown; fileName?: unknown; docMetaJson?: Record<string, unknown> }
  const docMetaJson = head.docMetaJson ?? {}
  const title = [head.title, docMetaJson.title, head.fileName].find((t): t is string => typeof t === 'string' && t.trim() !== '')
  return { ort, docMetaJson, title }
}

/**
 * Derselbe Typ, mit dem der Uebersetzungs-Job die Felder bestimmt
 * (`phase-translations`: ohne `detailViewType` gilt dort `session`) — der Reiter
 * zeigt damit genau die Felder, die auch uebersetzt werden.
 */
function viewTypeOf(docMetaJson: Record<string, unknown>): string {
  return typeof docMetaJson.detailViewType === 'string' && docMetaJson.detailViewType !== '' ? docMetaJson.detailViewType : 'session'
}

function sourceLocaleOf(docMetaJson: Record<string, unknown>): string | null {
  const raw = docMetaJson.language ?? docMetaJson.sourceLanguage
  return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : null
}

/** Sprachen, die der Reiter zeigt: eingestellte Zielsprachen plus alles, wozu es schon Daten gibt. */
function knownLocales(library: Library, docMetaJson: Record<string, unknown>, sourceLocale: string | null): string[] {
  const fromDoc = ['translationStatus', 'translationOverrides'].flatMap((k) => Object.keys((docMetaJson[k] as Record<string, unknown> | undefined) ?? {}))
  const all = [...(library.config?.translations?.targetLocales ?? []), ...fromDoc]
  return Array.from(new Set(all)).filter((l) => l !== sourceLocale)
}

export async function loadDocTranslations(library: Library, fileId: string, canEdit: boolean): Promise<DocTranslationsState> {
  const doc = await loadDoc(library, fileId)
  if (!doc) return { exists: false, sourceLocale: null, viewType: null, canEdit, locales: [] }
  const viewType = viewTypeOf(doc.docMetaJson)
  const sourceLocale = sourceLocaleOf(doc.docMetaJson)
  return {
    exists: true,
    sourceLocale,
    viewType,
    canEdit,
    locales: knownLocales(library, doc.docMetaJson, sourceLocale).map((l) => {
      const state = buildLocaleState(doc.docMetaJson, viewType, l)
      // Wer nur liest (auch ueber die Bruecke), erfaehrt nicht, wer korrigiert hat.
      return canEdit ? state : ohneKorrekturPersonen(state)
    }),
  }
}

async function requireDoc(library: Library, fileId: string, locale: string): Promise<LoadedDoc & { sourceLocale: string | null }> {
  const doc = await loadDoc(library, fileId)
  if (!doc) throw new TranslationInputError('Kein Galerie-Eintrag zu dieser Datei — erst publizieren')
  const sourceLocale = sourceLocaleOf(doc.docMetaJson)
  if (!knownLocales(library, doc.docMetaJson, sourceLocale).includes(locale)) {
    throw new TranslationInputError(`Sprache „${locale}" ist für dieses Dokument nicht vorgesehen`)
  }
  return { ...doc, sourceLocale }
}

/** Korrektur speichern, verwerfen oder eine ueberholte Fassung behalten. */
export async function mutateDocTranslation(args: {
  library: Library
  fileId: string
  locale: string
  action: MutationAction
  target: RowTarget
  value?: string
  userEmail: string
}): Promise<void> {
  const doc = await requireDoc(args.library, args.fileId, args.locale)
  const viewType = viewTypeOf(doc.docMetaJson)
  const mutation = computeMutation({
    docMetaJson: doc.docMetaJson,
    viewType,
    locale: args.locale,
    action: args.action,
    target: args.target,
    value: args.value,
    by: args.userEmail,
    at: new Date().toISOString(),
  })
  let patch
  try {
    patch = buildOverridePatch({ docMetaJson: doc.docMetaJson, viewType, locale: args.locale, overrides: mutation.overrides })
  } catch (error) {
    // Struktur-Verstoss (Marker, Bild-Adressen, Gliederung) ist ein Eingabefehler, kein Serverfehler.
    throw new TranslationInputError(error instanceof Error ? error.message : String(error))
  }
  for (const [path, hash] of Object.entries(mutation.sourceSet)) patch.set[`translationSource.${args.locale}.${path}`] = hash
  const written = await patchDocMetaJson(doc.ort, args.fileId, patch)
  if (!written) throw new Error('Galerie-Eintrag konnte nicht geschrieben werden')
  // Teil B (25.12.2026): Auch eine korrigierte Uebersetzung lesen Fremde.
  const nachher = (await loadDoc(args.library, args.fileId))?.docMetaJson
  if (nachher) {
    await meldeSeitenAenderung({ library: args.library, akteur: args.userEmail, name: doc.title ?? args.fileId, vorher: doc.docMetaJson, nachher, sprache: args.locale })
  }
  // ADR 0015: Korrekturen sind Menschenarbeit — sie gehoeren in uebersetzungen.json. Wirft nicht; Abstand zeigt verzeichnis_pruefen.
  await zieheVerzeichnisNach({ library: args.library, userEmail: args.userEmail, fileIds: [args.fileId], anlass: 'uebersetzt' })
}

/** Startet den Uebersetzungs-Job einer Sprache neu. Hand-Korrekturen bleiben stehen. */
export async function retranslateDocLocale(args: { library: Library; fileId: string; locale: string; userEmail: string }): Promise<string> {
  const doc = await requireDoc(args.library, args.fileId, args.locale)
  if (!doc.sourceLocale) throw new TranslationInputError('Das Dokument nennt keine Sprache (Feld language) — ohne Quellsprache keine Übersetzung')
  if (!(SUPPORTED_LOCALES as readonly string[]).includes(args.locale)) {
    throw new TranslationInputError(`Unbekannte Zielsprache „${args.locale}" — erlaubt sind ${SUPPORTED_LOCALES.join(', ')}`)
  }
  const marked = await setDocTranslationForLocale(doc.ort, args.fileId, args.locale, { status: 'pending' })
  if (!marked) throw new Error('Galerie-Eintrag konnte nicht geschrieben werden')
  const jobs = await enqueueTranslationJobsForLocales(
    { libraryId: args.library.id, fileId: args.fileId, sourceLocale: doc.sourceLocale, userEmail: args.userEmail, force: true, sourceName: doc.title, detailViewType: viewTypeOf(doc.docMetaJson) },
    [args.locale],
  )
  return jobs[args.locale]
}
