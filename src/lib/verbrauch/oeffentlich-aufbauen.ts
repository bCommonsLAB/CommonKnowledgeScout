/**
 * @fileoverview Oeffentliche Zahlen zum Aufbauen eines Archivs (Welle K7,
 * Plan „Kosten einer Library", Sicht C).
 *
 * Rein, ohne Datenbank. Aus der Auswertung je Schritt wird NUR uebernommen,
 * was anonym lesbar sein darf: Mengen, Kosten in Euro, Kostenstatus und — seit
 * Welle K5 — der hochgerechnete Teil mit dem gemessenen Anteil. Die
 * Felder werden einzeln benannt — Modellnamen, Job-Kennungen und alles, was
 * die Auswertung kuenftig zusaetzlich traegt, kommen so nicht mit hinaus.
 */

import type { ErschliessungAuswertung, HochrechnungAnteil } from './erschliessung-auswerten'
import type { VerbrauchKostenStatus, VerbrauchSchritt, VerbrauchSumme } from './erschliessung-typen'

export interface AufbauenSchritt {
  schritt: VerbrauchSchritt
  jobs: number
  tokens: number
  seiten: number
  sekunden: number
  /** null, wenn kein Kurs gesetzt oder kein Preis bekannt ist. */
  kostenEur: number | null
  kostenStatus: VerbrauchKostenStatus | null
  /** Hochgerechneter Teil (aeltere Dokumente) in Euro, NEBEN `kostenEur`; null = keine Hochrechnung oder kein Kurs. */
  hochgerechnetEur: number | null
  /** Dokumente, fuer die hochgerechnet wurde. */
  hochgerechnetDokumente: number
  /** Gemessener Anteil am Betrag, 0 bis 1; null, wenn kein Betrag bekannt ist. */
  gemessenAnteil: number | null
  /** true = der gemessene Betrag ist eine Untergrenze, der Anteil also auch („mindestens“). */
  gemessenAnteilMindestens: boolean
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

function zahlen(s: VerbrauchSumme & HochrechnungAnteil & { jobs: number }, kurs: number | null): Omit<AufbauenSchritt, 'schritt'> {
  return {
    jobs: s.jobs, tokens: s.tokens, seiten: s.seiten, sekunden: s.sekunden, kostenEur: eur(s.kostenUsd, kurs), kostenStatus: s.kostenStatus,
    // Von der Hochrechnung nur Betrag, Zahl der Dokumente und Anteil — Preis je Einheit und Stichprobe bleiben in der Admin-Sicht.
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
    gesamt: { ...zahlen(a.gesamt, o.kurs), aufrufe: a.gesamt.aufrufe, ohneAngabe: a.gesamt.ohneAngabe },
    schritte: a.schritte.map((s) => ({ schritt: s.schritt, ...zahlen(s, o.kurs) })),
  }
}
