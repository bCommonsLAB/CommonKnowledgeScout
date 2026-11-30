/**
 * Welle K6: Monatskosten nach belegtem Platz verteilen. Fehlt Beleg oder
 * Schnappschuss, ist das ein Zustand — nie 0 € und nie ein anderer Monat.
 */
import { describe, expect, it } from 'vitest'
import { anteilFuer, datenhaltungVerteilen } from '@/lib/speicher/datenhaltung-verteilen'
import { anteilImMonat, anteileJeMonat } from '@/lib/verbrauch/aufbewahren-laden'
import type { SchnappschussKopf, SchnappschussLibrary } from '@/lib/speicher/schnappschuss-typen'

const GROESSEN = { libraries: [{ libraryId: 'a', belegtBytes: 750 }, { libraryId: 'b', belegtBytes: 250 }, { libraryId: 'leer', belegtBytes: 0 }] }

describe('datenhaltungVerteilen', () => {
  it('teilt den Monatsbetrag im Verhaeltnis des belegten Platzes; die Anteile ergeben den Betrag', () => {
    const v = datenhaltungVerteilen(120, GROESSEN)
    expect(anteilFuer(v, 'a')).toEqual({ zustand: 'verteilt', betragEur: 90, anteil: 0.75, belegtBytes: 750, herkunft: 'verteilt' })
    expect(anteilFuer(v, 'b')).toEqual({ zustand: 'verteilt', betragEur: 30, anteil: 0.25, belegtBytes: 250, herkunft: 'verteilt' })
    expect(v.verteiltEur).toBe(120)
    expect(v.librariesBytes).toBe(1000)
    expect([...v.anteile.values()].reduce((s, a) => s + (a.betragEur ?? 0), 0)).toBeCloseTo(120, 9)
  })

  it('der gemeinsame und verwaiste Teil zaehlt nicht im Nenner: er wird auf die Libraries umgelegt (Annahme O7)', () => {
    // Die Groessen enthalten nur Libraries; egal wie gross „gemeinsam" ist, der ganze Betrag geht auf sie.
    const v = datenhaltungVerteilen(100, { libraries: [{ libraryId: 'a', belegtBytes: 10 }, { libraryId: 'b', belegtBytes: 30 }] })
    expect(anteilFuer(v, 'a').betragEur).toBe(25)
    expect(anteilFuer(v, 'b').betragEur).toBe(75)
  })

  it('eine Library mit 0 Bytes im Schnappschuss traegt wirklich 0 € — gemessen, nicht geraten', () => {
    expect(anteilFuer(datenhaltungVerteilen(120, GROESSEN), 'leer')).toEqual({ zustand: 'verteilt', betragEur: 0, anteil: 0, belegtBytes: 0, herkunft: 'verteilt' })
  })

  it('kein Beleg: Groesse und Anteil stehen da, ein Betrag nicht', () => {
    const v = datenhaltungVerteilen(null, GROESSEN)
    expect(anteilFuer(v, 'a')).toEqual({ zustand: 'kein_beleg', betragEur: null, anteil: 0.75, belegtBytes: 750, herkunft: null })
    expect(v.verteiltEur).toBeNull()
  })

  it('kein Schnappschuss: nichts wird verteilt, auch nicht mit Beleg', () => {
    const v = datenhaltungVerteilen(120, null)
    expect(anteilFuer(v, 'a')).toEqual({ zustand: 'kein_schnappschuss', betragEur: null, anteil: null, belegtBytes: null, herkunft: null })
    expect(v).toMatchObject({ verteiltEur: null, librariesBytes: null })
    expect(anteilFuer(datenhaltungVerteilen(null, null), 'a').zustand).toBe('kein_schnappschuss')
  })

  it('eine Library, die im Schnappschuss fehlt, ist „nicht im Schnappschuss", nicht 0', () => {
    expect(anteilFuer(datenhaltungVerteilen(120, GROESSEN), 'neu')).toEqual({ zustand: 'nicht_im_schnappschuss', betragEur: null, anteil: null, belegtBytes: null, herkunft: null })
  })

  it('belegt niemand Platz, wird nicht gleichmaessig geteilt', () => {
    const v = datenhaltungVerteilen(120, { libraries: [{ libraryId: 'a', belegtBytes: 0 }, { libraryId: 'b', belegtBytes: 0 }] })
    expect(anteilFuer(v, 'a')).toEqual({ zustand: 'nichts_belegt', betragEur: null, anteil: null, belegtBytes: 0, herkunft: null })
    expect(v.verteiltEur).toBeNull()
    expect(datenhaltungVerteilen(120, { libraries: [] }).verteiltEur).toBeNull()
  })

  it('ein Monatsbetrag von 0 € ist ein Beleg ueber 0, kein fehlender', () => {
    expect(anteilFuer(datenhaltungVerteilen(0, GROESSEN), 'a')).toMatchObject({ zustand: 'verteilt', betragEur: 0 })
  })

  it('lehnt unbrauchbare Eingaben ab', () => {
    expect(() => datenhaltungVerteilen(-1, GROESSEN)).toThrow(/≥ 0/)
    expect(() => datenhaltungVerteilen(Number.NaN, GROESSEN)).toThrow(/≥ 0/)
    expect(() => datenhaltungVerteilen(1, { libraries: [{ libraryId: 'a', belegtBytes: -5 }] })).toThrow(/ungültige Größe/)
    expect(() => datenhaltungVerteilen(1, { libraries: [{ libraryId: 'a', belegtBytes: 1 }, { libraryId: 'a', belegtBytes: 2 }] })).toThrow(/doppelt/)
  })
})

