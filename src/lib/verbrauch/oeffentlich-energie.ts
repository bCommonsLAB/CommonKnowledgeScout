/**
 * @fileoverview Oeffentliche Verbrauchsseite: Energie des Aufbauens neben dem
 * Betrag (Owner-Entscheid 01.12.2026). Reine Funktionen ohne Texte, Nachbar
 * von `oeffentlich-schaetzung.ts`.
 *
 * Gemessenes und Hochgerechnetes werden wie die Betraege zusammengezogen und
 * stehen mit „≈" da — die Energie ist immer eine obere Grenze je Einheit, nie
 * ein Messwert. Fehlt fuer einen Teil die Angabe, heisst es „mindestens"; gibt
 * es gar keine, steht das da — nie eine 0.
 */

import type { AufbauenSchritt } from './oeffentlich-aufbauen'

export type EnergieAnzeige =
  /** Nichts gemessen und nichts hochgerechnet: die Seite zeigt nichts. */
  | { art: 'leer' }
  /** Es gibt Arbeit, aber fuer keinen Teil eine Energieangabe. */
  | { art: 'ohneAngabe' }
  | { art: 'wert'; wh: number; mindestens: boolean }

export type EnergieZahlen = Pick<AufbauenSchritt, 'energieWh' | 'hochgerechnetEnergieWh' | 'energieUnvollstaendig'>

/** `unvollstaendig` = die Messwerte wurden abgeschnitten gelesen; dann ist auch die Energie eine Untergrenze. */
export function energieAnzeige(s: EnergieZahlen, unvollstaendig = false): EnergieAnzeige {
  if (s.energieWh === null && s.hochgerechnetEnergieWh === null) return s.energieUnvollstaendig ? { art: 'ohneAngabe' } : { art: 'leer' }
  return { art: 'wert', wh: (s.energieWh ?? 0) + (s.hochgerechnetEnergieWh ?? 0), mindestens: s.energieUnvollstaendig || unvollstaendig }
}
