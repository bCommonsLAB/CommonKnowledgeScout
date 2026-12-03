/**
 * Welle K6: Ein Beleg und seine Monate — gleichmaessig ueber ganze Monate,
 * angebrochene Monate nach abgedecktem Bruchteil, ueber Jahresgrenzen hinweg.
 */
import { describe, expect, it } from 'vitest'
import { belegMonate, betragImMonat, jeVollemMonat, monateBis, monateGewicht, monatsTage, tageImMonat, tagTeile } from '@/lib/belege/beleg-monate'

const summe = (b: { von: string; bis: string; betragEur: number }): number =>
  belegMonate(b).reduce((s, m) => s + (betragImMonat(b, m.monat) ?? 0), 0)

describe('tageImMonat und tagTeile', () => {
  it('kennt Schaltjahre', () => {
    expect(tageImMonat('2026-02')).toBe(28)
    expect(tageImMonat('2028-02')).toBe(29)
    expect(tageImMonat('2026-12')).toBe(31)
    expect(monatsTage('2026-11')).toEqual({ von: '2026-11-01', bis: '2026-11-30' })
  })
  it('lehnt falsche Formen und Tage ab, die es nicht gibt', () => {
    expect(() => tagTeile('30.11.2026')).toThrow(/JJJJ-MM-TT/)
    expect(() => tagTeile('2026-02-30')).toThrow(/gibt es nicht/)
    expect(() => tagTeile('2026-13-01')).toThrow(/JJJJ-MM-TT/)
    expect(() => tageImMonat('2026-1')).toThrow(/JJJJ-MM/)
  })
})

describe('belegMonate', () => {
  it('ein ganzer Monat wiegt 1, ein ganzes Jahr zwoelf gleiche Teile', () => {
    expect(belegMonate({ von: '2026-11-01', bis: '2026-11-30' })).toEqual([{ monat: '2026-11', gewicht: 1 }])
    const jahr = { von: '2026-01-01', bis: '2026-12-31', betragEur: 1200 }
    expect(belegMonate(jahr).map((m) => m.gewicht)).toEqual(Array(12).fill(1))
    // Februar bekommt dasselbe wie Januar, obwohl er kuerzer ist: gleichmaessig je Monat, nicht je Tag.
    expect(betragImMonat(jahr, '2026-02')).toBe(100)
    expect(betragImMonat(jahr, '2026-01')).toBe(100)
    expect(jeVollemMonat(jahr)).toBe(100)
  })

  it('geht ueber die Jahresgrenze', () => {
    const b = { von: '2025-11-01', bis: '2026-02-28', betragEur: 400 }
    expect(belegMonate(b).map((m) => m.monat)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02'])
    expect(betragImMonat(b, '2025-12')).toBe(100)
    expect(betragImMonat(b, '2026-01')).toBe(100)
  })

  it('15.11. bis 14.12.: November 16/30, Dezember 14/31 — im Verhaeltnis dieser Gewichte', () => {
    const b = { von: '2026-11-15', bis: '2026-12-14', betragEur: 100 }
    const [nov, dez] = belegMonate(b)
    expect(nov).toEqual({ monat: '2026-11', gewicht: 16 / 30 })
    expect(dez).toEqual({ monat: '2026-12', gewicht: 14 / 31 })
    expect(betragImMonat(b, '2026-11')).toBeCloseTo(54.15, 2)
    expect(betragImMonat(b, '2026-12')).toBeCloseTo(45.85, 2)
    expect(summe(b)).toBeCloseTo(100, 9)
    expect(monateGewicht(b)).toBeCloseTo(0.985, 3)
  })

  it('angebrochener Rand und volle Mitte: die Mitte zaehlt voll', () => {
    const b = { von: '2026-01-16', bis: '2026-03-15', betragEur: 300 }
    const gewichte = belegMonate(b).map((m) => m.gewicht)
    expect(gewichte[0]).toBeCloseTo(16 / 31)
    expect(gewichte[1]).toBe(1)
    expect(gewichte[2]).toBeCloseTo(15 / 31)
    expect(summe(b)).toBeCloseTo(300, 9)
    expect(betragImMonat(b, '2026-02') ?? 0).toBeGreaterThan(betragImMonat(b, '2026-01') ?? 0)
  })

  it('ein einzelner Tag bekommt den ganzen Betrag in seinem Monat', () => {
    const b = { von: '2026-11-30', bis: '2026-11-30', betragEur: 50 }
    expect(betragImMonat(b, '2026-11')).toBe(50)
  })

  it('ein Monat ausserhalb ist null, nicht 0', () => {
    const b = { von: '2026-11-01', bis: '2026-11-30', betragEur: 50 }
    expect(betragImMonat(b, '2026-10')).toBeNull()
    expect(betragImMonat(b, '2026-12')).toBeNull()
    expect(() => betragImMonat(b, 'November')).toThrow(/JJJJ-MM/)
  })

  it('lehnt einen Zeitraum ab, der vor seinem Beginn endet oder zu lang ist', () => {
    expect(() => belegMonate({ von: '2026-12-01', bis: '2026-11-30' })).toThrow(/endet vor seinem Beginn/)
    expect(() => belegMonate({ von: '2000-01-01', bis: '2026-11-30' })).toThrow(/zu lang/)
  })
})

describe('monateBis', () => {
  it('liefert die Monate bis einschliesslich des letzten, ueber die Jahresgrenze', () => {
    expect(monateBis('2026-02', 4)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02'])
    expect(monateBis('2026-11', 12)[0]).toBe('2025-12')
    expect(monateBis('2026-11', 12)).toHaveLength(12)
    expect(() => monateBis('2026-11', 0)).toThrow(/anzahl/)
  })
})
