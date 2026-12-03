/**
 * @fileoverview Oeffentliche Zahlen zum Aufbauen eines Archivs (Welle K7,
 * Plan „Kosten einer Library", Sicht C).
 *
 * Rein, ohne Datenbank. Aus der Auswertung je Schritt wird NUR uebernommen,
 * was anonym lesbar sein darf: Mengen, Kosten in Euro, Energie in Wh (obere
 * Grenze, `energie.ts`), Kostenstatus und — seit
 * Welle K5 — der hochgerechnete Teil mit dem gemessenen Anteil und seinen
 * Mengen (Dokumente, Seiten, Sekunden, Zeichen — nur Zahlen). Die
 * Felder werden einzeln benannt — Modellnamen, Job-Kennungen und alles, was
 * die Auswertung kuenftig zusaetzlich traegt, kommen so nicht mit hinaus.
 */

import type { ErschliessungAuswertung, HochrechnungAnteil } from './erschliessung-auswerten'
import type { VerbrauchHochrechnung } from './hochrechnung-typen'
import type { VerbrauchKostenStatus, VerbrauchSchritt, VerbrauchSumme } from './erschliessung-typen'

export interface AufbauenSchritt {
  schritt: VerbrauchSchritt
  jobs: number
  /**
   * Verschiedene Quelldateien der gemessenen Laeufe (Dokumente, nicht Laeufe).
   * Laeufe ohne Quell-Kennung zaehlen nicht mit — ihre Dokumente koennen in der
   * Hochrechnung stehen und wuerden sonst doppelt gezaehlt.
   */
  quellen: number
  tokens: number
  seiten: number
  sekunden: number
  /** null, wenn kein Kurs gesetzt oder kein Preis bekannt ist. */
  kostenEur: number | null
  kostenStatus: VerbrauchKostenStatus | null
  /** Hochgerechneter Teil (aeltere Dokumente) in Euro, NEBEN `kostenEur`; null = keine Hochrechnung oder kein Kurs. */
  hochgerechnetEur: number | null
  /** Stueck, fuer die hochgerechnet wurde: Dokumente, bei Transformation und Bildanalyse Artefakte. */
  hochgerechnetDokumente: number
  /** Mengen der hochgerechneten Posten, soweit sie in dieser Einheit gerechnet sind; sonst 0. Nur Zahlen. */
  hochgerechnetMenge: HochgerechneteMenge
  /** Gemessener Anteil am Betrag, 0 bis 1; null, wenn kein Betrag bekannt ist. */
  gemessenAnteil: number | null
  /** true = der gemessene Betrag ist eine Untergrenze, der Anteil also auch („mindestens“). */
  gemessenAnteilMindestens: boolean
  /** Gemessene Energie in Wh (obere Grenze); null, wenn kein Aufruf eine Angabe traegt. Speicher und Wege ohne Modell: 0. */
  energieWh: number | null
  /** Energie des hochgerechneten Teils in Wh, NEBEN `energieWh`; null = keine Hochrechnung oder ihre Energie ist nicht bekannt. */
  hochgerechnetEnergieWh: number | null
  /** true = fuer einen Teil gibt es keine Energieangabe (Aufrufe ohne Angabe, aeltere Hochrechnung): die Zahlen sind eine Untergrenze. */
  energieUnvollstaendig: boolean
}

export interface HochgerechneteMenge {
  seiten: number
  sekunden: number
  /** Textumfang in Zeichen (Transformation: Transkript je Artefakt; Einbettung: Chunks im Index). */
  zeichen: number
}

export interface AufbauenGesamt extends Omit<AufbauenSchritt, 'schritt'> {
  aufrufe: number
  /** Aufrufe ohne Angabe des Dienstes — die Summe ist dann eine Untergrenze. */
  ohneAngabe: number
}

