/**
 * Ruhe-Takt der Punktwolke (Analyse `docs/analysis/ladezeiten-und-nachladen.md`, Welle L3):
 * wann in Ruhe ein Bild faellig ist und wie der Takt den Aufwand eines Bildes misst.
 */
import { describe, it, expect } from 'vitest'
import { RUHE_BILDER_JE_SEKUNDE, TeppichRuheTakt } from '../../../../packages/module-website/src/react/teppich-ruhe-takt'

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
