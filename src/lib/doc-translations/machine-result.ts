/**
 * @fileoverview Maschinelles Uebersetzungs-Ergebnis abschliessen und Schreib-Patches bauen.
 *
 * @description
 * Zwei Stellen schreiben die wirksame Uebersetzung: der Uebersetzungs-Job
 * (`phase-translations`) und die Hand-Korrektur im Archiv. Beide gehen hier durch,
 * damit eine Korrektur nach JEDEM Neu-Uebersetzen wieder an ihrem Platz steht.
 *
 * @module doc-translations
 */

import { getTranslatableFieldsForScope } from '@/lib/detail-view-types/registry'
import { checkWebsiteMarkdownTranslation } from '@/lib/website/website-translation-guard'
import { splitOriginal } from './sections'
import { applyOverrides, hashText, readOverrides } from './overrides'
import { originalTextFields, readMachine } from './state'
import { MARKDOWN_KEY, type LocaleOverrides, type SourceSnapshot } from './types'

type Scope = 'gallery' | 'detail'
const SCOPES: Scope[] = ['gallery', 'detail']

function scopeTextKeys(viewType: string | undefined, scope: Scope): Set<string> {
  return new Set(getTranslatableFieldsForScope(viewType, scope).text.map((f) => f.key))
}

/** Fingerabdruck des Originals, gegen das gerade uebersetzt wurde. */
export function buildSourceSnapshot(originals: Record<string, string>): SourceSnapshot {
  const fields: Record<string, string> = {}
  for (const [key, value] of Object.entries(originals)) {
    if (key !== MARKDOWN_KEY) fields[key] = hashText(value)
  }
  const md = originals[MARKDOWN_KEY]
  if (md === undefined) return { mode: 'heading', fields, sections: [] }
  const split = splitOriginal(md)
  return { mode: split.mode, fields, sections: split.parts.map(hashText) }
}

/** Website-Seiten: Sektions-Marker und Bild-Adressen muessen erhalten bleiben. */
export function assertWebsiteStructure(viewType: string | undefined, original: string | undefined, translated: string | undefined): void {
  if (viewType !== 'website' || !original || !translated) return
  const violations = checkWebsiteMarkdownTranslation(original, translated)
  if (violations.length > 0) {
    throw new Error(`Marker-Guard: Uebersetzung verletzt Website-Struktur — ${violations.map((v) => v.message).join('; ')}`)
  }
}

export interface FinalizedTranslation {
  gallery: Record<string, unknown>
  detail: Record<string, unknown>
  /** Maschinelle Fassung der Textfelder, vor den Korrekturen. */
  machine: Record<string, string>
  source: SourceSnapshot
}

/**
 * Nimmt das Ergebnis des Sprachmodells, merkt sich die maschinelle Fassung und
 * setzt vorhandene Hand-Korrekturen wieder ein. Wirft, wenn das nicht geht.
 */
export function finalizeMachineTranslation(args: {
  docMetaJson: Record<string, unknown>
  viewType: string | undefined
  locale: string
  gallery: Record<string, unknown>
  detail: Record<string, unknown>
}): FinalizedTranslation {
  const originals = originalTextFields(args.docMetaJson, args.viewType)
  const machine: Record<string, string> = {}
  for (const key of Object.keys(originals)) {
    const v = args.detail[key] ?? args.gallery[key]
    if (typeof v === 'string' && v.length > 0) machine[key] = v
  }
  const effective = applyOverrides({
    originalMarkdown: originals[MARKDOWN_KEY],
    machine,
    overrides: readOverrides(args.docMetaJson, args.locale),
  })
  assertWebsiteStructure(args.viewType, originals[MARKDOWN_KEY], effective[MARKDOWN_KEY])
  const out = { gallery: { ...args.gallery }, detail: { ...args.detail } }
  for (const scope of SCOPES) {
    const allowed = scopeTextKeys(args.viewType, scope)
    for (const [key, value] of Object.entries(effective)) {
      if (allowed.has(key)) out[scope][key] = value
    }
  }
  return { ...out, machine, source: buildSourceSnapshot(originals) }
}

export interface DocMetaPatch {
  /** Pfade relativ zu `docMetaJson`. */
  set: Record<string, unknown>
  unset: string[]
}

/**
 * Patch nach einer Hand-Korrektur: neue Korrekturen speichern und die wirksame
 * Fassung der Textfelder neu schreiben. Andere Felder der Sprache bleiben stehen.
 */
export function buildOverridePatch(args: {
  docMetaJson: Record<string, unknown>
  viewType: string | undefined
  locale: string
  overrides: LocaleOverrides
}): DocMetaPatch {
  const { docMetaJson, viewType, locale, overrides } = args
  const originals = originalTextFields(docMetaJson, viewType)
  const keys = Object.keys(originals)
  const machine = readMachine(docMetaJson, locale, keys)
  const effective = applyOverrides({ originalMarkdown: originals[MARKDOWN_KEY], machine, overrides })
  assertWebsiteStructure(viewType, originals[MARKDOWN_KEY], effective[MARKDOWN_KEY])

  const patch: DocMetaPatch = { set: { [`translationOverrides.${locale}`]: overrides }, unset: [] }
  const snapshots = docMetaJson.translationMachine as Record<string, unknown> | undefined
  if (!snapshots?.[locale]) patch.set[`translationMachine.${locale}`] = machine
  for (const scope of SCOPES) {
    const allowed = scopeTextKeys(viewType, scope)
    for (const key of keys) {
      if (!allowed.has(key)) continue
      const path = `translations.${scope}.${locale}.${key}`
      if (effective[key] !== undefined) patch.set[path] = effective[key]
      else patch.unset.push(path)
    }
  }
  return patch
}

function sortiert(wert: unknown): unknown {
  if (Array.isArray(wert)) return wert.map(sortiert)
  if (typeof wert !== 'object' || wert === null) return wert
  const obj = wert as Record<string, unknown>
  return Object.fromEntries(Object.keys(obj).sort().map((k) => [k, sortiert(obj[k])]))
}

/**
 * Gilt die Uebersetzung einer Sprache noch fuer das heutige Original? Verglichen
 * wird der beim Uebersetzen gespeicherte Fingerabdruck (`translationSource`) mit
 * dem heutigen. Seit der Ingest die Uebersetzungen behaelt (ADR 0015), entscheidet
 * das, ob der Job neu uebersetzt. Ohne gespeicherten Fingerabdruck (Bestand vor
 * dem Feld) gilt sie als gueltig — so verhielt sich der Job bisher.
 */
export function uebersetzungPasstZumOriginal(docMetaJson: Record<string, unknown>, viewType: string | undefined, locale: string): boolean {
  const gespeichert = (docMetaJson.translationSource as Record<string, unknown> | undefined)?.[locale]
  if (gespeichert === undefined || gespeichert === null) return true
  const heute = buildSourceSnapshot(originalTextFields(docMetaJson, viewType))
  return JSON.stringify(sortiert(gespeichert)) === JSON.stringify(sortiert(heute))
}
