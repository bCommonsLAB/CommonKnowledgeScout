/**
 * @fileoverview Verbrauch der Erschliessung je Schritt verdichten (Welle K7).
 *
 * Rein, ohne Datenbank. Grundlage der Sichten „Erstellen" (Admin) und
 * „Aufbauen" (oeffentlich): aus den gespeicherten Eintraegen je Job und
 * Schritt wird eine Zeile je Schritt und eine Gesamtsumme.
 *
 * Gezaehlt wird alles, was gemessen wurde — auch gescheiterte Aufrufe und
 * Testlaeufe: sie haben gekostet. Hier wird nichts geschaetzt; die Regeln fuer
 * fehlende Preise stehen in `summiereAufrufe`.
 *
 * Seit Welle K5 nimmt die Auswertung auch die Posten der Hochrechnung
 * (`herkunft: 'hochgerechnet'`) entgegen. Sie stehen NEBEN der gemessenen
 * Summe (`hochgerechnetUsd`, `gemessenAnteil`), nie darin: Ein hochgerechneter
 * Wert wird nie zu einem gemessenen.
 */

import {
  VERBRAUCH_SCHRITTE, summiereAufrufe,
  type VerbrauchAufruf, type VerbrauchHerkunft, type VerbrauchSchritt, type VerbrauchSumme,
} from './erschliessung-typen'
import { rundeUsd, type VerbrauchHochrechnung } from './hochrechnung-typen'

/** Was die Auswertung von einem gespeicherten Eintrag braucht. */
export interface ErschliessungEintrag {
  jobId: string
  schritt: VerbrauchSchritt
  zeit: string
  aufrufe: VerbrauchAufruf[]
  /** Fehlt = `gemessen` (Eintraege vor Welle K5 tragen das Feld immer, Testdaten nicht). */
  herkunft?: VerbrauchHerkunft
  /** Pflicht bei `hochgerechnet`. */
  hochrechnung?: VerbrauchHochrechnung
}

/** Der hochgerechnete Teil neben der gemessenen Summe — nie in ihr verrechnet. */
export interface HochrechnungAnteil {
  /** Summe der hochgerechneten Posten in US-Dollar; `null` = es gibt keine Hochrechnung. */
  hochgerechnetUsd: number | null
  /** Dokumente, fuer die hochgerechnet wurde. */
  hochgerechnetDokumente: number
  /** Gemessene Kosten durch (gemessen + hochgerechnet), 0 bis 1; `null`, wenn kein Betrag bekannt ist. */
  gemessenAnteil: number | null
}

export interface SchrittSumme extends VerbrauchSumme, HochrechnungAnteil {
  schritt: VerbrauchSchritt
  /** Jobs, die in diesem Schritt mindestens einen Aufruf hatten. */
  jobs: number
  /** Modell-Aufrufe des Secretary, die als gescheitert gemeldet sind (haben gekostet). */
  gescheitert: number
  /** Die Posten der Hochrechnung dieses Schritts (Einheit, Preis, Stichprobe). */
  posten: VerbrauchHochrechnung[]
}

export interface ErschliessungAuswertung {
  gesamt: VerbrauchSumme & HochrechnungAnteil & { jobs: number; gescheitert: number }
  /** Nur Schritte mit Eintraegen, in der Reihenfolge von `VERBRAUCH_SCHRITTE`. */
  schritte: SchrittSumme[]
  /** Zeit des aeltesten bzw. juengsten GEMESSENEN Eintrags (ISO); null ohne Messwerte. */
  von: string | null
  bis: string | null
  /** Datum des ausgewerteten Nachtrag-Laufs (ISO); null = fuer diese Library ist keiner gelaufen. */
  hochrechnungVom: string | null
}

function gescheiterte(aufrufe: ReadonlyArray<VerbrauchAufruf>): number {
  return aufrufe.reduce((n, a) => n + a.zeilen.filter((z) => z.gescheitert).length, 0)
}

/** Gemessener Anteil am Betrag; `null`, wenn weder gemessen noch hochgerechnet ein Betrag ueber 0 steht. */
export function gemessenerAnteil(gemessenUsd: number | null, hochgerechnetUsd: number | null): number | null {
  const gesamt = (gemessenUsd ?? 0) + (hochgerechnetUsd ?? 0)
  if (gesamt <= 0) return null
  return Math.round(((gemessenUsd ?? 0) / gesamt) * 1e6) / 1e6
}

