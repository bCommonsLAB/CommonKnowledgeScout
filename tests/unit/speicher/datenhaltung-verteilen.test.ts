/**
 * Welle K6: Monatskosten nach belegtem Platz verteilen. Fehlt Beleg oder
 * Schnappschuss, ist der Schnappschuss unvollstaendig oder belegt die Library
 * nichts, ist das ein Zustand — nie 0 € und nie ein anderer Monat. Verteilt
 * wird in ganzen Cent; die Anteile ergeben genau den Monatsbetrag.
 */
import { describe, expect, it } from 'vitest'
import { anteilFuer, datenhaltungVerteilen } from '@/lib/speicher/datenhaltung-verteilen'
import type { SchnappschussKopf } from '@/lib/speicher/schnappschuss-typen'
import { anteileJeMonat } from '@/lib/verbrauch/aufbewahren-laden'

const LIBS = [{ libraryId: 'a', belegtBytes: 750 }, { libraryId: 'b', belegtBytes: 250 }, { libraryId: 'leer', belegtBytes: 0 }]
const GROESSEN = { libraries: LIBS, unvollstaendig: false }
const cent = (v: ReturnType<typeof datenhaltungVerteilen>): number => [...v.anteile.values()].reduce((s, a) => s + Math.round((a.betragEur ?? 0) * 100), 0)

describe('datenhaltungVerteilen', () => {
  it('teilt den Monatsbetrag im Verhaeltnis des belegten Platzes', () => {
    const v = datenhaltungVerteilen(120, GROESSEN)
    expect(anteilFuer(v, 'a')).toEqual({ zustand: 'verteilt', betragEur: 90, anteil: 0.75, belegtBytes: 750, herkunft: 'verteilt' })
    expect(anteilFuer(v, 'b')).toEqual({ zustand: 'verteilt', betragEur: 30, anteil: 0.25, belegtBytes: 250, herkunft: 'verteilt' })
    expect(v.verteiltEur).toBe(120)
    expect(v.librariesBytes).toBe(1000)
  })

  it('die Anteile ergeben GENAU den Monatsbetrag, auch wenn er sich nicht glatt teilt — der Rest geht fest nach groesstem Rest und Kennung', () => {
    const drei = { libraries: [{ libraryId: 'c', belegtBytes: 1 }, { libraryId: 'a', belegtBytes: 1 }, { libraryId: 'b', belegtBytes: 1 }], unvollstaendig: false }
    const v = datenhaltungVerteilen(100, drei)
    expect([anteilFuer(v, 'a').betragEur, anteilFuer(v, 'b').betragEur, anteilFuer(v, 'c').betragEur]).toEqual([33.34, 33.33, 33.33])
    expect(cent(v)).toBe(10000)
    expect(v.verteiltEur).toBe(100)
    // Die Reihenfolge der Eingabe aendert nichts.
    expect(datenhaltungVerteilen(100, { ...drei, libraries: [...drei.libraries].reverse() }).anteile.get('a')?.betragEur).toBe(33.34)
    for (const betrag of [0.01, 0.07, 128.4, 999.99]) {
      expect(cent(datenhaltungVerteilen(betrag, { libraries: [{ libraryId: 'x', belegtBytes: 7 }, { libraryId: 'y', belegtBytes: 11 }, { libraryId: 'z', belegtBytes: 13 }], unvollstaendig: false }))).toBe(Math.round(betrag * 100))
    }
  })

  it('der gemeinsame und verwaiste Teil zaehlt nicht im Nenner: er wird auf die Libraries umgelegt (Annahme O7)', () => {
    const v = datenhaltungVerteilen(100, { libraries: [{ libraryId: 'a', belegtBytes: 10 }, { libraryId: 'b', belegtBytes: 30 }], unvollstaendig: false })
    expect(anteilFuer(v, 'a').betragEur).toBe(25)
    expect(anteilFuer(v, 'b').betragEur).toBe(75)
  })

  it('eine Library ohne Daten hat ihren eigenen Zustand — nie „verteilt" mit 0 €', () => {
    expect(anteilFuer(datenhaltungVerteilen(120, GROESSEN), 'leer')).toEqual({ zustand: 'nichts_belegt', betragEur: null, anteil: null, belegtBytes: 0, herkunft: null })
    expect(anteilFuer(datenhaltungVerteilen(null, GROESSEN), 'leer').zustand).toBe('nichts_belegt')
    // Und sie bekommt auch keinen Rundungs-Cent.
    expect(datenhaltungVerteilen(0.01, { libraries: [{ libraryId: 'a', belegtBytes: 0 }, { libraryId: 'b', belegtBytes: 5 }], unvollstaendig: false }).anteile.get('b')?.betragEur).toBe(0.01)
  })

  it('unvollstaendiger Schnappschuss: es wird NICHT verteilt — eine nicht gelesene Sammlung wird nicht zu 0 €', () => {
    const v = datenhaltungVerteilen(120, { libraries: LIBS, unvollstaendig: true })
    // Die gemessene Groesse bleibt sichtbar, aber ohne Betrag und ohne Anteil.
    expect(anteilFuer(v, 'a')).toEqual({ zustand: 'schnappschuss_unvollstaendig', betragEur: null, anteil: null, belegtBytes: 750, herkunft: null })
    // Auch die Library, deren einzige Sammlung nicht lesbar war und die deshalb mit 0 dasteht.
    expect(anteilFuer(v, 'leer')).toMatchObject({ zustand: 'schnappschuss_unvollstaendig', betragEur: null })
    expect(anteilFuer(v, 'neu').zustand).toBe('schnappschuss_unvollstaendig')
    expect(v).toMatchObject({ verteiltEur: null, librariesBytes: null })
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
    const v = datenhaltungVerteilen(120, { libraries: [{ libraryId: 'a', belegtBytes: 0 }, { libraryId: 'b', belegtBytes: 0 }], unvollstaendig: false })
    expect(anteilFuer(v, 'a')).toEqual({ zustand: 'nichts_belegt', betragEur: null, anteil: null, belegtBytes: 0, herkunft: null })
    expect(v.verteiltEur).toBeNull()
    expect(datenhaltungVerteilen(120, { libraries: [], unvollstaendig: false }).verteiltEur).toBeNull()
  })

  it('ein Monatsbetrag von 0 € ist ein Beleg ueber 0, kein fehlender', () => {
    expect(anteilFuer(datenhaltungVerteilen(0, GROESSEN), 'a')).toMatchObject({ zustand: 'verteilt', betragEur: 0 })
  })

  it('lehnt unbrauchbare Eingaben ab', () => {
    expect(() => datenhaltungVerteilen(-1, GROESSEN)).toThrow(/≥ 0/)
    expect(() => datenhaltungVerteilen(Number.NaN, GROESSEN)).toThrow(/≥ 0/)
    expect(() => datenhaltungVerteilen(1, { libraries: [{ libraryId: 'a', belegtBytes: -5 }], unvollstaendig: false })).toThrow(/ungültige Größe/)
    expect(() => datenhaltungVerteilen(1, { libraries: [{ libraryId: 'a', belegtBytes: 1 }, { libraryId: 'a', belegtBytes: 2 }], unvollstaendig: false })).toThrow(/doppelt/)
  })
})