describe('Anteil einer Library ueber mehrere Monate (oeffentliche Sicht)', () => {
  const kopf = (monat: string, lauf: string, libraries: number): SchnappschussKopf => ({
    _id: `kopf:${monat}`, art: 'kopf', monat, lauf, genommenAm: `${monat}-02T04:00:00.000Z`, ausloeser: 'automatisch',
    summe: { libraries, gemeinsam: 0, verwaist: 0, gesamt: libraries }, libraries: 2, sammlungen: 4, fehler: [], mehrfachBeansprucht: [],
  })
  const zeile = (monat: string, lauf: string, belegtBytes: number): SchnappschussLibrary => ({
    _id: `${lauf}:lib:a`, art: 'library', monat, lauf, libraryId: 'a', label: null, dokumente: 1, datenBytes: belegtBytes, speicherBytes: belegtBytes, indexBytes: 0, belegtBytes, sammlungen: [],
  })
  const beleg = { bezeichnung: 'x', art: 'datenbank', von: '2026-10-01', bis: '2026-11-30', betragEur: 200, waehrung: 'EUR', verteilung: 'nach_platz', stunden: null, stundensatzEur: null } as const

  it('rechnet aus Kopf und eigener Zeile dasselbe wie die Verteilung ueber alle', () => {
    expect(anteilImMonat(120, kopf('2026-11', 'l1', 1000), zeile('2026-11', 'l1', 750))).toEqual(anteilFuer(datenhaltungVerteilen(120, GROESSEN), 'a'))
    expect(anteilImMonat(120, null, null).zustand).toBe('kein_schnappschuss')
    expect(anteilImMonat(120, kopf('2026-11', 'l1', 1000), null).zustand).toBe('nicht_im_schnappschuss')
    expect(anteilImMonat(null, kopf('2026-11', 'l1', 1000), zeile('2026-11', 'l1', 750))).toMatchObject({ zustand: 'kein_beleg', betragEur: null })
    expect(anteilImMonat(120, kopf('2026-11', 'l1', 0), zeile('2026-11', 'l1', 0)).zustand).toBe('nichts_belegt')
  })

  it('jeder Monat steht fuer sich: kein Beleg und kein Schnappschuss werden nicht aus dem Nachbarmonat gefuellt', () => {
    const monate = anteileJeMonat(
      ['2026-09', '2026-10', '2026-11', '2026-12'],
      [beleg],
      [kopf('2026-09', 'l9', 1000), kopf('2026-11', 'l11', 1000), kopf('2026-12', 'l12', 1000)],
      // Eine Zeile aus einem ueberholten Lauf des Novembers zaehlt nicht.
      [zeile('2026-09', 'l9', 500), zeile('2026-11', 'l11', 250), zeile('2026-11', 'alt', 999), zeile('2026-12', 'l12', 250)],
    )
    expect(monate.map((m) => [m.monat, m.anteil.zustand, m.anteil.betragEur])).toEqual([
      ['2026-09', 'kein_beleg', null],
      ['2026-10', 'kein_schnappschuss', null],
      ['2026-11', 'verteilt', 25],
      ['2026-12', 'kein_beleg', null],
    ])
  })
})