export interface AufbauenAntwort {
  /** false = kein Kurs gesetzt, es gibt keine Euro-Betraege. */
  kostenVerfuegbar: boolean
  /** true = mehr Eintraege als ausgewertet; die Summen sind unvollstaendig. */
  abgeschnitten: boolean
  /** Tag (JJJJ-MM-TT) des aeltesten bzw. juengsten Messwerts; null ohne Messwerte. */
  von: string | null
  bis: string | null
  /** Tag der Hochrechnung aelterer Dokumente; null = es gibt keine. */
  hochrechnungVom: string | null
  gesamt: AufbauenGesamt
  schritte: AufbauenSchritt[]
}

/** Zeitpunkt auf den Tag kuerzen — die Uhrzeit eines Laufs geht die Oeffentlichkeit nichts an. */
function tag(zeit: string | null): string | null {
  if (zeit === null) return null
  const m = /^\d{4}-\d{2}-\d{2}/.exec(zeit)
  if (!m) throw new Error(`Zeit eines Verbrauchseintrags ist kein ISO-Datum: "${zeit}"`)
  return m[0]
}

function eur(usd: number | null, kurs: number | null): number | null {
  if (usd === null || kurs === null) return null
  return Math.round(usd * kurs * 1e6) / 1e6
}

/** Summe der Mengen je Einheit ueber die Posten — Stueckzahlen stehen in `hochgerechnetDokumente`. */
function mengen(posten: ReadonlyArray<VerbrauchHochrechnung>): HochgerechneteMenge {
  const summe = (einheit: VerbrauchHochrechnung['einheit']) => Math.round(posten.filter((p) => p.einheit === einheit).reduce((n, p) => n + p.menge, 0))
  return { seiten: summe('seiten'), sekunden: summe('sekunden'), zeichen: summe('zeichen') }
}

/** Wattstunden auf drei Stellen — genauer ist die obere Grenze nicht. */
const wh = (wert: number): number => Math.round(wert * 1000) / 1000

function zahlen(s: VerbrauchSumme & HochrechnungAnteil & { jobs: number; quellen: number }, posten: ReadonlyArray<VerbrauchHochrechnung>, kurs: number | null): Omit<AufbauenSchritt, 'schritt'> {
  return {
    energieWh: s.aufrufe > s.ohneAngabe ? wh(s.energieWh) : null,
    hochgerechnetEnergieWh: s.hochgerechnetEnergieWh === null ? null : wh(s.hochgerechnetEnergieWh),
    energieUnvollstaendig: s.ohneAngabe > 0 || s.hochgerechnetEnergieUnvollstaendig,
    hochgerechnetMenge: mengen(posten),
    jobs: s.jobs, quellen: s.quellen, tokens: s.tokens, seiten: s.seiten, sekunden: s.sekunden, kostenEur: eur(s.kostenUsd, kurs), kostenStatus: s.kostenStatus,
    // Von der Hochrechnung nur Betrag, Mengen und Anteil — Preis je Einheit, Stichprobe und Modell bleiben in der Admin-Sicht.
    hochgerechnetEur: eur(s.hochgerechnetUsd, kurs), hochgerechnetDokumente: s.hochgerechnetDokumente, gemessenAnteil: s.gemessenAnteil,
    gemessenAnteilMindestens: s.gemessenAnteilMindestens,
  }
}

/** Auswertung der Erschliessung → oeffentliche Antwort (nur Zahlen). */
export function aufbauenOeffentlich(a: ErschliessungAuswertung, o: { kurs: number | null; abgeschnitten: boolean }): AufbauenAntwort {
  return {
    kostenVerfuegbar: o.kurs !== null,
    abgeschnitten: o.abgeschnitten,
    von: tag(a.von),
    bis: tag(a.bis),
    hochrechnungVom: tag(a.hochrechnungVom),
    gesamt: { ...zahlen(a.gesamt, a.schritte.flatMap((s) => s.posten), o.kurs), aufrufe: a.gesamt.aufrufe, ohneAngabe: a.gesamt.ohneAngabe },
    schritte: a.schritte.map((s) => ({ schritt: s.schritt, ...zahlen(s, s.posten, o.kurs) })),
  }
}
