/** Welle K5: oeffentliche Anzeige eines Betrags mit hochgerechnetem Teil. */
import { describe, expect, it } from 'vitest'
import { anteilProzent, kostenAnzeigeMitSchaetzung } from '@/lib/verbrauch/oeffentlich-schaetzung'

describe('kostenAnzeigeMitSchaetzung', () => {
  it('bleibt ohne Hochrechnung bei der gemessenen Anzeige', () => {
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: 12.6, kostenStatus: 'untergrenze', hochgerechnetEur: null })).toEqual({ art: 'betrag', eur: 12, stellen: 0, mindestens: true })
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: null, kostenStatus: null, hochgerechnetEur: null })).toMatchObject({ art: 'leer' })
  })

  it('zaehlt gemessen und hochgerechnet zusammen und kennzeichnet den Betrag mit etwa', () => {
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: 2, kostenStatus: 'bekannt', hochgerechnetEur: 38 })).toEqual({ art: 'betrag', eur: 40, stellen: 0, mindestens: false, etwa: true })
    for (const status of [null, 'kostenlos'] as const) {
      expect(kostenAnzeigeMitSchaetzung({ kostenEur: status === 'kostenlos' ? 0 : null, kostenStatus: status, hochgerechnetEur: 0.436 })).toEqual({ art: 'betrag', eur: 0.44, stellen: 2, mindestens: false, etwa: true })
    }
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: 0, kostenStatus: 'bekannt', hochgerechnetEur: 0.001 })).toMatchObject({ art: 'unterCent', etwa: true })
  })

  it('verliert die Untergrenze nicht: der fehlende Preis am Gemessenen bleibt gekennzeichnet', () => {
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: 2, kostenStatus: 'untergrenze', hochgerechnetEur: 38 })).toEqual({ art: 'betrag', eur: 40, stellen: 0, mindestens: false, etwa: true, teilOhnePreis: true })
  })

  it('zaehlt einen gemessenen Teil ohne Preis nicht still als 0, sondern kennzeichnet ihn', () => {
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: null, kostenStatus: 'unbekannt', hochgerechnetEur: 0.436 })).toEqual({ art: 'betrag', eur: 0.44, stellen: 2, mindestens: false, etwa: true, teilOhnePreis: true })
  })

  it('kennzeichnet abgeschnitten gelesene Messwerte auch neben einer Schaetzung', () => {
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: 2, kostenStatus: 'bekannt', hochgerechnetEur: 38 }, true)).toMatchObject({ etwa: true, teilOhnePreis: true })
    // Ohne Messwerte gibt es nichts Abgeschnittenes.
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: null, kostenStatus: null, hochgerechnetEur: 38 }, true)).not.toHaveProperty('teilOhnePreis')
  })

  it('macht aus einer Schaetzung von 0 (nur Wege ohne Modell) keinen geschaetzten Betrag', () => {
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: 5, kostenStatus: 'bekannt', hochgerechnetEur: 0 })).toEqual({ art: 'betrag', eur: 5, stellen: 2, mindestens: false })
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: null, kostenStatus: null, hochgerechnetEur: 0 })).toMatchObject({ art: 'leer' })
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: null, kostenStatus: 'bekannt', hochgerechnetEur: null })).toMatchObject({ art: 'keinKurs' })
  })

  it('rundet den Anteil auf ganze Prozent', () => {
    expect(anteilProzent(0.834)).toBe(83)
    expect(anteilProzent(null)).toBeNull()
  })
})
