/**
 * @fileoverview Aktionen im Reiter „Uebersetzungen" als reine Funktionen.
 *
 * @description
 *  - `save`: Feld oder Abschnitt von Hand korrigieren (sperrt es gegen Neu-Uebersetzen).
 *  - `discard`: Korrektur zuruecknehmen — die maschinelle Fassung gilt wieder.
 *  - `keep`: eine ueberholte Fassung bewusst behalten (gilt danach als aktuell).
 *
 * Ungueltige Eingaben werfen `TranslationInputError` (Route: 400), nie still ignoriert.
 *
 * @module doc-translations
 */

import { splitOriginal } from './sections'
import { hashText, readOverrides, resolveSectionOverrides } from './overrides'
import { buildLocaleState, originalTextFields, readSource } from './state'
import { MARKDOWN_KEY, type LocaleOverrides, type RowTarget, type TranslationRow } from './types'

export class TranslationInputError extends Error {}

export type MutationAction = 'save' | 'discard' | 'keep'

export interface MutationArgs {
  docMetaJson: Record<string, unknown>
  viewType: string | undefined
  locale: string
  action: MutationAction
  target: RowTarget
  value?: string
  by: string
  at: string
}

export interface MutationResult {
  overrides: LocaleOverrides
  /** Fingerabdruecke, die als aktuell gelten sollen — Pfade relativ zu `translationSource.<locale>`. */
  sourceSet: Record<string, string>
}

function findRow(rows: TranslationRow[], target: RowTarget): TranslationRow {
  const id = target.kind === 'field' ? `field:${target.fieldKey}` : `section:${target.index}`
  const row = rows.find((r) => r.id === id)
  if (!row) throw new TranslationInputError(`Feld oder Abschnitt nicht gefunden: ${id}`)
  return row
}

export function computeMutation(args: MutationArgs): MutationResult {
  const { docMetaJson, viewType, locale, action, target, by, at } = args
  const overrides = readOverrides(docMetaJson, locale)
  const result: MutationResult = { overrides, sourceSet: {} }

  if (target.kind === 'orphan') {
    if (action !== 'discard') throw new TranslationInputError('Eine verwaiste Korrektur kann nur verworfen werden')
    const originals = originalTextFields(docMetaJson, viewType)
    const hashes = originals[MARKDOWN_KEY] ? splitOriginal(originals[MARKDOWN_KEY]).parts.map(hashText) : []
    const orphans = new Set(resolveSectionOverrides(overrides.sections, hashes).orphans.filter((o) => o.index === target.index))
    if (orphans.size === 0) throw new TranslationInputError(`Keine verwaiste Korrektur an Position ${target.index + 1}`)
    overrides.sections = overrides.sections.filter((o) => !orphans.has(o))
    return result
  }

  const row = findRow(buildLocaleState(docMetaJson, viewType, locale).rows, target)
  const originals = originalTextFields(docMetaJson, viewType)
  const hashes = originals[MARKDOWN_KEY] ? splitOriginal(originals[MARKDOWN_KEY]).parts.map(hashText) : []
  const resolved = resolveSectionOverrides(overrides.sections, hashes)
  const sectionHit = target.kind === 'section' ? resolved.byIndex.get(target.index) : undefined
  const currentHash = target.kind === 'section' ? hashes[target.index] : hashText(originals[target.fieldKey])
  const withoutSection = () => overrides.sections.filter((o) => o !== sectionHit?.override)

  if (action === 'save') {
    const value = typeof args.value === 'string' ? args.value : ''
    if (value.trim() === '') {
      throw new TranslationInputError('Leere Übersetzung — zum Zurücknehmen die Korrektur verwerfen')
    }
    if (row.translation === null) {
      throw new TranslationInputError('Für dieses Feld gibt es noch keine Übersetzung — erst übersetzen lassen')
    }
    if (target.kind === 'section') {
      overrides.sections = [...withoutSection(), { index: target.index, sourceHash: currentHash, value: value.trimEnd(), by, at }]
    } else {
      overrides.fields[target.fieldKey] = { value, sourceHash: currentHash, by, at }
    }
    return result
  }

  if (action === 'discard') {
    if (!row.manual) throw new TranslationInputError('Hier gibt es keine Korrektur, die verworfen werden könnte')
    if (target.kind === 'section') overrides.sections = withoutSection()
    else delete overrides.fields[target.fieldKey]
    return result
  }

  // keep
  if (row.status !== 'outdated') throw new TranslationInputError('Nur eine überholte Fassung kann behalten werden')
  if (target.kind === 'section') {
    if (sectionHit) {
      overrides.sections = [...withoutSection(), { ...sectionHit.override, index: target.index, sourceHash: currentHash }]
      return result
    }
    const source = readSource(docMetaJson, locale)
    if (!source || source.sections.length !== hashes.length) {
      throw new TranslationInputError('Die Gliederung des Originals hat sich geändert — die Sprache neu übersetzen')
    }
    result.sourceSet[`sections.${target.index}`] = currentHash
    return result
  }
  const fieldOverride = overrides.fields[target.fieldKey]
  if (fieldOverride) overrides.fields[target.fieldKey] = { ...fieldOverride, sourceHash: currentHash }
  else result.sourceSet[`fields.${target.fieldKey}`] = currentHash
  return result
}
