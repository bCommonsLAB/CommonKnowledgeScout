// @vitest-environment node
/**
 * Graph-Ansicht des Teppichs: Der Ausschnitt zieht mit, wenn die Flaeche ihre Groesse aendert
 * (Owner 28.11.2026: „beim Skalieren des Fensters den Mittelpunkt neu berechnen"), und die
 * Anordnung „Zeitgraph" (Zeit von oben nach unten).
 */
import { describe, it, expect } from 'vitest'
import { SICHT_EINHEIT, haltImBild, packeWolke, packeZeit, sichtNachGroesse, type TeppichPunkt } from '@ks/module-website'

const punkt = (i: number, x: number, y: number, wx = 0, wy = 0): TeppichPunkt =>
  ({ fileId: `f${i}`, x, y, wx, wy, nachbarn: [], gewicht: null, jahr: null, titel: `T${i}` })

describe('Teppich: Ausschnitt im Bild halten', () => {
  it('ohne Vergroesserung gibt es keine Verschiebung', () => {
    expect(haltImBild({ z: 1, x: -300, y: 80 }, 800, 600)).toEqual({ z: 1, x: 0, y: 0 })
  })

  it('vergroessert: die Flaeche bleibt gefuellt', () => {
    expect(haltImBild({ z: 2, x: 50, y: -5000 }, 800, 600)).toEqual({ z: 2, x: 0, y: -600 })
  })
})

describe('Teppich: Ausschnitt nach neuer Groesse der Flaeche', () => {
  const wolke = [punkt(0, 0, 0, 0, 0), punkt(1, 0, 0, 1, 0), punkt(2, 0, 0, 0, 1), punkt(3, 0, 0, 1, 1), punkt(4, 0, 0, 0.7, 0.3)]
  const mass = (breite: number, hoehe: number) => ({ breite, hoehe, zelle: packeWolke(wolke, { breite, hoehe, rand: 28 }).zelle })

  it('unvergroessert bleibt die Einheit', () => {
    expect(sichtNachGroesse(SICHT_EINHEIT, mass(800, 600), mass(1700, 900), false)).toEqual(SICHT_EINHEIT)
  })

  it('der Punkt in der Bildmitte bleibt in der Bildmitte', () => {
    const alt = mass(800, 600)
    const neu = mass(1700, 900)
    const vorher = packeWolke(wolke, { breite: 800, hoehe: 600, rand: 28 })
    const nachher = packeWolke(wolke, { breite: 1700, hoehe: 900, rand: 28 })
    // Punkt 4 steht in der Mitte des alten Bilds.
    const z = 3
    const s = { z, x: 400 - vorher.px[4] * z, y: 300 - vorher.py[4] * z }
    const n = sichtNachGroesse(s, alt, neu, false)
    expect(n.z).toBe(z)
    expect(nachher.px[4] * n.z + n.x).toBeCloseTo(850, 3)
    expect(nachher.py[4] * n.z + n.y).toBeCloseTo(450, 3)
  })

  it('die Wolke bleibt erreichbar: der Ausschnitt liegt nach dem Verkleinern in der Flaeche', () => {
    const n = sichtNachGroesse({ z: 2, x: -1700, y: -900 }, mass(1700, 900), mass(600, 400), false)
    expect(n.x).toBeGreaterThanOrEqual(600 * (1 - 2)); expect(n.x).toBeLessThanOrEqual(0)
    expect(n.y).toBeGreaterThanOrEqual(400 * (1 - 2)); expect(n.y).toBeLessThanOrEqual(0)
  })
})

describe('Teppich: Zeitgraph', () => {
  const FLAECHE = { breite: 800, hoehe: 400, rand: 20 }

  it('leer bleibt leer', () => {
    expect(packeZeit([], FLAECHE)).toMatchObject({ zelle: 0 })
  })

  it('die Zeit laeuft von oben nach unten, die Aehnlichkeit quer', () => {
    const r = packeZeit([punkt(0, 0, 0), punkt(1, 1, 0), punkt(2, 0.5, 1)], FLAECHE)
    expect(r.py[0]).toBeCloseTo(20); expect(r.py[1]).toBeCloseTo(380); expect(r.py[2]).toBeCloseTo(200)
    expect(r.px[0]).toBeCloseTo(20); expect(r.px[2]).toBeCloseTo(780)
  })

  it('verschiebt um den versatz', () => {
    const r = packeZeit([punkt(0, 0.5, 0.5)], { ...FLAECHE, versatz: 100 })
    expect(r.px[0]).toBeCloseTo(500)
  })
})
