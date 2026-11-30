/**
 * Darstellung der oeffentlichen Verbrauchsseite (Welle K7): Reiterwahl,
 * gerundete Betraege mit Ehrlichkeitsregeln, Mengen, Balkenbreiten.
 */
import { describe, it, expect } from 'vitest'
import {
  anteilProzent, balkenBreiten, datumLang, euroGerundet, fragenKostenStatus, kostenAnzeige, kostenAnzeigeMitSchaetzung, mengeTeile, reiterWaehlen,
} from '@/lib/verbrauch/oeffentlich-format'

describe('reiterWaehlen', () => {
  it('nimmt den Reiter aus der Adresse', () => {
    expect(reiterWaehlen('aufbauen', true)).toBe('aufbauen')
    expect(reiterWaehlen('ueberblick', true)).toBe('ueberblick')
  })
  it('ohne Reiter: Ueberblick', () => {
    expect(reiterWaehlen(null, false)).toBe('ueberblick')
  })
  it('alter Link mit sicht oder monat fuehrt zu den Fragen', () => {
    expect(reiterWaehlen(null, true)).toBe('fragen')
  })
})

describe('kostenAnzeige', () => {
  it('rundet bekannte Betraege: ab 10 Euro auf ganze Euro, darunter auf Cent', () => {
    expect(kostenAnzeige(12.6, 'bekannt')).toEqual({ art: 'betrag', eur: 13, stellen: 0, mindestens: false })
    expect(kostenAnzeige(0.436, 'bekannt')).toEqual({ art: 'betrag', eur: 0.44, stellen: 2, mindestens: false })
  })
  it('rundet eine Untergrenze AB — „mindestens" bleibt wahr', () => {
    expect(kostenAnzeige(12.6, 'untergrenze')).toEqual({ art: 'betrag', eur: 12, stellen: 0, mindestens: true })
    expect(kostenAnzeige(0.439, 'untergrenze')).toEqual({ art: 'betrag', eur: 0.43, stellen: 2, mindestens: true })
    expect(kostenAnzeige(0.08, 'untergrenze').eur).toBe(0.08)
  })
  it('zeigt Kleinstbetraege nicht als 0', () => {
    expect(kostenAnzeige(0.000891, 'bekannt').art).toBe('unterCent')
    expect(kostenAnzeige(0.000891, 'untergrenze')).toEqual({ art: 'unvollstaendig', eur: null, stellen: 2, mindestens: true })
  })
  it('unbekannt ist „ohne Preis", nie 0', () => {
    expect(kostenAnzeige(null, 'unbekannt').art).toBe('ohnePreis')
    expect(kostenAnzeige(0, 'unbekannt').art).toBe('ohnePreis')
  })
  it('kostenlos und aus dem Speicher kosten nichts', () => {
    expect(kostenAnzeige(0, 'kostenlos').art).toBe('kostenlos')
    expect(kostenAnzeige(null, 'kostenlos').art).toBe('kostenlos')
    expect(kostenAnzeige(0, 'aus_speicher').art).toBe('kostenlos')
  })
  it('ohne Kurs gibt es keinen Betrag', () => {
    expect(kostenAnzeige(null, 'bekannt').art).toBe('keinKurs')
    expect(kostenAnzeige(null, 'untergrenze').art).toBe('keinKurs')
  })
  it('ohne Aufrufe ist die Anzeige leer', () => {
    expect(kostenAnzeige(null, null).art).toBe('leer')
  })
  it('abgeschnitten gelesene Messwerte machen jeden Betrag zur Untergrenze', () => {
    expect(kostenAnzeige(12.6, 'bekannt', true)).toEqual({ art: 'betrag', eur: 12, stellen: 0, mindestens: true })
    expect(kostenAnzeige(0, 'kostenlos', true).art).toBe('unvollstaendig')
  })
  it('ein echter Betrag von 0 bleibt 0', () => {
    expect(kostenAnzeige(0, 'bekannt')).toEqual({ art: 'betrag', eur: 0, stellen: 2, mindestens: false })
  })
})

describe('fragenKostenStatus', () => {
  it('ordnet die Summen eines Monats ein', () => {
    expect(fragenKostenStatus({ fragen: 0, neuBerechnet: 0, ohnePreis: 0 })).toBeNull()
    expect(fragenKostenStatus({ fragen: 3, neuBerechnet: 0, ohnePreis: 0 })).toBe('aus_speicher')
    expect(fragenKostenStatus({ fragen: 3, neuBerechnet: 2, ohnePreis: 2 })).toBe('unbekannt')
    expect(fragenKostenStatus({ fragen: 3, neuBerechnet: 2, ohnePreis: 1 })).toBe('untergrenze')
    expect(fragenKostenStatus({ fragen: 3, neuBerechnet: 3, ohnePreis: 0 })).toBe('bekannt')
  })
})

