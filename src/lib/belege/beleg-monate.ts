/**
 * @fileoverview Ein Beleg und seine Monate (Welle K6). Rein, ohne Datenbank.
 *
 * Owner-Regel: Ein Beleg ueber mehrere Monate wird GLEICHMAESSIG auf seine
 * Monate verteilt. Fuer angebrochene Monate gilt: Jeder Monat zaehlt mit dem
 * Bruchteil, der von ihm abgedeckt ist (abgedeckte Tage durch Tage des
 * Monats); der Betrag teilt sich im Verhaeltnis dieser Gewichte — in ganzen
 * Cent, sodass die Monate zusammen GENAU den Beleg ergeben (groesste Reste,
 * bei Gleichstand der fruehere Monat).
 *
 * - Ganze Monate wiegen je 1 → Januar und Februar bekommen dasselbe, obwohl
 *   der Februar kuerzer ist.
 * - 15.11. bis 14.12.: November 16/30, Dezember 14/31 → 54,1 % und 45,9 %.
 *
 * Alle Daten sind Kalendertage ohne Uhrzeit (`JJJJ-MM-TT`), gerechnet in UTC.
 */

import { ausCent, inCent, verteileCent } from './cent-verteilen'

const TAG = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const MONAT = /^(\d{4})-(0[1-9]|1[0-2])$/

/** Laengster Zeitraum eines Belegs in beruehrten Monaten (zehn Jahre). */
export const BELEG_MAX_MONATE = 120

export interface Zeitraum {
  von: string
  bis: string
}

export interface MonatsGewicht {
  monat: string
  /** Abgedeckter Bruchteil des Monats, groesser 0 bis 1. */
  gewicht: number
}

/** `JJJJ-MM-TT` → Jahr, Monat (1–12), Tag; wirft bei falscher Form oder einem Tag, den es nicht gibt. */
export function tagTeile(tag: string): { jahr: number; monat: number; tag: number } {
  const m = TAG.exec(tag)
  if (!m) throw new Error(`Datum muss die Form JJJJ-MM-TT haben (hier: "${tag}")`)
  const teile = { jahr: Number(m[1]), monat: Number(m[2]), tag: Number(m[3]) }
  if (teile.tag > tageImMonat(`${m[1]}-${m[2]}`)) throw new Error(`Den Tag "${tag}" gibt es nicht`)
  return teile
}

export function tageImMonat(monat: string): number {
  const m = MONAT.exec(monat)
  if (!m) throw new Error(`Monat muss die Form JJJJ-MM haben (hier: "${monat}")`)
  return new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate()
}

const monatVon = (jahr: number, monat: number): string => `${jahr}-${String(monat).padStart(2, '0')}`

/** Erster und letzter Tag eines Monats als `JJJJ-MM-TT`. */
export function monatsTage(monat: string): Zeitraum {
  return { von: `${monat}-01`, bis: `${monat}-${String(tageImMonat(monat)).padStart(2, '0')}` }
}

/** Die Monate, die ein Zeitraum beruehrt, mit ihrem Gewicht — in zeitlicher Reihenfolge. */
export function belegMonate(z: Zeitraum): MonatsGewicht[] {
  const von = tagTeile(z.von)
  const bis = tagTeile(z.bis)
  if (z.von > z.bis) throw new Error(`Zeitraum endet vor seinem Beginn: ${z.von} bis ${z.bis}`)
  const anzahl = (bis.jahr - von.jahr) * 12 + (bis.monat - von.monat) + 1
  if (anzahl > BELEG_MAX_MONATE) throw new Error(`Zeitraum zu lang: ${anzahl} Monate (höchstens ${BELEG_MAX_MONATE})`)
  const monate: MonatsGewicht[] = []
  for (let i = 0; i < anzahl; i += 1) {
    const jahr = von.jahr + Math.floor((von.monat - 1 + i) / 12)
    const mon = ((von.monat - 1 + i) % 12) + 1
    const monat = monatVon(jahr, mon)
    const tage = tageImMonat(monat)
    const erster = i === 0 ? von.tag : 1
    const letzter = i === anzahl - 1 ? bis.tag : tage
    monate.push({ monat, gewicht: (letzter - erster + 1) / tage })
  }
  return monate
}

/** Summe der Gewichte: wie viele Monate der Zeitraum „wiegt" (ein voller Monat = 1). */
export function monateGewicht(z: Zeitraum): number {
  return belegMonate(z).reduce((s, m) => s + m.gewicht, 0)
}

/** Betrag des Belegs fuer einen VOLLEN Monat seines Zeitraums. */
export function jeVollemMonat(b: Zeitraum & { betragEur: number }): number {
  return b.betragEur / monateGewicht(b)
}

/** Der Beleg je Monat, in ganzen Cent aufgeteilt; die Betraege ergeben zusammen genau den (auf Cent gerundeten) Beleg. */
export function belegMonatsBetraege(b: Zeitraum & { betragEur: number }): Array<{ monat: string; betragEur: number }> {
  const monate = belegMonate(b)
  const cent = verteileCent(inCent(b.betragEur), monate.map((m) => m.gewicht))
  return monate.map((m, i) => ({ monat: m.monat, betragEur: ausCent(cent[i]) }))
}

/** Anteil des Belegs im Monat `JJJJ-MM`; null = der Beleg beruehrt den Monat nicht (nicht 0). */
export function betragImMonat(b: Zeitraum & { betragEur: number }, monat: string): number | null {
  if (!MONAT.test(monat)) throw new Error(`Monat muss die Form JJJJ-MM haben (hier: "${monat}")`)
  return belegMonatsBetraege(b).find((m) => m.monat === monat)?.betragEur ?? null
}

/** Die `anzahl` Monate bis einschliesslich `bis`, aelteste zuerst. */
export function monateBis(bis: string, anzahl: number): string[] {
  const m = MONAT.exec(bis)
  if (!m) throw new Error(`Monat muss die Form JJJJ-MM haben (hier: "${bis}")`)
  if (!Number.isInteger(anzahl) || anzahl < 1) throw new Error(`monateBis: anzahl muss >= 1 sein (hier: ${anzahl})`)
  return Array.from({ length: anzahl }, (_, i) => {
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 - (anzahl - 1 - i), 1))
    return monatVon(d.getUTCFullYear(), d.getUTCMonth() + 1)
  })
}
