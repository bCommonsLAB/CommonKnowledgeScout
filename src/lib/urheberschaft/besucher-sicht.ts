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

import { URHEBER_FELDER, URHEBER_NACHGETRAGEN, ohneUrheberFelder } from './felder'

const WEITERE_PERSONEN = ['verified_by', 'flagged_by', 'revised_by', 'published_by'] as const

/**
 * Hand-Korrekturen an Uebersetzungen (`<sprache>.fields|sections[].by`): Besucher
 * lesen die wirksame Fassung in `translations` und brauchen die Korrekturen nicht.
 * Darum faellt der ganze Bereich weg, nicht nur `by`.
 */
const BEREICHE_MIT_PERSONEN = ['translationOverrides'] as const

/** Person am Index-Eintrag selbst: wer eingelesen bzw. veroeffentlicht hat. */
const AM_INDEX_EINTRAG = ['user', 'userEmail', 'publishedBy'] as const

/** Felder mit E-Mail-Adressen, die nie Facette, Gruppe oder Treffer-Angabe sind. */
const NIE_ZEIGEN: ReadonlySet<string> = new Set([...AM_INDEX_EINTRAG, ...URHEBER_FELDER, URHEBER_NACHGETRAGEN, ...WEITERE_PERSONEN])
export function istPersonenFeld(feld: string): boolean {
  return NIE_ZEIGEN.has(feld)
}

/** Kopie ohne Personen-Felder; das Original (Cache des Treibers) bleibt unberuehrt. */
export function ohnePersonen(docMetaJson: Record<string, unknown>): Record<string, unknown> {
  const kopie = { ...ohneUrheberFelder(docMetaJson) }
  for (const feld of [...WEITERE_PERSONEN, ...BEREICHE_MIT_PERSONEN]) delete kopie[feld]
  const publikation = kopie.publication
  if (publikation && typeof publikation === 'object' && !Array.isArray(publikation)) {
    const { publishedBy: _person, ...rest } = publikation as Record<string, unknown>
    kopie.publication = rest
  }
  return kopie
}

/** Felder eines Suchtreffers (Fragen-Log): Der Index reicht alle Felder des Eintrags durch. */
export function ohnePersonenImTreffer(metadata: Record<string, unknown>): Record<string, unknown> {
  const kopie = ohnePersonen(metadata)
  for (const feld of AM_INDEX_EINTRAG) delete kopie[feld]
  const json = kopie.docMetaJson
  if (json && typeof json === 'object' && !Array.isArray(json)) kopie.docMetaJson = ohnePersonen(json as Record<string, unknown>)
  return kopie
}
