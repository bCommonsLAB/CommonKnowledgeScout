// @vitest-environment jsdom
/**
 * Teppich der Dokumente in Ruhe (Analyse `docs/analysis/ladezeiten-und-nachladen.md`, Welle L3):
 * Die Leinwand zeichnet nicht mehr in jedem Bildwechsel. In Bewegung bleibt alles wie bisher.
 */
import { describe, it, expect, vi } from 'vitest'
import { FLUG_MS, type TeppichPunkt } from '@ks/module-website'
import { RUHE_BILDER_JE_SEKUNDE, TeppichRuheTakt } from '../../../../packages/module-website/src/react/teppich-ruhe-takt'
import { TeppichSzene } from '../../../../packages/module-website/src/react/teppich-szene'
import type { TeppichSzenenStand } from '../../../../packages/module-website/src/react/teppich-zeichnen'

const BILD = 1000 / 60

describe('TeppichRuheTakt', () => {
  const ruhe = { lebhaft: false, bewegung: true, marke: 'a' }

  it('in Bewegung ist jedes Bild faellig', () => {
    const takt = new TeppichRuheTakt()
    takt.gezeichnet(0, 2, 'a')
    expect(takt.faellig(1, { ...ruhe, lebhaft: true })).toBe(true)
    expect(takt.faellig(BILD, { ...ruhe, lebhaft: true })).toBe(true)
  })

  it('ein neuer Stand (andere Marke) wird sofort gezeichnet, auch ohne Bewegung', () => {
    const takt = new TeppichRuheTakt()
    takt.gezeichnet(0, 2, 'a')
    expect(takt.faellig(1, { lebhaft: false, bewegung: false, marke: 'a' })).toBe(false)
    expect(takt.faellig(1, { lebhaft: false, bewegung: false, marke: 'b' })).toBe(true)
  })

  it('in Ruhe: hoechstens 15 Bilder je Sekunde statt 60', () => {
    const takt = new TeppichRuheTakt()
    let bilder = 0
    for (let zeit = 0; zeit < 10_000; zeit += BILD) {
      if (!takt.faellig(zeit, ruhe)) continue
      bilder += 1
      takt.gezeichnet(zeit, 2, 'a')
    }
    expect(bilder).toBeLessThanOrEqual(RUHE_BILDER_JE_SEKUNDE * 10 + 1)
    expect(bilder).toBeGreaterThan(100)
  })

  it('braucht ein Bild lange, wird die Pause laenger: hoechstens ein Fuenftel der Zeit zeichnen', () => {
    const takt = new TeppichRuheTakt()
    let gezeichnetMs = 0
    for (let zeit = 0; zeit < 10_000; zeit += BILD) {
      if (!takt.faellig(zeit, ruhe)) continue
      gezeichnetMs += 40
      takt.gezeichnet(zeit, 40, 'a')
    }
    expect(gezeichnetMs / 10_000).toBeLessThanOrEqual(0.21)
    expect(gezeichnetMs).toBeGreaterThan(0)
  })

  it('kommt der naechste Bildwechsel spaet, zaehlt der Abstand als Aufwand (das Fuellen der Flaeche laeuft nach dem Zeichnen)', () => {
    const takt = new TeppichRuheTakt()
    let bilder = 0
    let zeit = 0
    while (zeit < 10_000) {
      takt.bildwechsel(zeit)
      if (takt.faellig(zeit, ruhe)) {
        bilder += 1
        takt.gezeichnet(zeit, 2, 'a') // das Zeichnen selbst kommt schnell zurueck …
        zeit += 50 // … aber der Rechner ist 50 ms belegt
      } else zeit += BILD
    }
    // Pause 250 ms: rund 4 Bilder je Sekunde statt 15.
    expect(bilder).toBeLessThanOrEqual(45)
    expect(bilder).toBeGreaterThanOrEqual(30)
  })

  it('eine lange Luecke (Reiter im Hintergrund) ist keine Messung: die Pause bleibt hoechstens eine Sekunde', () => {
    const takt = new TeppichRuheTakt()
    takt.gezeichnet(0, 2, 'a')
    takt.bildwechsel(60_000)
    expect(takt.faellig(60_000, ruhe)).toBe(true)
    takt.gezeichnet(60_000, 2, 'a')
    takt.bildwechsel(60_000 + BILD)
    expect(takt.faellig(60_100, ruhe)).toBe(false)
    expect(takt.faellig(61_000, ruhe)).toBe(true)
  })

  it('ohne erlaubte Bewegung: in Ruhe gar kein Bild', () => {
    const takt = new TeppichRuheTakt()
    takt.gezeichnet(0, 2, 'a')
    for (let zeit = BILD; zeit < 5_000; zeit += BILD) {
      expect(takt.faellig(zeit, { lebhaft: false, bewegung: false, marke: 'a' })).toBe(false)
    }
  })
})