describe('Anteil einer Library ueber mehrere Monate (oeffentliche Sicht)', () => {
  const kopf = (monat: string, lauf: string, fehler: SchnappschussKopf['fehler'] = []): SchnappschussKopf => ({
    _id: `kopf:${monat}`, art: 'kopf', monat, lauf, genommenAm: `${monat}-02T04:00:00.000Z`, ausloeser: 'automatisch',
    summe: { libraries: 1000, gemeinsam: 0, verwaist: 0, gesamt: 1000 }, libraries: 2, sammlungen: 4, fehler, unvollstaendig: fehler.length > 0, versuche: 1, mehrfachBeansprucht: [],
  })
  const beleg = { bezeichnung: 'x', art: 'datenbank', von: '2026-08-01', bis: '2026-11-30', betragEur: 400, waehrung: 'EUR', verteilung: 'nach_platz', stunden: null, stundensatzEur: null } as const
  const zwei = (a: number, b: number) => [{ libraryId: 'a', belegtBytes: a }, { libraryId: 'b', belegtBytes: b }]

  it('rechnet je Monat dieselbe Verteilung wie die Admin-Sicht — auf den Cent', () => {
    const drittel = [{ libraryId: 'a', belegtBytes: 1 }, { libraryId: 'b', belegtBytes: 1 }, { libraryId: 'c', belegtBytes: 1 }]
    const [nov] = anteileJeMonat('b', ['2026-11'], [beleg], [kopf('2026-11', 'l11')], new Map([['l11', drittel]]))
    expect(nov.anteil).toEqual(anteilFuer(datenhaltungVerteilen(100, { libraries: drittel, unvollstaendig: false }), 'b'))
    expect(nov.anteil.betragEur).toBe(33.33)
  })

  it('jeder Monat steht fuer sich: Luecken werden nicht aus dem Nachbarmonat gefuellt, und nichts wird zu 0 €', () => {
    const monate = anteileJeMonat(
      'a',
      ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'],
      [beleg],
      [kopf('2026-07', 'l7'), kopf('2026-09', 'l9', [{ name: 'doc_meta__a', grund: 'Zeitüberschreitung' }]), kopf('2026-10', 'l10'), kopf('2026-11', 'l11'), kopf('2026-12', 'l12')],
      new Map([['l7', zwei(500, 500)], ['l9', zwei(0, 1000)], ['l10', zwei(0, 1000)], ['l11', zwei(250, 750)], ['l12', [{ libraryId: 'b', belegtBytes: 9 }]]]),
    )
    expect(monate.map((m) => [m.monat, m.anteil.zustand, m.anteil.betragEur])).toEqual([
      ['2026-07', 'kein_beleg', null],
      ['2026-08', 'kein_schnappschuss', null],
      // Die Sammlung der Library war nicht lesbar: nicht „nichts belegt" und nicht 0 €, sondern unvollstaendig.
      ['2026-09', 'schnappschuss_unvollstaendig', null],
      // Vollstaendig gemessen und wirklich leer: der eigene Zustand.
      ['2026-10', 'nichts_belegt', null],
      ['2026-11', 'verteilt', 25],
      ['2026-12', 'nicht_im_schnappschuss', null],
    ])
  })
})
