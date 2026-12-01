/**
 * @fileoverview Darstellung der Hochrechnung in der Admin-Sicht „Kosten"
 * (Welle K5). Reine Funktionen ohne React.
 *
 * Regeln des Owners: Ein Betrag, der eine Hochrechnung enthaelt, steht mit „≈"
 * da und nennt den gemessenen Anteil. Gemessen und hochgerechnet werden nie zu
 * einer Zahl ohne Kennzeichnung verrechnet.
 */

import { betragText, datumText, geld, zahl, type BetragAngabe, type BetragText } from './admin-darstellung'
import type { HochrechnungEinheit, QuellArt, RueckfallGrund, VerbrauchHochrechnung } from './hochrechnung-typen'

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

/** Einheit des Preises in der Anzeige: je Minute statt je Sekunde, je 1.000 Zeichen statt je Zeichen. */
const EINHEIT: Record<HochrechnungEinheit, { name: string; faktor: number; menge: (n: number) => string }> = {
  seiten: { name: 'je Seite', faktor: 1, menge: (n) => `${zahl(n)} Seiten` },
  sekunden: { name: 'je Minute', faktor: 60, menge: (n) => `${zahl(n / 60)} Minuten` },
  zeichen: { name: 'je 1.000 Zeichen', faktor: 1000, menge: (n) => `${zahl(n)} Zeichen` },
  dokumente: { name: 'je Dokument', faktor: 1, menge: (n) => `${zahl(n)} Dokumente` },
  artefakte: { name: 'je Artefakt (ein Aufruf)', faktor: 1, menge: (n) => `${zahl(n)} Artefakte` },
}

const RUECKFALL_KURZ: Record<RueckfallGrund, string> = {
  umfang_unbekannt: 'je Stück, weil der Textumfang nicht zählbar ist',
  eingang_nicht_transkript: 'je Stück, weil Text-Quellen und Sammeldateien kein gespeichertes Transkript als Eingang haben',
  transkript_alter_aufbau: 'je Stück, weil das Transkript im alten Aufbau steht und seine Länge dort nicht gezählt wird',
  umfang_zeitlimit: 'je Stück, weil die Zählung im Index das Zeitlimit überschritten hat',
  ohne_umfangspreis: 'je Stück, weil es keinen Preis je Zeichen gibt',
  stichprobe_zu_klein: 'je Stück, weil die Stichprobe für einen Preis je Zeichen zu klein ist (bei Aufnahmen: für die Dauer aus dem Transkript)',
  ohne_sekundenpreis: 'je Stück, weil keine Dauer gespeichert ist und es keinen Preis je Sekunde gibt',
  ohne_dauerverhaeltnis: 'je Stück, weil keine Dauer gespeichert ist und es kein gemessenes Verhältnis von Dauer zu Transkriptlänge gibt',
}

/** Modell des Postens in Worten; leer, wo der Eintrag keines kennt (aeltere Laeufe, Schritte ohne Modell am Bestand). */
function modellText(p: VerbrauchHochrechnung): string | null {
  if (p.modell === undefined) return null
  if (p.modell === null) return 'Modell nicht vermerkt, Preis über alle Modelle'
  return p.preisJeModell === true ? `Modell ${p.modell}` : `Modell ${p.modell}, Preis über alle Modelle`
}

/**
 * Ein Posten der Hochrechnung in einer Zeile: Art, Menge, Preis je Einheit
 * (US-Dollar, wie gemessen), Modell, Stichprobe und — wo je Stueck statt je
 * Zeichen gerechnet ist — der Grund. Aeltere Eintraege ohne die Felder
 * `modell` und `rueckfall` stehen wie bisher da.
 */
