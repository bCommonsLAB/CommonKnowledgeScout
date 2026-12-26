/**
 * @fileoverview Was Besucher aus `docMetaJson` nicht bekommen: Personen.
 *
 * Eine Stelle fuer alle Lese-Routen, die das ganze Objekt ausliefern
 * (`doc-meta`, `doc-by-slug`). Die Urheber-Felder stehen am Index-Eintrag
 * ohnehin ausserhalb (ingestion-service); hier faellt auch weg, was aeltere
 * Eintraege oder andere Wege mitbringen, dazu Pruef- und Publikations-Personen.
 *
 * @module urheberschaft
 */

import { ohneUrheberFelder } from './felder'

const WEITERE_PERSONEN = ['verified_by', 'flagged_by', 'revised_by', 'published_by'] as const

/** Kopie ohne Personen-Felder; das Original (Cache des Treibers) bleibt unberuehrt. */
export function ohnePersonen(docMetaJson: Record<string, unknown>): Record<string, unknown> {
  const kopie = { ...ohneUrheberFelder(docMetaJson) }
  for (const feld of WEITERE_PERSONEN) delete kopie[feld]
  const publikation = kopie.publication
  if (publikation && typeof publikation === 'object' && !Array.isArray(publikation)) {
    const { publishedBy: _person, ...rest } = publikation as Record<string, unknown>
    kopie.publication = rest
  }
  return kopie
}
