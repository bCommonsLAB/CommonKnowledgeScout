/**
 * Wechsel der Anordnung in der Graph-Ansicht (Aehnlichkeit ↔ Zeit, Owner 28.11.2026): Die Punkte
 * springen nicht, sie fliegen in kurzer Zeit von ihrer letzten Lage an den neuen Platz. Die Szene
 * rechnet je Bild die Lagen der neuen Anordnung, `misch` blendet von der alten dorthin.
 */

import { flugVerlauf, type TeppichAnsicht } from '..'

/** So lange dauert der Flug in die andere Anordnung. */
const UMBAU_MS = 900

export class TeppichUmbau {
  private ansicht: TeppichAnsicht | null = null
  private flug: { start: number; vonX: Float32Array; vonY: Float32Array } | null = null
  private letztX = new Float32Array(0)
  private letztY = new Float32Array(0)

  /** Fliegen die Punkte gerade in die andere Anordnung? */
  get fliegt(): boolean { return this.flug !== null }

  /** `x`/`y` kommen mit den Lagen der Anordnung `ansicht` und gehen mit den Lagen des Bilds. */
  misch(ansicht: TeppichAnsicht, zeit: number, x: Float32Array, y: Float32Array, bewegung: boolean): void {
    const n = x.length
    if (this.ansicht !== null && ansicht !== this.ansicht && bewegung && this.letztX.length === n) {
      this.flug = { start: zeit, vonX: this.letztX.slice(), vonY: this.letztY.slice() }
    }
    this.ansicht = ansicht
    const f = this.flug
    if (f) {
      const p = (zeit - f.start) / UMBAU_MS
      if (p >= 1 || f.vonX.length !== n) this.flug = null
      else {
        const e = flugVerlauf(p)
        for (let i = 0; i < n; i++) {
          x[i] = f.vonX[i] + (x[i] - f.vonX[i]) * e
          y[i] = f.vonY[i] + (y[i] - f.vonY[i]) * e
        }
      }
    }
    if (this.letztX.length !== n) { this.letztX = new Float32Array(n); this.letztY = new Float32Array(n) }
    this.letztX.set(x)
    this.letztY.set(y)
  }
}