function anteil(summe: VerbrauchSumme, posten: ReadonlyArray<VerbrauchHochrechnung>): HochrechnungAnteil {
  const hochgerechnetUsd = posten.length === 0 ? null : rundeUsd(posten.reduce((s, p) => s + p.kostenUsd, 0))
  return {
    hochgerechnetUsd,
    hochgerechnetDokumente: posten.reduce((s, p) => s + p.dokumente, 0),
    gemessenAnteil: gemessenerAnteil(summe.kostenUsd, hochgerechnetUsd),
  }
}

/**
 * Trennt gemessene Eintraege von den Posten der Hochrechnung. Stehen Posten
 * mehrerer Laeufe da (ein Lauf brach zwischen Schreiben und Aufraeumen ab),
 * zaehlt nur der juengste — sonst waere die Schaetzung doppelt.
 */
function trenne(eintraege: ReadonlyArray<ErschliessungEintrag>): { gemessen: ErschliessungEintrag[]; posten: Array<{ schritt: VerbrauchSchritt; h: VerbrauchHochrechnung }> } {
  const gemessen: ErschliessungEintrag[] = []
  const alle: Array<{ schritt: VerbrauchSchritt; h: VerbrauchHochrechnung }> = []
  for (const e of eintraege) {
    if (e.herkunft === undefined || e.herkunft === 'gemessen') gemessen.push(e)
    else if (e.herkunft === 'hochgerechnet') {
      if (!e.hochrechnung) throw new Error(`Hochgerechneter Eintrag ${e.jobId}/${e.schritt} ohne Block hochrechnung`)
      alle.push({ schritt: e.schritt, h: e.hochrechnung })
    } else throw new Error(`Herkunft "${e.herkunft}" gehoert nicht in die Auswertung der Erschliessung (${e.jobId}/${e.schritt})`)
  }
  const juengster = alle.reduce<VerbrauchHochrechnung | null>((j, p) => (j === null || p.h.datum > j.datum ? p.h : j), null)
  return { gemessen, posten: juengster === null ? [] : alle.filter((p) => p.h.lauf === juengster.lauf) }
}

/** Verdichtet Eintraege (je Job und Schritt) zu einer Zeile je Schritt und einer Gesamtsumme. */
export function erschliessungAuswerten(eintraege: ReadonlyArray<ErschliessungEintrag>): ErschliessungAuswertung {
  const { gemessen, posten } = trenne(eintraege)
  const jeSchritt = new Map<VerbrauchSchritt, { jobs: Set<string>; aufrufe: VerbrauchAufruf[] }>()
  for (const e of gemessen) {
    const sammlung = jeSchritt.get(e.schritt) ?? { jobs: new Set<string>(), aufrufe: [] }
    sammlung.jobs.add(e.jobId)
    sammlung.aufrufe.push(...e.aufrufe)
    jeSchritt.set(e.schritt, sammlung)
  }
  const schritte: SchrittSumme[] = []
  for (const schritt of VERBRAUCH_SCHRITTE) {
    const sammlung = jeSchritt.get(schritt)
    const eigene = posten.filter((p) => p.schritt === schritt).map((p) => p.h)
    if (!sammlung && eigene.length === 0) continue
    const summe = summiereAufrufe(sammlung?.aufrufe ?? [])
    schritte.push({ schritt, jobs: sammlung?.jobs.size ?? 0, gescheitert: gescheiterte(sammlung?.aufrufe ?? []), ...summe, ...anteil(summe, eigene), posten: eigene })
  }
  const alle = gemessen.flatMap((e) => e.aufrufe)
  const zeiten = gemessen.map((e) => e.zeit).sort()
  const summe = summiereAufrufe(alle)
  return {
    gesamt: { ...summe, ...anteil(summe, posten.map((p) => p.h)), jobs: new Set(gemessen.map((e) => e.jobId)).size, gescheitert: gescheiterte(alle) },
    schritte,
    von: zeiten[0] ?? null,
    bis: zeiten[zeiten.length - 1] ?? null,
    hochrechnungVom: posten[0]?.h.datum ?? null,
  }
}
