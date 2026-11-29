// @vitest-environment node
/**
 * Animation `wolke` (Owner 23.11.2026): Kandidaten setzen nacheinander ein, nicht im selben Bild;
 * die Wolke dreht sich ganz langsam, die Belege der Storyline bleiben stehen.
 */
import { describe, it, expect } from 'vitest'
import { STAFFEL_MS, TeppichStaffel, UMDREHUNG_MS, dreheWolke } from '../../../../packages/module-website/src/react/teppich-wolken-schein'
import { KNAEUEL_UMDREHUNG_MS, SUCHE_UMDREHUNG_MS, TeppichDrehung } from '../../../../packages/module-website/src/react/teppich-wolken-drehung'

describe('TeppichStaffel', () => {
  it('setzt die Kandidaten innerhalb der Staffel-Zeit nacheinander ein', () => {
    const staffel = new TeppichStaffel()
    const kandidaten = new Set([3, 7, 11, 15, 19, 23, 27, 31, 35, 39])
    expect(staffel.schritt(kandidaten, 1000)).toEqual([3])
    expect(staffel.schritt(kandidaten, 1000 + STAFFEL_MS / 2).length).toBe(6)
    expect(staffel.schritt(kandidaten, 1000 + STAFFEL_MS).length).toBe(10)
    // Jeder wird fuer sich dunkel: der erste ist schon voll, der letzte hat gerade erst begonnen.
    expect(staffel.staerke(3, 1000 + STAFFEL_MS)).toBe(1)
    expect(staffel.staerke(39, 1000 + STAFFEL_MS)).toBeLessThan(0.5)
    expect(staffel.staerke(99, 2000)).toBe(0)
  })

  it('spaeter gemeldete Kandidaten bekommen ihren eigenen Einsatz; entfallene sind vergessen', () => {
    const staffel = new TeppichStaffel()
    staffel.schritt(new Set([1, 2]), 0)
    expect(staffel.schritt(new Set([1, 2, 5, 6]), 2000)).toEqual([1, 2, 5])
    expect(staffel.schritt(new Set([5]), 4000)).toEqual([5])
    expect(staffel.staerke(1, 4000)).toBe(0)
  })
})

describe('dreheWolke', () => {
  it('dreht um die Mitte: kaum merklich bei kleinem Winkel, eine Vierteldrehung bei einem Viertelkreis', () => {
    const x = Float32Array.from([200, 100]), y = Float32Array.from([100, 100])
    dreheWolke(x, y, 100, 100, () => (16 / UMDREHUNG_MS) * 2 * Math.PI, () => 1)
    expect(Math.hypot(x[0] - 200, y[0] - 100)).toBeLessThan(0.05)
    expect(x[1]).toBe(100)
    const qx = Float32Array.from([200]), qy = Float32Array.from([100])
    dreheWolke(qx, qy, 100, 100, () => Math.PI / 2, () => 1)
    expect(qx[0]).toBeCloseTo(100, 3)
    expect(qy[0]).toBeCloseTo(200, 3)
  })

  it('Punkte mit Gewicht 0 bleiben stehen (die Achse der Storyline)', () => {
    const x = Float32Array.from([200, 200]), y = Float32Array.from([100, 100])
    dreheWolke(x, y, 100, 100, () => Math.PI / 2, (i) => (i === 0 ? 0 : 1))
    expect([x[0], y[0]]).toEqual([200, 100])
    expect(y[1]).toBeCloseTo(200, 3)
  })
})

describe('TeppichDrehung (Owner 29.11.2026)', () => {
  const laufe = (d: TeppichDrehung, ms: number, modus: 'ruhe' | 'sucht' | 'halt', kandidaten: number[] = []) => {
    for (let t = 0; t < ms; t += 16) d.schritt(16, modus, 4, kandidaten, () => 1)
  }

  it('Ruhe: so langsam wie bisher', () => {
    const d = new TeppichDrehung()
    laufe(d, 10_000, 'ruhe')
    expect(d.winkel(0)).toBeCloseTo((10_000 / UMDREHUNG_MS) * 2 * Math.PI, 2)
  })

  it('Suche: die Wolke dreht merklich schneller, das Knaeuel in die Gegenrichtung und schneller', () => {
    const d = new TeppichDrehung()
    laufe(d, 2000, 'sucht', [1]) // Anlauf
    const wolke = d.winkel(0), knaeuel = d.winkel(1)
    laufe(d, 1000, 'sucht', [1])
    const jeMsWolke = (d.winkel(0) - wolke) / 1000
    const jeMsKnaeuel = (d.winkel(1) - knaeuel) / 1000
    expect(jeMsWolke).toBeGreaterThan(0.9 * ((2 * Math.PI) / SUCHE_UMDREHUNG_MS))
    expect(jeMsKnaeuel).toBeLessThan(0)
    expect(Math.abs(jeMsKnaeuel)).toBeGreaterThan(0.9 * ((2 * Math.PI) / KNAEUEL_UMDREHUNG_MS))
    expect(Math.abs(jeMsKnaeuel)).toBeGreaterThan(2 * jeMsWolke)
  })

  it('Halt: beide Drehungen hoeren auf, das Knaeuel findet zurueck in die Wolke', () => {
    const d = new TeppichDrehung()
    laufe(d, 14_000, 'sucht', [1])
    laufe(d, 8000, 'halt')
    const wolke = d.winkel(0)
    expect(d.winkel(1)).toBeCloseTo(wolke, 3)
    laufe(d, 1000, 'halt')
    expect(d.winkel(0)).toBeCloseTo(wolke, 4)
  })
})