// --- Szene: wann gilt sie als lebhaft? ---

const N = 30
const punkte: TeppichPunkt[] = Array.from({ length: N }, (_, i) => ({
  fileId: `d${i}`, x: i, y: i, wx: Math.cos(i), wy: Math.sin(i), nachbarn: [(i + 1) % N, (i + 2) % N], gewicht: 1, jahr: 2026, titel: `Dokument ${i}`,
}))
const px = Float32Array.from({ length: N }, (_, i) => 400 + Math.cos(i * 0.6) * (60 + i * 6))
const py = Float32Array.from({ length: N }, (_, i) => 250 + Math.sin(i * 0.6) * (40 + i * 5))

/** Eine Leinwand, die alles annimmt: Die Szene soll rechnen und „zeichnen", ohne echten Browser. */
function leinwand(): { cv: HTMLCanvasElement; bilder: () => number } {
  let bilder = 0
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (ziel, name) => {
      if (name === 'measureText') return () => ({ width: 10 })
      if (name === 'clearRect') return () => { bilder += 1 }
      return name in ziel ? ziel[name as string] : () => undefined
    },
    set: (ziel, name, wert) => { ziel[name as string] = wert; return true },
  })
  const cv = { width: 0, height: 0, style: {}, getContext: () => ctx } as unknown as HTMLCanvasElement
  return { cv, bilder: () => bilder }
}

function stand(ueber: Partial<TeppichSzenenStand> = {}): TeppichSzenenStand {
  return {
    punkte, plaetze: { px, py, zelle: 14 }, radien: new Float32Array(N).fill(3), phase: 'ruhe', belege: [], kandidaten: [],
    abgetaucht: false, animation: 'schwarm', ansicht: 'aehnlich', bewegung: true, ueber: -1, breite: 800, hoehe: 500,
    kasten: { breite: 600, hoehe: 500, links: 100 }, farbe: '#000', akzent: '#00f', schrift: 'sans-serif', onGelandet: () => undefined,
    ...ueber,
  }
}

function szeneMitLeinwand(s: TeppichSzenenStand) {
  const szene = new TeppichSzene()
  const l = leinwand()
  szene.hinten = l.cv
  szene.setze(s)
  return { szene, ...l }
}

/** Bilder im Takt des Bildschirms rechnen, wie die Schleife ohne Ruhe-Takt. */
function laufe(szene: TeppichSzene, von: number, bis: number, schritt = BILD): number {
  let zeit = von
  for (; zeit < bis; zeit += schritt) szene.bild(zeit, schritt / 1000)
  return zeit
}

