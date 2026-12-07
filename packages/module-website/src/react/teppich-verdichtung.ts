/**
 * Verdichtung der Belege (aus `teppich-szene.ts` herausgeloest, 07.12.2026, Dateigrenze): erst in
 * den engen Kreis der Mitte, dann in die Storyline; danach steht sie. Reine Rechnung auf den Lagen
 * der Szene.
 */

import { FLUG_MS, STORYLINE_MS, flugVerlauf, storylineLage } from '..'
import type { TeppichSzenenStand } from './teppich-zeichnen'

export interface TeppichVerdichtung {
  start: number
  vonX: Float32Array
  vonY: Float32Array
  listeSeit: number | null
  gemeldet: boolean
}

/**
 * Ein Bild der Verdichtung: setzt die Lagen der Belege in `x`/`y`, meldet nach `STORYLINE_MS`
 * einmal `onGelandet` und gibt zurueck, wie weit die Titel der Storyline eingeblendet sind (0..1).
 */
export function verdichteBelege(
  v: TeppichVerdichtung, s: TeppichSzenenStand, zeit: number, belegIndex: readonly number[],
  mitte: { x: number; y: number }, x: Float32Array, y: Float32Array,
): number {
  const n = belegIndex.length
  const { x: lx, ys } = storylineLage(n, s.breite, s.hoehe, s.frei)
  const rr = 0.1 * Math.min(s.breite, s.hoehe)
  let fertig = true
  belegIndex.forEach((i, k) => {
    const p = s.bewegung ? (zeit - v.start - k * 90) / (FLUG_MS * 2) : 1
    if (p < 1) fertig = false
    const w = (k / Math.max(1, n)) * 6.2832
    const mx = mitte.x + Math.cos(w) * rr
    const my = mitte.y + Math.sin(w) * rr
    if (p < 0.5) {
      const e = flugVerlauf(p * 2)
      x[i] = v.vonX[i] + (mx - v.vonX[i]) * e
      y[i] = v.vonY[i] + (my - v.vonY[i]) * e
    } else {
      const e = flugVerlauf((p - 0.5) * 2)
      x[i] = mx + (lx - mx) * e
      y[i] = my + (ys[k] - my) * e
    }
  })
  if (fertig && v.listeSeit === null) v.listeSeit = zeit
  const titel = v.listeSeit === null ? 0 : Math.min(1, (zeit - v.listeSeit) / 400)
  if (v.listeSeit !== null && !v.gemeldet && zeit - v.listeSeit >= STORYLINE_MS) {
    v.gemeldet = true
    s.onGelandet()
  }
  return titel
}
