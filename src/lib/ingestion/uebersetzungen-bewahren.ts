/**
 * @fileoverview Uebersetzungen beim erneuten Einlesen bewahren (ADR 0015, Stufe 2).
 *
 * @description
 * Der Ingest baut `docMetaJson` aus der Twin-Datei neu. Die Uebersetzungen
 * entstehen nicht aus der Twin-Datei, sondern aus Jobs und Hand-Korrekturen;
 * sie werden vom bisherigen Meta-Dokument uebernommen, solange das neue keine
 * eigenen traegt. Ob eine Uebersetzung noch zum Original passt, sagt ihr
 * Fingerabdruck (`translationSource`), nicht das Einlesen.
 *
 * Reine Funktion.
 *
 * @module ingestion
 */

/** Felder in `docMetaJson`, die die Uebersetzungen eines Dokuments tragen. */
export const UEBERSETZUNGS_FELDER = [
  'translations', 'translationStatus', 'translationErrors', 'translationMachine', 'translationSource', 'translationOverrides',
] as const

/** Uebernimmt fehlende Uebersetzungs-Felder aus dem bisherigen `docMetaJson`. Aendert `neu`. */
export function bewahreUebersetzungen(neu: Record<string, unknown>, bisher: unknown): void {
  if (!bisher || typeof bisher !== 'object') return
  const alt = bisher as Record<string, unknown>
  for (const feld of UEBERSETZUNGS_FELDER) {
    const wert = alt[feld]
    if (neu[feld] === undefined && wert && typeof wert === 'object') neu[feld] = wert
  }
}