describe('TeppichSzene.lebhaft', () => {
  it('jeder neue Stand zaehlt den Stempel hoch', () => {
    const { szene } = szeneMitLeinwand(stand())
    const vorher = szene.stempel
    szene.setze(stand({ ueber: 3 }))
    expect(szene.stempel).toBe(vorher + 1)
  })

  it('Ruhe: nur das Schweben, nicht lebhaft', () => {
    const { szene } = szeneMitLeinwand(stand())
    szene.bild(0, 0)
    expect(szene.lebhaft(BILD)).toBe(false)
  })

  it('Suche ist lebhaft; nach der Antwort bis zum Ende des Rueckflugs, dann wieder Ruhe', () => {
    const { szene } = szeneMitLeinwand(stand())
    szene.bild(0, 0)
    szene.setze(stand({ phase: 'sucht' }))
    expect(szene.lebhaft(BILD)).toBe(true)
    let zeit = laufe(szene, BILD, 2000)
    expect(szene.lebhaft(zeit)).toBe(true)

    szene.setze(stand({ phase: 'antwort' }))
    szene.bild(zeit, BILD / 1000)
    expect(szene.lebhaft(zeit)).toBe(true) // die Punkte fliegen heim
    zeit = laufe(szene, zeit, zeit + FLUG_MS + 600)
    expect(szene.lebhaft(zeit)).toBe(false)
  })

  it('ohne erlaubte Bewegung ruht auch die Suche; die Storyline bleibt lebhaft (sie meldet nach ihrer Zeit)', () => {
    const { szene } = szeneMitLeinwand(stand({ bewegung: false }))
    szene.bild(0, 0)
    szene.setze(stand({ bewegung: false, phase: 'sucht' }))
    szene.bild(BILD, BILD / 1000)
    expect(szene.lebhaft(2 * BILD)).toBe(false)

    const gelandet = vi.fn()
    szene.setze(stand({ bewegung: false, phase: 'landet', belege: ['d1', 'd2'], onGelandet: gelandet }))
    expect(szene.lebhaft(3 * BILD)).toBe(true)
    laufe(szene, 3 * BILD, 20_000)
    expect(gelandet).toHaveBeenCalledTimes(1)
  })

  it('Animation wolke: nach der Antwort lebhaft, bis die Physik schlaeft', () => {
    const { szene } = szeneMitLeinwand(stand({ animation: 'wolke' }))
    szene.bild(0, 0)
    expect(szene.lebhaft(BILD)).toBe(false) // vor der ersten Frage: nur Schweben und Drehung

    szene.setze(stand({ animation: 'wolke', phase: 'sucht' }))
    let zeit = laufe(szene, BILD, 3000)
    expect(szene.lebhaft(zeit)).toBe(true)
    szene.setze(stand({ animation: 'wolke', phase: 'antwort' }))
    zeit = laufe(szene, zeit, zeit + 2000)
    expect(szene.lebhaft(zeit)).toBe(true) // die Physik zieht die Punkte noch heim
    zeit = laufe(szene, zeit, zeit + 60_000)
    expect(szene.lebhaft(zeit)).toBe(false)
  })

  it('Animation wolke: die Drehung der Ruhe laeuft im Ruhe-Takt so schnell wie bisher', () => {
    const schnell = szeneMitLeinwand(stand({ animation: 'wolke' })).szene
    const selten = szeneMitLeinwand(stand({ animation: 'wolke' })).szene
    for (let zeit = 0; zeit <= 12_000; zeit += 20) schnell.bild(zeit, 0.02)
    for (let zeit = 0; zeit <= 12_000; zeit += 60) selten.bild(zeit, 0.05)
    for (let i = 0; i < N; i++) {
      expect(Math.abs(schnell.lage.x[i] - selten.lage.x[i])).toBeLessThan(0.5)
      expect(Math.abs(schnell.lage.y[i] - selten.lage.y[i])).toBeLessThan(0.5)
    }
  })
})

describe('Schleife in Ruhe: Szene und Takt zusammen', () => {
  it('zehn Sekunden Ruhe: rund ein Viertel der Bilder; ohne Bewegung genau eines', () => {
    for (const [bewegung, hoechstens, mindestens] of [[true, 151, 100], [false, 1, 1]] as const) {
      const { szene, bilder } = szeneMitLeinwand(stand({ bewegung }))
      const takt = new TeppichRuheTakt()
      for (let zeit = 0; zeit < 10_000; zeit += BILD) {
        const marke = `${szene.stempel}`
        if (!takt.faellig(zeit, { lebhaft: szene.lebhaft(zeit), bewegung, marke })) continue
        szene.bild(zeit, BILD / 1000)
        takt.gezeichnet(zeit, 1, marke)
      }
      expect(bilder()).toBeLessThanOrEqual(hoechstens)
      expect(bilder()).toBeGreaterThanOrEqual(mindestens)
    }
  })
})
