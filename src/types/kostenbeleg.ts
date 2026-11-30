/**
 * @fileoverview Kostenbelege (Welle K6, Plan „Kosten einer Library"): was der
 * Admin der Plattform an tatsaechlichen Betriebskosten erfasst. Geteilt von
 * Repository, Routen und der Konto-Seite „Belege".
 */

export const BELEG_ARTEN = ['datenbank', 'server', 'speicher', 'sprachmodelle', 'arbeit', 'sonstiges'] as const
export type BelegArt = (typeof BELEG_ARTEN)[number]

/**
 * Was mit dem Betrag geschieht:
 * - `nach_platz` — jeden Monat im Verhaeltnis des belegten Platzes auf die Libraries verteilt,
 * - `nur_intern` — erfasst, aber weder verteilt noch oeffentlich gezeigt (Arbeit),
 * - `nur_abgleich` — Gegenprobe zu schon gezaehlten Kosten (Sprachmodelle), nie verteilt.
 */
export const BELEG_VERTEILUNGEN = ['nach_platz', 'nur_intern', 'nur_abgleich'] as const
export type BelegVerteilung = (typeof BELEG_VERTEILUNGEN)[number]

/** Belege werden vorerst nur in Euro erfasst. */
export const BELEG_WAEHRUNG = 'EUR'

/** Was ein Beleg fachlich traegt (ohne Kennung und Zeitstempel). */
export interface BelegDaten {
  bezeichnung: string
  art: BelegArt
  /** Erster und letzter Tag des Zeitraums, `JJJJ-MM-TT`, beide eingeschlossen. */
  von: string
  bis: string
  /** Betrag des ganzen Belegs in Euro; bei Arbeit mit Stunden: Stunden mal Satz. */
  betragEur: number
  waehrung: typeof BELEG_WAEHRUNG
  verteilung: BelegVerteilung
  /** Nur bei Arbeit, wenn nach Stunden erfasst; sonst null. */
  stunden: number | null
  stundensatzEur: number | null
}

export interface Kostenbeleg extends BelegDaten {
  id: string
  createdAt: string
  updatedAt: string
}

/** Zeile der Belege-Tabelle: der Beleg und seine Aufteilung auf Monate. */
export interface BelegZeile extends Kostenbeleg {
  /** Gewicht aller Monate des Zeitraums (ein voller Monat = 1). */
  monate: number
  /** Betrag fuer einen vollen Monat des Zeitraums. */
  jeMonatEur: number
  /** Anteil im gewaehlten Monat; null = der Beleg beruehrt ihn nicht. */
  imMonatEur: number | null
}

/** Summen der Belege eines Monats; `null` heisst jeweils „kein Beleg", nie 0. */
export interface BelegMonatsSummen {
  monat: string
  /** Verteilung `nach_platz`: das wird auf die Libraries verteilt. */
  verteiltEur: number | null
  verteiltBelege: number
  /** Verteilung `nur_intern`. */
  internEur: number | null
  internBelege: number
  /** Davon Art `arbeit`; Stunden nur aus Belegen, die nach Stunden erfasst sind. */
  arbeitEur: number | null
  arbeitStunden: number | null
  /** Art `sprachmodelle` (immer `nur_abgleich`). */
  sprachmodelleEur: number | null
  sprachmodelleBelege: number
  /** Uebrige Belege mit `nur_abgleich`. */
  abgleichSonstEur: number | null
  abgleichSonstBelege: number
}

export interface BelegeAntwort {
  monat: string
  /** Alle Belege, juengster Zeitraum zuerst. */
  belege: BelegZeile[]
  summen: BelegMonatsSummen
}
