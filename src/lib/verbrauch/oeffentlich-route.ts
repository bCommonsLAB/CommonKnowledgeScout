/**
 * @fileoverview Gemeinsames der anonym lesbaren Verbrauchs-Routen
 * (`verbrauch/aufbauen`, `verbrauch/aufbewahren`).
 */

/**
 * Die Kennung, mit der gelesen wird: die der aufgeloesten Library, nicht der
 * rohe Pfad-Parameter. Der Loader loest auch Slugs auf; mit dem rohen Wert
 * wuerden Sammlungen und Zeilen unter einem Namen gesucht, den es nicht gibt.
 */
export function aufgeloesteKennung(library: { id?: unknown }): string {
  if (typeof library.id !== 'string' || library.id.trim() === '') throw new Error('Aufgelöste Library ohne Kennung')
  return library.id
}

/**
 * Was diese Routen bei einem internen Fehler nach aussen sagen. Die Meldung
 * des Fehlers (Sammlungsnamen, Verbindungsdaten, Obergrenzen) geht ins
 * Protokoll, nicht an anonyme Besucher.
 */
export const OEFFENTLICHER_FEHLER = {
  aufbauen: 'Die Kosten des Aufbauens konnten gerade nicht gelesen werden.',
  aufbewahren: 'Die Kosten des Aufbewahrens konnten gerade nicht gelesen werden.',
} as const