export function postenText(p: VerbrauchHochrechnung): string {
  const e = EINHEIT[p.einheit]
  if (e === undefined) throw new Error(`Hochrechnung mit unbekannter Einheit: "${String(p.einheit)}"`)
  const menge = p.einheit === 'zeichen' ? `${e.menge(p.menge)} in ${zahl(p.dokumente)} ${p.dokumente === 1 ? 'Stück' : 'Stücken'}` : e.menge(p.menge)
  const kopf = `${p.art === null ? '' : `${ART_NAMEN[p.art]}: `}${menge}`
  if (p.ohneModell) return `${kopf} · kein Modell, 0 $`
  const s = p.stichprobe
  const teile = [
    kopf,
    `${geld(p.preisJeEinheitUsd * e.faktor, 'USD')} ${e.name}`,
    modellText(p),
    `Stichprobe: ${stichprobeText(p)} aus ${zahl(s.libraries)} ${s.libraries === 1 ? 'Library' : 'Libraries'}`,
    p.rueckfall === undefined || p.rueckfall === null ? null : RUECKFALL_KURZ[p.rueckfall],
    p.mengeAus === 'transkriptlaenge' ? 'Dauer aus der Länge des Transkripts geschätzt' : null,
    p.abgezogenDokumente === undefined ? null : `${zahl(p.abgezogenDokumente)} abgezogen (gemessene Läufe ohne Quelle)`,
  ]
  return teile.filter((t): t is string => t !== null).join(' · ')
}

/** Nenner des Preises in Worten: Zeilen bei Seiten/Sekunden, Jobs bei Dokumenten, Aufrufe bei Artefakten, Zeichen beim Umfang. */
function stichprobeText(p: VerbrauchHochrechnung): string {
  const s = p.stichprobe
  if (p.einheit === 'artefakte') return `${zahl(s.menge)} Aufrufe in ${zahl(s.jobs)} Jobs`
  if (p.einheit === 'zeichen') return `${zahl(s.menge)} Zeichen in ${zahl(s.jobs)} Jobs`
  return `${zahl(s.jobs)} Jobs`
}

/**
 * Spalte „Menge" eines Schritts: die gemessene Menge und darunter die der
 * Hochrechnung (Stueck, Seiten, Minuten, Zeichen). Ein Schritt, den es nur als
 * Schaetzung gibt, zeigt keinen Strich fuer „nichts gemessen".
 */
export function mengeZeilen(gemessen: string, posten: ReadonlyArray<VerbrauchHochrechnung>): string[] {
  if (posten.length === 0) return [gemessen]
  const summe = (einheit: HochrechnungEinheit) => posten.filter((p) => p.einheit === einheit).reduce((n, p) => n + p.menge, 0)
  const teile = [`${zahl(posten.reduce((n, p) => n + p.dokumente, 0))} Stück`]
  for (const einheit of ['seiten', 'sekunden', 'zeichen'] as const) if (summe(einheit) > 0) teile.push(EINHEIT[einheit].menge(summe(einheit)))
  const geschaetzt = `hochgerechnet: ≈ ${teile.join(' · ')}`
  return gemessen === '–' ? [geschaetzt] : [gemessen, geschaetzt]
}

/** Schluessel eines Postens fuer Listen in der Anzeige: eindeutig je Schritt. */
export function postenSchluessel(p: VerbrauchHochrechnung): string {
  // Kodiert, mit eigenem Zeichen fuer „nicht vermerkt": Ein Modell namens „unbekannt" oder mit „-" im Namen faellt mit nichts zusammen.
  const modell = p.modell === undefined ? '' : p.modell === null ? '?' : `=${encodeURIComponent(p.modell)}`
  return [p.art ?? 'alle', p.einheit, modell, p.preisJeModell === true ? 'm' : '', p.rueckfall ?? '', p.mengeAus ?? ''].join('|')
}

/** Ob und seit wann der aeltere Bestand hochgerechnet ist. */
export function hochrechnungHinweis(vom: string | null): string {
  return vom === null
    ? 'Für diese Library ist keine Hochrechnung gelaufen: Was vor Beginn der Messung erschlossen wurde, fehlt in der Summe.'
    : `Der ältere Bestand ist hochgerechnet (Stand ${datumText(vom)}). Beträge mit ≈ enthalten diese Schätzung; sie wird nie zu einem Messwert.`
}
