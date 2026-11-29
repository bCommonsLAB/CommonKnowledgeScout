/**
 * Drehung der Animation `wolke` ueber die Phasen einer Frage (Owner 29.11.2026).
 *
 * - Ruhe: die Wolke dreht ganz langsam (`UMDREHUNG_MS`), wie bisher.
 * - Suche: die ganze Wolke dreht merklich schneller; das Knaeuel der Kandidaten in der Mitte dreht
 *   noch schneller und in die GEGENRICHTUNG — die Antwort kann 10 bis 15 Sekunden brauchen, solange
 *   soll das Bild nicht stehen.
 * - Halt (die Antwort ist da): beide Drehungen laufen weich aus, das Knaeuel dreht sich zurueck an
 *   seinen Platz in der Wolke, die Storyline bildet sich.
 *
 * Gedreht wird nur das Bild, nicht die Rechnung. Das Tempo wechselt nie auf einen Schlag: es
 * naehert sich seinem Ziel. Reine Rechnung ohne DOM.
 */

import { UMDREHUNG_MS } from './teppich-wolken-schein'

export type DrehModus = 'ruhe' | 'sucht' | 'halt'

/** In der Suche: eine Umdrehung der ganzen Wolke. */
export const SUCHE_UMDREHUNG_MS = 40_000
/** In der Suche: eine Umdrehung des Knaeuels im Bild, gegen die Wolke. */
export const KNAEUEL_UMDREHUNG_MS = 12_000
/** So schnell naehert sich das Tempo seinem Ziel (Zeitkonstante). */
const ANLAUF_MS = 500
/** So schnell dreht sich das Knaeuel nach der Suche zurueck (Zeitkonstante). */
const ZURUECK_MS = 900

/** Tempo der Wolke je Modus (Bogenmass je Millisekunde). Jeder Modus steht ausdruecklich da. */
const TEMPO: Record<DrehModus, number> = {
  ruhe: (2 * Math.PI) / UMDREHUNG_MS,
  sucht: (2 * Math.PI) / SUCHE_UMDREHUNG_MS,
  halt: 0,
}
/** Tempo des Knaeuels im Bild waehrend der Suche (negativ: Gegenrichtung). */
const KNAEUEL_TEMPO = -(2 * Math.PI) / KNAEUEL_UMDREHUNG_MS

function kurz(winkel: number): number {
  const w = winkel % (2 * Math.PI)
  return w > Math.PI ? w - 2 * Math.PI : w < -Math.PI ? w + 2 * Math.PI : w
}

export class TeppichDrehung {
  private basis = 0
  private tempo = TEMPO.ruhe
  private modus: DrehModus = 'ruhe'
  /** Zusaetzlicher Winkel je Punkt: das Knaeuel der Kandidaten. */
  private eigen = new Float32Array(0)

  /**
   * Ein Bild weiter: `dt` in Millisekunden, `n` Punkte. `kandidaten` drehen in der Suche als Knaeuel,
   * jeder so weit, wie er schon eingesetzt hat (`staerke` 0..1).
   */
  schritt(dt: number, modus: DrehModus, n: number, kandidaten: Iterable<number>, staerke: (i: number) => number): void {
    if (this.eigen.length !== n) this.eigen = new Float32Array(n)
    if (modus !== this.modus) {
      // Nach der Suche dreht jeder Punkt auf dem kurzen Weg zurueck, nicht alle Runden rueckwaerts.
      if (this.modus === 'sucht') for (let i = 0; i < n; i++) this.eigen[i] = kurz(this.eigen[i])
      this.modus = modus
    }
    const naeher = 1 - Math.exp(-dt / ANLAUF_MS)
    this.tempo += (TEMPO[modus] - this.tempo) * naeher
    this.basis += this.tempo * dt
    // Im Halt bleibt der Winkel stetig (die Belege loesen sich anteilig aus der Drehung).
    if (modus !== 'halt') this.basis = kurz(this.basis)
    if (modus === 'sucht') {
      // Das Knaeuel dreht im Bild gegen die Wolke: ihr Tempo wird ausgeglichen und ueberholt.
      const gegen = (KNAEUEL_TEMPO - this.tempo) * dt
      for (const i of kandidaten) if (i >= 0 && i < n) this.eigen[i] += gegen * staerke(i)
      return
    }
    const rest = Math.exp(-dt / ZURUECK_MS)
    for (let i = 0; i < n; i++) if (this.eigen[i] !== 0) this.eigen[i] = Math.abs(this.eigen[i]) < 1e-4 ? 0 : this.eigen[i] * rest
  }

  /** Winkel, um den Punkt `i` im Bild gedreht ist (Bogenmass). */
  winkel = (i: number): number => this.basis + (this.eigen[i] ?? 0)
}