describe('mengeTeile', () => {
  it('nennt Seiten, Aufnahmezeit und Textmenge in Alltagseinheiten', () => {
    expect(mengeTeile({ seiten: 80, sekunden: 0, tokens: 0 })).toEqual([{ art: 'seiten', anzahl: 80 }])
    expect(mengeTeile({ seiten: 0, sekunden: 45, tokens: 0 })).toEqual([{ art: 'unterMinute', anzahl: 0 }])
    expect(mengeTeile({ seiten: 0, sekunden: 5400, tokens: 0 })).toEqual([{ art: 'minuten', anzahl: 90 }])
    expect(mengeTeile({ seiten: 0, sekunden: 9000, tokens: 0 })).toEqual([{ art: 'stunden', anzahl: 2.5 }])
  })
  it('rundet Tokens auf Tausend bzw. Millionen', () => {
    expect(mengeTeile({ seiten: 0, sekunden: 0, tokens: 640 })).toEqual([{ art: 'textWenig', anzahl: 0 }])
    expect(mengeTeile({ seiten: 0, sekunden: 0, tokens: 2460 })).toEqual([{ art: 'textTausend', anzahl: 2 }])
    expect(mengeTeile({ seiten: 0, sekunden: 0, tokens: 999600 })).toEqual([{ art: 'textMillionen', anzahl: 1 }])
    expect(mengeTeile({ seiten: 0, sekunden: 0, tokens: 3_450_000 })).toEqual([{ art: 'textMillionen', anzahl: 3.5 }])
  })
  it('mehrere Einheiten bleiben getrennt, nichts Gemessenes ergibt nichts', () => {
    expect(mengeTeile({ seiten: 3, sekunden: 600, tokens: 12000 }).map((t) => t.art)).toEqual(['seiten', 'minuten', 'textTausend'])
    expect(mengeTeile({ seiten: 0, sekunden: 0, tokens: 0 })).toEqual([])
  })
})

describe('balkenBreiten', () => {
  it('misst am groesseren Betrag', () => {
    expect(balkenBreiten(40, 10)).toEqual([100, 25])
    expect(balkenBreiten(10, 40)).toEqual([25, 100])
  })
  it('haelt kleine Betraege sichtbar, 0 bleibt 0', () => {
    expect(balkenBreiten(1000, 1)).toEqual([100, 2])
    expect(balkenBreiten(5, 0)).toEqual([100, 0])
  })
  it('ohne beide Betraege gibt es keinen Vergleich', () => {
    expect(balkenBreiten(null, 10)).toBeNull()
    expect(balkenBreiten(10, null)).toBeNull()
    expect(balkenBreiten(0, 0)).toBeNull()
  })
})

describe('datumLang / euroGerundet', () => {
  it('schreibt den Tag aus', () => {
    expect(datumLang('2026-11-30', 'de')).toBe('30. November 2026')
    expect(() => datumLang('2026-11', 'de')).toThrow(/JJJJ-MM-TT/)
  })
  it('zeigt gerundete Betraege ohne ueberfluessige Stellen', () => {
    expect(euroGerundet(12, 0, 'de').replace(/\s/g, ' ')).toBe('12 €')
    expect(euroGerundet(0.43, 2, 'de').replace(/\s/g, ' ')).toBe('0,43 €')
  })
})

describe('kostenAnzeigeMitSchaetzung (K5)', () => {
  it('bleibt ohne Hochrechnung bei der gemessenen Anzeige', () => {
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: 12.6, kostenStatus: 'untergrenze', hochgerechnetEur: null })).toEqual({ art: 'betrag', eur: 12, stellen: 0, mindestens: true })
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: null, kostenStatus: null, hochgerechnetEur: null })).toMatchObject({ art: 'leer' })
  })

  it('zaehlt gemessen und hochgerechnet zusammen und kennzeichnet den Betrag mit etwa', () => {
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: 2, kostenStatus: 'bekannt', hochgerechnetEur: 38 })).toEqual({ art: 'betrag', eur: 40, stellen: 0, mindestens: false, etwa: true })
    // Ohne Messwerte, mit unbekanntem Preis oder kostenlos Gemessenem zaehlt nur die Schaetzung.
    for (const status of [null, 'unbekannt', 'kostenlos'] as const) {
      expect(kostenAnzeigeMitSchaetzung({ kostenEur: status === 'kostenlos' ? 0 : null, kostenStatus: status, hochgerechnetEur: 0.436 })).toEqual({ art: 'betrag', eur: 0.44, stellen: 2, mindestens: false, etwa: true })
    }
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: 0, kostenStatus: 'bekannt', hochgerechnetEur: 0.001 })).toMatchObject({ art: 'unterCent', etwa: true })
  })

  it('erfindet aus einer Schaetzung von 0 keinen Betrag und ohne Kurs keinen Euro', () => {
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: null, kostenStatus: null, hochgerechnetEur: 0 })).toMatchObject({ art: 'leer' })
    expect(kostenAnzeigeMitSchaetzung({ kostenEur: null, kostenStatus: 'bekannt', hochgerechnetEur: null })).toMatchObject({ art: 'keinKurs' })
    expect(anteilProzent(0.834)).toBe(83)
    expect(anteilProzent(null)).toBeNull()
  })
})
