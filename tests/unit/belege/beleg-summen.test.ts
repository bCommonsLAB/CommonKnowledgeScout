/**
 * Welle K6: Summen der Belege eines Monats und die Gegenprobe fuer
 * Sprachmodelle. „Kein Beleg" ist null — nie 0 und nie der Vormonat.
 */
import { describe, expect, it } from 'vitest'
import { belegZeile, monatsSummen } from '@/lib/belege/beleg-summen'
import { gegenprobe } from '@/lib/belege/gegenprobe'
import type { BelegDaten } from '@/types/kostenbeleg'

const beleg = (ueber: Partial<BelegDaten>): BelegDaten => ({
  bezeichnung: 'Beleg', art: 'datenbank', von: '2026-11-01', bis: '2026-11-30', betragEur: 120, waehrung: 'EUR', verteilung: 'nach_platz', stunden: null, stundensatzEur: null, ...ueber,
})

describe('monatsSummen', () => {
  const BELEGE = [
    beleg({}),
    beleg({ art: 'server', von: '2026-01-01', bis: '2026-12-31', betragEur: 600 }),
    beleg({ art: 'sprachmodelle', verteilung: 'nur_abgleich', betragEur: 9 }),
    beleg({ art: 'arbeit', verteilung: 'nur_intern', betragEur: 600, stunden: 10, stundensatzEur: 60, von: '2026-11-01', bis: '2026-12-31' }),
    beleg({ art: 'sonstiges', verteilung: 'nur_intern', betragEur: 15 }),
    beleg({ art: 'speicher', verteilung: 'nur_abgleich', betragEur: 4 }),
  ]

  it('trennt verteilt, intern, Arbeit, Sprachmodelle und sonstigen Abgleich', () => {
    expect(monatsSummen(BELEGE, '2026-11')).toEqual({
      monat: '2026-11',
      verteiltEur: 170, verteiltBelege: 2,
      internEur: 315, internBelege: 2,
      arbeitEur: 300, arbeitStunden: 5,
      sprachmodelleEur: 9, sprachmodelleBelege: 1,
      abgleichSonstEur: 4, abgleichSonstBelege: 1,
    })
  })

  it('Sprachmodelle und Arbeit gehen nie in den verteilten Betrag', () => {
    const s = monatsSummen([beleg({ art: 'sprachmodelle', verteilung: 'nur_abgleich' }), beleg({ art: 'arbeit', verteilung: 'nur_intern' })], '2026-11')
    expect(s.verteiltEur).toBeNull()
    expect(s.verteiltBelege).toBe(0)
  })

  it('die Monatssummen eines Belegs ergeben ueber seinen Zeitraum genau den Beleg', () => {
    const b = beleg({ von: '2026-01-01', bis: '2026-12-31', betragEur: 100 })
    const monate = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)
    const cent = monate.map((m) => Math.round((monatsSummen([b], m).verteiltEur ?? 0) * 100))
    expect(cent.reduce((s, x) => s + x, 0)).toBe(10000)
    expect(new Set(cent)).toEqual(new Set([834, 833]))
  })

  it('ein Monat ohne Beleg ist null — nicht 0 und nicht der Vormonat', () => {
    const s = monatsSummen([beleg({})], '2026-12')
    expect(s).toMatchObject({ verteiltEur: null, verteiltBelege: 0, internEur: null, arbeitEur: null, arbeitStunden: null, sprachmodelleEur: null, abgleichSonstEur: null })
    expect(monatsSummen([], '2026-11').verteiltEur).toBeNull()
  })

  it('Arbeit ohne Stunden hat einen Betrag, aber keine Stunden', () => {
    expect(monatsSummen([beleg({ art: 'arbeit', verteilung: 'nur_intern', betragEur: 200 })], '2026-11')).toMatchObject({ arbeitEur: 200, arbeitStunden: null })
  })
})

describe('belegZeile', () => {
  const kopf = { id: 'b1', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' }
  it('nennt Gewicht, Betrag je vollem Monat und den Anteil im gewaehlten Monat', () => {
    const jahr = { ...kopf, ...beleg({ von: '2026-01-01', bis: '2026-12-31', betragEur: 1200 }) }
    expect(belegZeile(jahr, '2026-11')).toMatchObject({ monate: 12, jeMonatEur: 100, imMonatEur: 100 })
    expect(belegZeile(jahr, '2027-01')).toMatchObject({ monate: 12, jeMonatEur: 100, imMonatEur: null })
    const halb = belegZeile({ ...kopf, ...beleg({ von: '2026-11-15', bis: '2026-12-14', betragEur: 100 }) }, '2026-11')
    expect(halb.monate).toBe(0.985)
    expect(halb.imMonatEur).toBeCloseTo(54.15, 2)
  })
})

describe('gegenprobe', () => {
  const basis = { monat: '2026-11', belegeEur: 40, belege: 2, befragenEur: 12, erstellenUsd: 20, kurs: 0.9, luecke: false }

  it('stellt Rechnungen dem Gemessenen gegenueber und nennt die Differenz', () => {
    expect(gegenprobe(basis)).toEqual({ monat: '2026-11', belegeEur: 40, belege: 2, gemessenEur: 30, befragenEur: 12, erstellenEur: 18, gemessenUntergrenze: false, differenzEur: 10, differenzHoechstens: false })
  })
  it('die Differenz kann negativ sein (mehr gemessen als berechnet)', () => {
    expect(gegenprobe({ ...basis, belegeEur: 25 }).differenzEur).toBe(-5)
  })
  it('ohne Beleg keine Differenz; ohne Kurs kein Gemessenes in Euro', () => {
    expect(gegenprobe({ ...basis, belegeEur: null, belege: 0 })).toMatchObject({ belegeEur: null, gemessenEur: 30, differenzEur: null })
    expect(gegenprobe({ ...basis, kurs: null, befragenEur: null })).toMatchObject({ gemessenEur: null, erstellenEur: null, differenzEur: null })
  })
  it('nichts mit Preis gemessen ist kein Betrag, nicht 0', () => {
    expect(gegenprobe({ ...basis, befragenEur: null, erstellenUsd: null })).toMatchObject({ gemessenEur: null, differenzEur: null })
    // Null Fragen im Monat sind dagegen gemessene 0 €.
    expect(gegenprobe({ ...basis, befragenEur: 0, erstellenUsd: null })).toMatchObject({ gemessenEur: 0, differenzEur: 40 })
  })
  it('ist das Gemessene eine Untergrenze, ist die Differenz eine Obergrenze — keine genaue Zahl', () => {
    expect(gegenprobe({ ...basis, luecke: true })).toMatchObject({ gemessenUntergrenze: true, differenzEur: 10, differenzHoechstens: true })
    // Ohne Differenz gibt es auch keine Grenze.
    expect(gegenprobe({ ...basis, luecke: true, belegeEur: null })).toMatchObject({ differenzEur: null, differenzHoechstens: false })
  })
  it('Bruchteile eines Cents am Gemessenen gehen nicht verloren', () => {
    expect(gegenprobe({ ...basis, befragenEur: 0.0004, erstellenUsd: null })).toMatchObject({ gemessenEur: 0.0004, differenzEur: 39.9996 })
  })
})
