/**
 * @fileoverview Darstellung der Hochrechnung in der Admin-Sicht „Kosten"
 * (Welle K5). Reine Funktionen ohne React.
 *
 * Regeln des Owners: Ein Betrag, der eine Hochrechnung enthaelt, steht mit „≈"
 * da und nennt den gemessenen Anteil. Gemessen und hochgerechnet werden nie zu
 * einer Zahl ohne Kennzeichnung verrechnet.
 */

import { betragText, datumText, geld, zahl, type BetragAngabe, type BetragText } from './admin-darstellung'
import type { HochrechnungEinheit, QuellArt, VerbrauchHochrechnung } from './hochrechnung-typen'

export interface GesamtAngabe extends BetragAngabe {
  hochgerechnetUsd: number | null
  hochgerechnetEur: number | null
  gemessenAnteil: number | null
}

/** „83 %"; ohne bekannten Betrag „–". */
export function anteilText(anteil: number | null): string {
  if (anteil === null) return '–'
  return `${zahl(Math.round(anteil * 100))} %`
}

/**
 * Betrag samt Hochrechnung. Ohne Hochrechnung der gemessene Betrag wie bisher;
 * mit Hochrechnung „≈ Summe", der Hinweis nennt beide Teile und den gemessenen Anteil.
 */
export function gesamtBetragText(a: GesamtAngabe): BetragText {
  const gemessen = betragText(a)
  if (a.hochgerechnetUsd === null) return gemessen
  const inEuro = a.hochgerechnetEur !== null
  const hoch = inEuro ? (a.hochgerechnetEur ?? 0) : a.hochgerechnetUsd
  const mess = (inEuro ? a.kostenEur : a.kostenUsd) ?? 0
  const waehrung = inEuro ? 'EUR' : 'USD'
  const teile = [
    `davon hochgerechnet ${geld(hoch, waehrung)}`,
    `gemessen: ${gemessen.text} (${anteilText(a.gemessenAnteil)} des Betrags)`,
    gemessen.hinweis,
  ].filter((t): t is string => t !== null)
  return { text: `≈ ${geld(mess + hoch, waehrung)}`, hinweis: teile.join(' · ') }
}

/** Spalte „Herkunft" je Schritt. */
export function herkunftText(s: { jobs: number; hochgerechnetUsd: number | null; hochgerechnetDokumente: number }): string {
  if (s.hochgerechnetUsd === null) return 'gemessen'
  if (s.jobs === 0) return 'hochgerechnet'
  return `gemessen: ${zahl(s.jobs)} von ${zahl(s.jobs + s.hochgerechnetDokumente)} Dokumenten`
}

const ART_NAMEN: Record<QuellArt, string> = {
  pdf: 'PDF', aufnahme: 'Aufnahmen', office: 'Office', bild: 'Bilder', text: 'Text', sonstige: 'Sonstige',
}

/** Einheit des Preises in der Anzeige: je Minute statt je Sekunde. */
const EINHEIT: Record<HochrechnungEinheit, { name: string; faktor: number; menge: (n: number) => string }> = {
  seiten: { name: 'je Seite', faktor: 1, menge: (n) => `${zahl(n)} Seiten` },
  sekunden: { name: 'je Minute', faktor: 60, menge: (n) => `${zahl(n / 60)} Minuten` },
  dokumente: { name: 'je Dokument', faktor: 1, menge: (n) => `${zahl(n)} Dokumente` },
}

/**
 * Ein Posten der Hochrechnung in einer Zeile: Art, Menge, Preis je Einheit
 * (US-Dollar, wie gemessen) und Stichprobe.
 */
export function postenText(p: VerbrauchHochrechnung): string {
  const e = EINHEIT[p.einheit]
  const kopf = `${p.art === null ? '' : `${ART_NAMEN[p.art]}: `}${e.menge(p.menge)}`
  if (p.ohneModell) return `${kopf} · kein Modell, 0 $`
  const s = p.stichprobe
  return `${kopf} · ${geld(p.preisJeEinheitUsd * e.faktor, 'USD')} ${e.name} · Stichprobe: ${zahl(s.jobs)} Jobs aus ${zahl(s.libraries)} ${s.libraries === 1 ? 'Library' : 'Libraries'}`
}

/** Ob und seit wann der aeltere Bestand hochgerechnet ist. */
export function hochrechnungHinweis(vom: string | null): string {
  return vom === null
    ? 'Für diese Library ist keine Hochrechnung gelaufen: Was vor Beginn der Messung erschlossen wurde, fehlt in der Summe.'
    : `Der ältere Bestand ist hochgerechnet (Stand ${datumText(vom)}). Beträge mit ≈ enthalten diese Schätzung; sie wird nie zu einem Messwert.`
}
