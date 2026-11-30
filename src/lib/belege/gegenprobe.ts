/**
 * @fileoverview Gegenprobe fuer Sprachmodelle (Welle K6). Rein.
 *
 * Rechnungen der Anbieter werden nie verteilt: Was Sprachmodelle kosten, ist
 * schon je Frage und je Dokument gezaehlt. Die Rechnung steht dem Gemessenen
 * gegenueber; die Differenz zeigt, was die Messung nicht erfasst (Aufrufe ohne
 * Library-Kennung, Laeufe ohne Preis, Testlaeufe ausserhalb einer Library).
 *
 * Gemessen heisst gemessen: Hochgerechnete Eintraege (Welle K5) zaehlen auf
 * dieser Seite nicht mit. Ist das Gemessene nur eine Untergrenze, ist auch die
 * Differenz keine genaue Zahl, sondern eine Obergrenze („hoechstens").
 */

import type { Gegenprobe } from '@/types/admin-datenhaltung'

/** Gemessene Betraege liegen oft unter einem Cent: auf Millionstel Euro runden, nicht auf Cent. */
function rundeEur(wert: number): number {
  return Math.round(wert * 1e6) / 1e6
}

export interface GegenprobeEingabe {
  monat: string
  /** Belege der Art Sprachmodelle im Monat; null = kein Beleg. */
  belegeEur: number | null
  belege: number
  /** Fragen des Monats ueber alle Libraries, in Euro; null ohne Kurs. */
  befragenEur: number | null
  /** Im Monat gemessene Erschliessung ueber alle Libraries, in US-Dollar; null = nichts mit Preis gemessen. */
  erstellenUsd: number | null
  /** US-Dollar → Euro; null = nicht gesetzt. */
  kurs: number | null
  /** true = dem Gemessenen fehlt etwas. */
  luecke: boolean
}

export function gegenprobe(e: GegenprobeEingabe): Gegenprobe {
  const erstellenEur = e.erstellenUsd === null || e.kurs === null ? null : rundeEur(e.erstellenUsd * e.kurs)
  // Ohne Kurs gibt es keinen Euro-Betrag — und damit keine Differenz, statt einer in zwei Waehrungen.
  const gemessenEur = e.kurs === null || (e.befragenEur === null && erstellenEur === null) ? null : rundeEur((e.befragenEur ?? 0) + (erstellenEur ?? 0))
  return {
    monat: e.monat,
    belegeEur: e.belegeEur,
    belege: e.belege,
    gemessenEur,
    befragenEur: e.befragenEur,
    erstellenEur,
    gemessenUntergrenze: e.luecke,
    differenzEur: e.belegeEur === null || gemessenEur === null ? null : rundeEur(e.belegeEur - gemessenEur),
    // Wirklich gemessen ist mindestens `gemessenEur` — die wirkliche Differenz also hoechstens die gerechnete.
    differenzHoechstens: e.luecke && e.belegeEur !== null && gemessenEur !== null,
  }
}
