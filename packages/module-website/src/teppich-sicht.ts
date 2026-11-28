/**
 * @fileoverview Graph-Ansicht des Teppichs: Ausschnitt und Anordnung (reine Funktionen).
 *
 * @description
 * - `haltImBild`: Der Ausschnitt (Vergroesserung `z`, Verschiebung `x`/`y`) bleibt so, dass die
 *   Flaeche immer gefuellt ist — die Wolke laesst sich nicht aus dem Bild schieben.
 * - `sichtNachGroesse` (Owner 28.11.2026): Aendert sich die Groesse der Flaeche (Fenster skaliert),
 *   wird die Wolke neu eingepasst. Der Ausschnitt zieht mit: Was vorher in der Bildmitte lag, liegt
 *   danach wieder dort. Ohne das blieb die alte Verschiebung stehen und die Wolke rutschte weg.
 * - `packeZeit`: die Anordnung „Zeitgraph" — die Zeit laeuft von oben (alt) nach unten (neu),
 *   aehnliche Dokumente liegen nebeneinander. Grundlage sind die Ordnungen der Lage-Regel
 *   (`x` = Rang in der Zeit, `y` = Ordnung nach Aehnlichkeit, beide 0..1).
 */

import type { TeppichFlaeche, TeppichPlaetze, TeppichPunkt } from './teppich-packen'

/** Anordnung der Graph-Ansicht: nach Aehnlichkeit (die Wolke) oder nach der Zeit. */
export type TeppichAnsicht = 'aehnlich' | 'zeit'

export interface TeppichSichtLage { z: number; x: number; y: number }

/** Groesse der Flaeche und Massstab der Anordnung (`zelle` waechst mit dem Massstab). */
export interface TeppichSichtMass { breite: number; hoehe: number; zelle: number }

export const SICHT_EINHEIT: TeppichSichtLage = { z: 1, x: 0, y: 0 }

/** Haelt den Ausschnitt in der Flaeche: kein leerer Rand, die Wolke bleibt erreichbar. */
export function haltImBild(s: TeppichSichtLage, breite: number, hoehe: number): TeppichSichtLage {
  return { z: s.z, x: Math.min(0, Math.max(breite * (1 - s.z), s.x)), y: Math.min(0, Math.max(hoehe * (1 - s.z), s.y)) }
}

/**
 * Der Ausschnitt nach einer Groessenaenderung der Flaeche. Die Anordnung liegt mittig in der
 * Flaeche; `jeAchse` sagt, ob sie jede Achse fuer sich streckt (Zeitgraph) oder beide mit einem
 * Massstab (Wolke, dann zaehlt das Verhaeltnis der Zellen).
 */
export function sichtNachGroesse(s: TeppichSichtLage, alt: TeppichSichtMass, neu: TeppichSichtMass, jeAchse: boolean): TeppichSichtLage {
  if (s.z === 1) return SICHT_EINHEIT
  const f = alt.zelle > 0 && neu.zelle > 0 ? neu.zelle / alt.zelle : 1
  const fx = jeAchse && alt.breite > 0 ? neu.breite / alt.breite : f
  const fy = jeAchse && alt.hoehe > 0 ? neu.hoehe / alt.hoehe : f
  // Ort der Anordnung in der Bildmitte, gemessen von der Mitte der alten Flaeche.
  const cx = (alt.breite / 2 - s.x) / s.z - alt.breite / 2
  const cy = (alt.hoehe / 2 - s.y) / s.z - alt.hoehe / 2
  return haltImBild({
    z: s.z,
    x: neu.breite / 2 - s.z * (neu.breite / 2 + cx * fx),
    y: neu.hoehe / 2 - s.z * (neu.hoehe / 2 + cy * fy),
  }, neu.breite, neu.hoehe)
}

/**
 * Zeitgraph: die Zeit von oben nach unten, die Aehnlichkeit quer. Beide Ordnungen sind Raenge
 * (gleichmaessig verteilt), deshalb fuellt die Anordnung die Flaeche auf beiden Achsen. Dokumente
 * ohne Datum liegen im Streifen ganz oben (Lage-Regel).
 */
export function packeZeit(punkte: readonly TeppichPunkt[], flaeche: TeppichFlaeche): TeppichPlaetze {
  const n = punkte.length
  const px = new Float32Array(n)
  const py = new Float32Array(n)
  if (n === 0) return { px, py, zelle: 0 }
  const w = Math.max(1, flaeche.breite - 2 * flaeche.rand)
  const h = Math.max(1, flaeche.hoehe - 2 * flaeche.rand)
  const links = (flaeche.versatz ?? 0) + flaeche.rand
  punkte.forEach((p, i) => {
    px[i] = links + p.y * w
    py[i] = flaeche.rand + p.x * h
  })
  return { px, py, zelle: Math.sqrt((w * h) / n) }
}
