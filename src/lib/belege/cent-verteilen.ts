/**
 * @fileoverview Einen Betrag in ganzen Cent nach Gewichten aufteilen, sodass
 * die Teile GENAU den Betrag ergeben (Welle K6). Rein.
 *
 * Verfahren der groessten Reste: Jeder Teil bekommt erst seinen abgerundeten
 * Anteil; die uebrigen Cent gehen einzeln an die Teile mit dem groessten Rest.
 * Bei gleichem Rest gewinnt der fruehere Teil — das Ergebnis haengt also nur
 * von der Reihenfolge der Eingabe ab und ist bei jedem Lesen dasselbe.
 */

/** Euro → ganze Cent. */
export function inCent(eur: number): number {
  if (!Number.isFinite(eur)) throw new Error(`inCent: ungültiger Betrag "${eur}"`)
  return Math.round(eur * 100)
}

/** Ganze Cent → Euro. */
export function ausCent(cent: number): number {
  return cent / 100
}

/** Teilt `gesamtCent` nach `gewichte` auf; die Summe des Ergebnisses ist genau `gesamtCent`. */
export function verteileCent(gesamtCent: number, gewichte: ReadonlyArray<number>): number[] {
  if (!Number.isInteger(gesamtCent) || gesamtCent < 0) throw new Error(`verteileCent: Betrag muss eine ganze Zahl ≥ 0 sein (hier: "${gesamtCent}")`)
  if (gewichte.some((g) => !Number.isFinite(g) || g < 0)) throw new Error('verteileCent: Gewichte müssen Zahlen ≥ 0 sein')
  const summe = gewichte.reduce((s, g) => s + g, 0)
  if (summe <= 0) throw new Error('verteileCent: ohne Gewicht über 0 gibt es nichts aufzuteilen')
  const genau = gewichte.map((g) => (gesamtCent * g) / summe)
  const teile = genau.map((x) => Math.floor(x + 1e-9))
  let rest = gesamtCent - teile.reduce((s, x) => s + x, 0)
  const nachRest = genau
    .map((x, i) => ({ i, rest: x - teile[i] }))
    // Ein Teil ohne Gewicht bekommt nie einen Cent aus der Rundung.
    .filter((x) => gewichte[x.i] > 0)
    .sort((a, b) => b.rest - a.rest || a.i - b.i)
  for (let k = 0; rest > 0; k = (k + 1) % nachRest.length) {
    teile[nachRest[k].i] += 1
    rest -= 1
  }
  return teile
}
