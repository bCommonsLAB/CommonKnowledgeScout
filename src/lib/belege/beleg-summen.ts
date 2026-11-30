/**
 * @fileoverview Belege eines Monats zusammenzaehlen (Welle K6). Rein.
 *
 * Ein Monat ohne Beleg ist `null` („kein Beleg") — nie 0 € und nie der Wert
 * des Vormonats. Sprachmodelle und Arbeit stehen in eigenen Summen und gehen
 * nie in den verteilten Betrag ein.
 */

import type { BelegDaten, BelegMonatsSummen, BelegZeile, Kostenbeleg } from '@/types/kostenbeleg'
import { betragImMonat, jeVollemMonat, monateGewicht } from './beleg-monate'

interface Topf {
  eur: number | null
  belege: number
}

function dazu(topf: Topf, betrag: number): void {
  topf.eur = (topf.eur ?? 0) + betrag
  topf.belege += 1
}

const leer = (): Topf => ({ eur: null, belege: 0 })

/** Rundet auf ganze Cent: Die Anteile der Belege sind schon Cent-Betraege, die Summe bleibt es. */
export function rundeEur(wert: number): number {
  return Math.round(wert * 100) / 100
}

const gerundet = (topf: Topf): number | null => (topf.eur === null ? null : rundeEur(topf.eur))

/** Summen der Belege, die den Monat `JJJJ-MM` beruehren. */
export function monatsSummen(belege: ReadonlyArray<BelegDaten>, monat: string): BelegMonatsSummen {
  const verteilt = leer()
  const intern = leer()
  const arbeit = leer()
  const sprachmodelle = leer()
  const abgleichSonst = leer()
  let arbeitStunden: number | null = null
  for (const b of belege) {
    const anteil = betragImMonat(b, monat)
    if (anteil === null) continue
    switch (b.verteilung) {
      case 'nach_platz':
        dazu(verteilt, anteil)
        break
      case 'nur_intern':
        dazu(intern, anteil)
        if (b.art === 'arbeit') {
          dazu(arbeit, anteil)
          // Stunden im selben Verhaeltnis wie der Betrag.
          if (b.stunden !== null) arbeitStunden = (arbeitStunden ?? 0) + (b.stunden * anteil) / b.betragEur
        }
        break
      case 'nur_abgleich':
        dazu(b.art === 'sprachmodelle' ? sprachmodelle : abgleichSonst, anteil)
        break
      default: {
        const unerwartet: never = b.verteilung
        throw new Error(`Unbekannte Verteilung: "${String(unerwartet)}"`)
      }
    }
  }
  return {
    monat,
    verteiltEur: gerundet(verteilt), verteiltBelege: verteilt.belege,
    internEur: gerundet(intern), internBelege: intern.belege,
    arbeitEur: gerundet(arbeit), arbeitStunden: arbeitStunden === null ? null : Math.round(arbeitStunden * 100) / 100,
    sprachmodelleEur: gerundet(sprachmodelle), sprachmodelleBelege: sprachmodelle.belege,
    abgleichSonstEur: gerundet(abgleichSonst), abgleichSonstBelege: abgleichSonst.belege,
  }
}

/** Beleg → Zeile der Tabelle mit seiner Aufteilung; `monat` ist der gewaehlte Monat. */
export function belegZeile(b: Kostenbeleg, monat: string): BelegZeile {
  const imMonat = betragImMonat(b, monat)
  return {
    ...b,
    monate: Math.round(monateGewicht(b) * 1000) / 1000,
    jeMonatEur: rundeEur(jeVollemMonat(b)),
    imMonatEur: imMonat === null ? null : rundeEur(imMonat),
  }
}
