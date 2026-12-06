/**
 * @fileoverview Story-Vorschau in einer Zielsprache (reine Funktion).
 *
 * @description
 * Die Story-Vorschau im Archiv zeigt sonst nur das Original. Mit gewaehlter
 * Sprache setzt diese Funktion die WIRKSAMEN Uebersetzungen (maschinell plus
 * Hand-Korrekturen) aus dem Zustand des Reiters „Uebersetzungen" ein — dieselben
 * Zeilen, die dort korrigiert werden. Was es in der Sprache noch nicht gibt,
 * bleibt im Original stehen und wird namentlich gemeldet, nie still gemischt.
 *
 * @module doc-translations
 */

import { MARKDOWN_KEY, type LocaleState, type TranslationRow } from './types'

export interface TranslatedPreview {
  meta: Record<string, unknown>
  markdown: string
  /** Felder und Abschnitte, die im Original gezeigt werden, weil die Uebersetzung fehlt. */
  untranslated: string[]
  /** Zeilen, die Aufmerksamkeit brauchen (ueberholt), fuer den Sprung zur Korrektur. */
  attention: TranslationRow[]
}

/**
 * @param meta Metadaten der Vorschau im Original.
 * @param body Seitentext der Vorschau im Original (ohne Frontmatter).
 * @param locale Zustand der gewaehlten Sprache aus `useDocTranslations`.
 */
export function buildTranslatedPreview(meta: Record<string, unknown>, body: string, locale: LocaleState): TranslatedPreview {
  const out: TranslatedPreview = { meta: { ...meta }, markdown: body, untranslated: [], attention: [] }
  const sections: TranslationRow[] = []
  for (const row of locale.rows) {
    if (row.status === 'outdated') out.attention.push(row)
    if (row.kind === 'section') {
      sections.push(row)
      continue
    }
    if (row.translation === null) {
      out.untranslated.push(row.label)
      continue
    }
    if (row.fieldKey === MARKDOWN_KEY) out.markdown = row.translation
    else out.meta[row.fieldKey] = row.translation
  }
  if (sections.length > 0) {
    out.markdown = sections
      .map((row) => {
        if (row.translation !== null) return row.translation
        out.untranslated.push(row.label)
        return row.original
      })
      .join('\n\n')
  }
  return out
}
