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
  gemessenAnteilMindestens: boolean
}

/** „83 %" bzw. „mindestens 83 %", wenn der gemessene Betrag eine Untergrenze ist; ohne bekannten Anteil „–". */
export function anteilText(anteil: number | null, mindestens = false): string {
  if (anteil === null) return '–'
  return `${mindestens ? 'mindestens ' : ''}${zahl(Math.round(anteil * 100))} %`
}

/**
 * Betrag samt Hochrechnung.
 *
 * - Ohne Hochrechnung: der gemessene Betrag wie bisher.
 * - Hochrechnung von 0 (nur Wege ohne Modell): der gemessene Betrag bleibt
 *   OHNE „≈" — eine Null schaetzt nichts dazu.
 * - Sonst „≈ Summe". In die Summe geht der gemessene Betrag nur ein, wenn er
 *   bekannt ist (auch als Untergrenze). Ein gemessener Teil OHNE Preis wird
 *   nicht als 0 mitgezaehlt; der Hinweis sagt, dass er im Betrag fehlt.
 */
export function gesamtBetragText(a: GesamtAngabe): BetragText {
  const gemessen = betragText(a)
  if (a.hochgerechnetUsd === null) return gemessen
  const mit = (hinweis: string): string => (gemessen.hinweis === null ? hinweis : `${gemessen.hinweis} · ${hinweis}`)
  if (a.hochgerechnetUsd === 0) {
    const ohneModell = 'älterer Bestand: nur Wege ohne Modell, 0 € (nichts geschätzt)'
    return a.kostenStatus === null ? { text: geld(0, 'EUR'), hinweis: ohneModell } : { text: gemessen.text, hinweis: mit(ohneModell) }
  }
  const inEuro = a.hochgerechnetEur !== null
  const waehrung = inEuro ? 'EUR' : 'USD'
  const hoch = inEuro ? (a.hochgerechnetEur ?? 0) : a.hochgerechnetUsd
  const hochText = `davon hochgerechnet ${geld(hoch, waehrung)}`
  switch (a.kostenStatus) {
    case null:
      return { text: `≈ ${geld(hoch, waehrung)}`, hinweis: 'vollständig hochgerechnet, nichts gemessen' }
    case 'unbekannt':
      return { text: `≈ ${geld(hoch, waehrung)}`, hinweis: 'nur der hochgerechnete Teil — der gemessene Teil hat keinen Preis und fehlt im Betrag' }
    case 'kostenlos':
    case 'aus_speicher':
      return { text: `≈ ${geld(hoch, waehrung)}`, hinweis: `${hochText} · gemessen: ${gemessen.text} (${gemessen.hinweis ?? 'ohne Kosten'})` }
    case 'bekannt':
    case 'untergrenze': {
      const mess = inEuro ? a.kostenEur : a.kostenUsd
      if (mess === null) throw new Error(`Kostenstatus "${a.kostenStatus}" ohne Betrag in ${waehrung}`)
      const teile = [hochText, `gemessen: ${gemessen.text} (${anteilText(a.gemessenAnteil, a.gemessenAnteilMindestens)} des Betrags)`, gemessen.hinweis]
      return { text: `≈ ${geld(mess + hoch, waehrung)}`, hinweis: teile.filter((t): t is string => t !== null).join(' · ') }
    }
  }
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
  artefakte: { name: 'je Artefakt (ein Aufruf)', faktor: 1, menge: (n) => `${zahl(n)} Artefakte` },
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
  return `${kopf} · ${geld(p.preisJeEinheitUsd * e.faktor, 'USD')} ${e.name} · Stichprobe: ${stichprobeText(p)} aus ${zahl(s.libraries)} ${s.libraries === 1 ? 'Library' : 'Libraries'}`
}

/** Nenner des Preises in Worten: Zeilen bei Seiten/Sekunden, Jobs bei Dokumenten, Aufrufe bei Artefakten. */
function stichprobeText(p: VerbrauchHochrechnung): string {
  const s = p.stichprobe
  if (p.einheit === 'artefakte') return `${zahl(s.menge)} Aufrufe in ${zahl(s.jobs)} Jobs`
  return `${zahl(s.jobs)} Jobs`
}

/** Ob und seit wann der aeltere Bestand hochgerechnet ist. */
export function hochrechnungHinweis(vom: string | null): string {
  return vom === null
    ? 'Für diese Library ist keine Hochrechnung gelaufen: Was vor Beginn der Messung erschlossen wurde, fehlt in der Summe.'
    : `Der ältere Bestand ist hochgerechnet (Stand ${datumText(vom)}). Beträge mit ≈ enthalten diese Schätzung; sie wird nie zu einem Messwert.`
}
