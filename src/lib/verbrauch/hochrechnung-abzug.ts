/**
 * @fileoverview Gemessene Laeufe ohne Quell-Kennung von der Hochrechnung
 * abziehen (Welle K5, Nachtrag 2.102.0). Rein, ohne Datenbank.
 *
 * Nachgetragene aeltere Messwerte tragen keine Quelle; ihre Dokumente lassen
 * sich im Bestand nicht wiederfinden und werden deshalb zusaetzlich geschaetzt.
 * Mit `ohneQuelleAbziehen` wird je Schritt die Zahl dieser Jobs von der Zahl der
 * zu schaetzenden Stuecke abgezogen — nie unter 0. Welche Posten es trifft, ist
 * nicht erkennbar: Der Abzug wird nach der Stueckzahl auf die Posten des
 * Schritts verteilt (ganze Stuecke, groesster Rest zuerst). Bei Seiten,
 * Sekunden und Zeichen sinkt die Menge im selben Verhaeltnis, also um den
 * Durchschnitt des Postens je Stueck.
 *
 * Vorgabe ist KEIN Abzug (Owner-Entscheid offen).
 */

import type { VerbrauchSchritt } from './erschliessung-typen'
import type { HochrechnungPosten } from './hochrechnung-planen'
import { rundeWh } from './energie'
import { rundeUsd } from './hochrechnung-typen'

export interface AbzugBericht {
  schritt: VerbrauchSchritt
  /** Gemessene Jobs des Schritts ohne Quell-Kennung. */
  gemessenOhneQuelle: number
  /** Stueck, die vor dem Abzug zu schaetzen waren (ohne Wege ohne Modell). */
  vorherDokumente: number
  abgezogenDokumente: number
  /** Jobs, fuer die es nichts mehr abzuziehen gab. */
  nichtAbziehbar: number
  abgezogenUsd: number
  /** true = mindestens ein Posten rechnet in Seiten, Sekunden oder Zeichen: dort ist der Abzug ein Durchschnitt. */
  anteilig: boolean
}

const STUECK_EINHEITEN: ReadonlySet<HochrechnungPosten['einheit']> = new Set(['dokumente', 'artefakte'])

/** Verteilt `abzug` ganze Stuecke nach Anteil auf `stueck`; die Summe stimmt genau, keiner verliert mehr, als er hat. */
function verteile(stueck: ReadonlyArray<number>, abzug: number): number[] {
  const summe = stueck.reduce((s, n) => s + n, 0)
  if (summe === 0 || abzug <= 0) return stueck.map(() => 0)
  const genau = stueck.map((n) => (n * abzug) / summe)
  const teile = genau.map(Math.floor)
  let rest = abzug - teile.reduce((s, n) => s + n, 0)
  const reihenfolge = genau.map((g, i) => ({ i, bruch: g - Math.floor(g) })).sort((a, b) => b.bruch - a.bruch || a.i - b.i)
  for (const { i } of reihenfolge) {
    if (rest === 0) break
    if (teile[i] < stueck[i]) {
      teile[i] += 1
      rest -= 1
    }
  }
  return teile
}

/** Zieht je Schritt die gemessenen Jobs ohne Quelle ab. Posten, an denen nichts bleibt, entfallen. */
export function zieheOhneQuelleAb(
  posten: ReadonlyArray<HochrechnungPosten>,
  gemessenOhneQuelle: Partial<Record<VerbrauchSchritt, number>>,
): { posten: HochrechnungPosten[]; abgezogen: AbzugBericht[] } {
  const ersetzt = new Map<HochrechnungPosten, HochrechnungPosten | null>()
  const abgezogen: AbzugBericht[] = []
  for (const [schritt, jobs] of Object.entries(gemessenOhneQuelle) as Array<[VerbrauchSchritt, number]>) {
    if (!(jobs > 0)) continue
    // Wege ohne Modell kosten nichts; an ihnen gibt es nichts abzuziehen.
    const betroffen = posten.filter((p) => p.schritt === schritt && !p.ohneModell && p.preis !== null)
    const vorher = betroffen.reduce((s, p) => s + p.dokumente, 0)
    const abzug = Math.min(jobs, vorher)
    const teile = verteile(betroffen.map((p) => p.dokumente), abzug)
    let abgezogenUsd = 0
    betroffen.forEach((p, i) => {
      if (teile[i] === 0 || p.preis === null) return
      const dokumente = p.dokumente - teile[i]
      const menge = STUECK_EINHEITEN.has(p.einheit) ? dokumente : (p.menge * dokumente) / p.dokumente
      const kostenUsd = rundeUsd(menge * p.preis.preisUsd)
      abgezogenUsd += p.kostenUsd - kostenUsd
      ersetzt.set(p, dokumente === 0 ? null : { ...p, dokumente, menge, kostenUsd, energieWh: rundeWh((p.energieWh * dokumente) / p.dokumente), abgezogenDokumente: teile[i] })
    })
    abgezogen.push({
      schritt, gemessenOhneQuelle: jobs, vorherDokumente: vorher, abgezogenDokumente: abzug, nichtAbziehbar: jobs - abzug,
      abgezogenUsd: rundeUsd(abgezogenUsd), anteilig: betroffen.some((p, i) => teile[i] > 0 && !STUECK_EINHEITEN.has(p.einheit)),
    })
  }
  const neu = posten.flatMap((p) => {
    if (!ersetzt.has(p)) return [p]
    const e = ersetzt.get(p)
    return e ? [e] : []
  })
  return { posten: neu, abgezogen }
}
