/**
 * @fileoverview Oeffentliche Verbrauchsseite: Betrag MIT hochgerechnetem Teil
 * (Welle K5). Reine Funktionen, Nachbar von `oeffentlich-format.ts`.
 *
 * Regeln: Ein Betrag mit Hochrechnung steht mit „≈" da, nie als gemessene
 * Zahl. Was am gemessenen Teil fehlt, geht dabei nicht verloren — fehlt dort
 * ein Preis, sagt die Anzeige es (`teilOhnePreis`), statt ihn als 0 zu zaehlen.
 * Eine Hochrechnung von 0 (nur Wege ohne Modell) macht aus einem gemessenen
 * Betrag keine Schaetzung.
 */

import type { VerbrauchKostenStatus } from './erschliessung-typen'
import { kostenAnzeige, type KostenAnzeige } from './oeffentlich-format'

export interface SchaetzungAngabe {
  kostenEur: number | null
  kostenStatus: VerbrauchKostenStatus | null
  hochgerechnetEur: number | null
}

/**
 * Wie `kostenAnzeige`, aber mit dem hochgerechneten Teil. `unvollstaendig` =
 * die Messwerte wurden abgeschnitten gelesen; die Seite zeigt dazu ihren
 * eigenen Hinweis, hier zaehlt es als fehlender Teil des Gemessenen.
 */
export function kostenAnzeigeMitSchaetzung(a: SchaetzungAngabe, unvollstaendig = false): KostenAnzeige {
  const gemessen = kostenAnzeige(a.kostenEur, a.kostenStatus, unvollstaendig)
  // Keine Hochrechnung, kein Kurs, oder nichts geschaetzt (0): die gemessene Anzeige gilt unveraendert.
  if (a.hochgerechnetEur === null || a.hochgerechnetEur === 0 || gemessen.art === 'keinKurs') return gemessen
  const mitBetrag = a.kostenStatus === 'bekannt' || a.kostenStatus === 'untergrenze'
  const betrag = (mitBetrag ? a.kostenEur ?? 0 : 0) + a.hochgerechnetEur
  const luecke = a.kostenStatus === 'untergrenze' || a.kostenStatus === 'unbekannt' || (unvollstaendig && a.kostenStatus !== null)
  const stellen = betrag >= 10 ? 0 : 2
  const faktor = stellen === 0 ? 1 : 100
  const eur = Math.round(betrag * faktor) / faktor
  const zusatz = luecke ? { etwa: true as const, teilOhnePreis: true as const } : { etwa: true as const }
  if (eur === 0) return { art: 'unterCent', eur: null, stellen: 2, mindestens: false, ...zusatz }
  return { art: 'betrag', eur, stellen, mindestens: false, ...zusatz }
}

/** Gemessener Anteil als ganze Prozentzahl; null, wenn kein Anteil bekannt ist. */
export function anteilProzent(anteil: number | null): number | null {
  return anteil === null ? null : Math.round(anteil * 100)
}
