// @vitest-environment jsdom
/**
 * Antwort auf der Startseite geschlossen (Owner 22.12.2026): Der Teppich hinter der Sektion
 * nimmt die Belegnummern und die erste Auswahl der Suche zurueck.
 */
import { describe, it, expect } from 'vitest'
import type { TeppichPunkt } from '@ks/module-website'
import { TeppichSzene } from '../../../packages/module-website/src/react/teppich-szene'
import type { TeppichSzenenStand } from '../../../packages/module-website/src/react/teppich-zeichnen'

const N = 12
const punkte: TeppichPunkt[] = Array.from({ length: N }, (_, i) => ({
  fileId: `d${i}`, x: i, y: i, wx: Math.cos(i), wy: Math.sin(i), nachbarn: [(i + 1) % N], gewicht: 1, jahr: 2026, titel: `Dokument ${i}`,
}))
const px = Float32Array.from({ length: N }, (_, i) => 100 + i * 40)
const py = Float32Array.from({ length: N }, (_, i) => 100 + i * 20)

/** Merkt sich die Texte (Nummern der Marken) des letzten Bilds. */
function leinwand(): { cv: HTMLCanvasElement; texte: () => string[] } {
  let texte: string[] = []
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (ziel, name) => {
      if (name === 'measureText') return () => ({ width: 10 })
      if (name === 'clearRect') return () => { texte = [] }
      if (name === 'fillText') return (t: string) => { texte.push(t) }
      return name in ziel ? ziel[name as string] : () => undefined
    },
    set: (ziel, name, wert) => { ziel[name as string] = wert; return true },
  })
  return { cv: { width: 0, height: 0, style: {}, getContext: () => ctx } as unknown as HTMLCanvasElement, texte: () => texte }
}

function stand(ueber: Partial<TeppichSzenenStand>): TeppichSzenenStand {
  return {
    punkte, plaetze: { px, py, zelle: 14 }, radien: new Float32Array(N).fill(3), phase: 'ruhe', belege: [], kandidaten: [],
    abgetaucht: false, animation: 'schwarm', ansicht: 'aehnlich', bewegung: true, ueber: -1, breite: 800, hoehe: 500,
    kasten: { breite: 600, hoehe: 500, links: 100 }, farbe: '#000', akzent: '#00f', schrift: 'sans-serif', onGelandet: () => undefined,
    ...ueber,
  }
}

describe('Teppich nach dem Schliessen der Antwort', () => {
  it.each(['schwarm', 'wolke'] as const)('%s: Nummern und Auswahl sind weg', (animation) => {
    const szene = new TeppichSzene()
    const l = leinwand()
    szene.hinten = l.cv
    szene.setze(stand({ animation, phase: 'sucht', kandidaten: ['d1', 'd2', 'd3'] }))
    szene.bild(0, 0)
    szene.setze(stand({ animation, phase: 'antwort', belege: ['d1', 'd2'] }))
    szene.bild(16, 0.016)
    expect(l.texte()).toEqual(['1', '2'])
    // React reicht erst die leeren Belege, einen Render spaeter die Phase.
    szene.setze(stand({ animation, phase: 'antwort' }))
    szene.setze(stand({ animation, phase: 'ruhe' }))
    szene.bild(32, 0.016)
    expect(l.texte()).toEqual([])
    expect((szene as unknown as { kandidaten: Set<number> }).kandidaten.size).toBe(0)
  })
})
