/**
 * Facetten-Auswahl einer Frage aus der Adresse des Chat-Streams.
 *
 * Neben den Facetten der Library zaehlen `shortTitle` und `fileId` (Frage an EIN Dokument,
 * 22.12.2026). `fileId` MUSS in der Auswahl stehen: Sie geht in den Cache-Hash. Die Suche
 * filterte schon vorher danach, der Hash kannte es nicht — dieselbe Frage an ein zweites
 * Dokument haette die Antwort des ersten bekommen.
 */

import type { FacetDef } from './dynamic-facets'

/** Chat-Einstellungen in derselben Adresse — nie Facetten, auch wenn eine Library ein Feld so nennt. */
const KEINE_FACETTEN = new Set(['retriever', 'targetLanguage', 'character', 'socialContext', 'genderInclusive', 'chatId', 'llmModel', 'rules'])

export function facettenAusAdresse(params: URLSearchParams, defs: ReadonlyArray<Pick<FacetDef, 'metaKey'>>): Record<string, unknown> {
  const erlaubt = new Set([...defs.map((d) => d.metaKey), 'shortTitle', 'fileId'])
  const auswahl: Record<string, string[]> = {}
  params.forEach((wert, name) => {
    if (KEINE_FACETTEN.has(name) || !erlaubt.has(name)) return
    auswahl[name] = [...(auswahl[name] ?? []), wert]
  })
  return auswahl
}
