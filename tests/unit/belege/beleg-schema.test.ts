/**
 * Welle K6: Eingabe eines Belegs — die Regeln des Owners im Schema (Route und
 * Formular pruefen mit demselben), dazu das Lesen der Zahlen im Formular.
 */
import { describe, expect, it } from 'vitest'
import { belegAusEingabe, BelegFehler, ERLAUBTE_VERTEILUNG } from '@/lib/belege/beleg-schema'
import { belegFormularSchema, belegZuFormular, berechneterBetrag, formularZuEingabe, verteilungFuerArt, zahlAusText, type BelegFormularWerte } from '@/components/settings/account/belege/beleg-form-schema'
import { BELEG_ARTEN } from '@/types/kostenbeleg'

const EINGABE = { bezeichnung: ' Datenbank-Anbieter ', art: 'datenbank', von: '2026-11-01', bis: '2026-11-30', waehrung: 'EUR', verteilung: 'nach_platz', betragEur: 120, stunden: null, stundensatzEur: null }

describe('belegAusEingabe', () => {
  it('nimmt einen gueltigen Beleg an und kuerzt die Bezeichnung', () => {
    expect(belegAusEingabe(EINGABE)).toEqual({ ...EINGABE, bezeichnung: 'Datenbank-Anbieter' })
  })

  it('lehnt eine andere Waehrung mit klarer Meldung ab, statt umzurechnen', () => {
    expect(() => belegAusEingabe({ ...EINGABE, waehrung: 'USD' })).toThrow(/Währung "USD" wird nicht unterstützt/)
    expect(() => belegAusEingabe({ ...EINGABE, waehrung: 'USD' })).toThrow(BelegFehler)
  })

  it('Sprachmodelle werden nie verteilt, Arbeit nur intern', () => {
    expect(() => belegAusEingabe({ ...EINGABE, art: 'sprachmodelle' })).toThrow(/nie verteilt/)
    expect(() => belegAusEingabe({ ...EINGABE, art: 'sprachmodelle', verteilung: 'nur_intern' })).toThrow(/nie verteilt/)
    expect(belegAusEingabe({ ...EINGABE, art: 'sprachmodelle', verteilung: 'nur_abgleich' }).verteilung).toBe('nur_abgleich')
    expect(() => belegAusEingabe({ ...EINGABE, art: 'arbeit' })).toThrow(/nicht verteilt/)
    expect(() => belegAusEingabe({ ...EINGABE, art: 'arbeit', verteilung: 'nur_abgleich' })).toThrow(/nicht verteilt/)
    expect(ERLAUBTE_VERTEILUNG.sprachmodelle).toEqual(['nur_abgleich'])
    expect(ERLAUBTE_VERTEILUNG.arbeit).toEqual(['nur_intern'])
    // Jede Art hat eine Regel — eine neue Art faellt nicht still durch.
    expect(Object.keys(ERLAUBTE_VERTEILUNG).sort()).toEqual([...BELEG_ARTEN].sort())
  })

  it('Arbeit nach Stunden: der Betrag wird gerechnet und mit Stunden und Satz gespeichert', () => {
    const arbeit = { ...EINGABE, art: 'arbeit', verteilung: 'nur_intern', betragEur: null, stunden: 12.5, stundensatzEur: 60 }
    expect(belegAusEingabe(arbeit)).toMatchObject({ betragEur: 750, stunden: 12.5, stundensatzEur: 60 })
    expect(belegAusEingabe({ ...arbeit, betragEur: 750 }).betragEur).toBe(750)
    expect(() => belegAusEingabe({ ...arbeit, betragEur: 700 })).toThrow(/widersprechen sich/)
    expect(() => belegAusEingabe({ ...arbeit, stundensatzEur: null })).toThrow(/gehören zusammen/)
    expect(belegAusEingabe({ ...arbeit, betragEur: 300, stunden: null, stundensatzEur: null })).toMatchObject({ betragEur: 300, stunden: null, stundensatzEur: null })
    expect(() => belegAusEingabe({ ...EINGABE, stunden: 2, stundensatzEur: 50 })).toThrow(/nur bei der Art Arbeit/)
  })

  it('lehnt fehlende und unbrauchbare Werte ab', () => {
    expect(() => belegAusEingabe({ ...EINGABE, betragEur: null })).toThrow(/Betrag fehlt/)
    expect(() => belegAusEingabe({ ...EINGABE, betragEur: 0 })).toThrow(/größer als 0/)
    expect(() => belegAusEingabe({ ...EINGABE, betragEur: -5 })).toThrow(/größer als 0/)
    expect(() => belegAusEingabe({ ...EINGABE, betragEur: Number.NaN })).toThrow(/Zahl/)
    expect(() => belegAusEingabe({ ...EINGABE, bezeichnung: '   ' })).toThrow(/Bezeichnung fehlt/)
    expect(() => belegAusEingabe({ ...EINGABE, von: '2026-12-01' })).toThrow(/endet vor seinem Beginn/)
    expect(() => belegAusEingabe({ ...EINGABE, bis: '2026-02-30' })).toThrow(/gibt es nicht/)
    expect(() => belegAusEingabe({ ...EINGABE, art: 'strom' })).toThrow(/Art muss eine von/)
    expect(() => belegAusEingabe({ ...EINGABE, verteilung: 'gleichmaessig' })).toThrow(/Verteilung muss eine von/)
    // Unbekannte Felder (etwa ein Dateiname der Rechnung) werden nicht still verworfen.
    expect(() => belegAusEingabe({ ...EINGABE, rechnung: 'rechnung.pdf' })).toThrow(BelegFehler)
    expect(() => belegAusEingabe(null)).toThrow(BelegFehler)
  })
})

describe('Formular', () => {
  const WERTE: BelegFormularWerte = { bezeichnung: 'Server', art: 'server', verteilung: 'nach_platz', von: '2026-11-01', bis: '2026-11-30', erfassung: 'betrag', betrag: '128,40', stunden: '', stundensatz: '' }
  const fehler = (werte: BelegFormularWerte): Record<string, string> => {
    const ergebnis = belegFormularSchema.safeParse(werte)
    // Wie das Formular: je Feld die erste Meldung.
    return ergebnis.success ? {} : Object.fromEntries(ergebnis.error.issues.map((i): [string, string] => [String(i.path[0]), i.message]).reverse())
  }

  it('liest Zahlen mit Komma, Punkt und Tausenderpunkt; Unlesbares ist keine 0', () => {
    expect(zahlAusText('128,40')).toBe(128.4)
    expect(zahlAusText('1.234,50')).toBe(1234.5)
    expect(zahlAusText('12.5')).toBe(12.5)
    expect(zahlAusText('  ')).toBeNull()
    expect(zahlAusText('zwölf')).toBeNaN()
    expect(zahlAusText('-3')).toBeNaN()
  })

  it('gueltige Werte ergeben die Eingabe der Route, immer in Euro', () => {
    expect(fehler(WERTE)).toEqual({})
    expect(formularZuEingabe(WERTE)).toEqual({ bezeichnung: 'Server', art: 'server', von: '2026-11-01', bis: '2026-11-30', waehrung: 'EUR', verteilung: 'nach_platz', betragEur: 128.4, stunden: null, stundensatzEur: null })
  })

  it('meldet Fehler am richtigen Feld', () => {
    expect(fehler({ ...WERTE, betrag: '' })).toEqual({ betrag: 'Betrag fehlt.' })
    expect(fehler({ ...WERTE, betrag: 'viel' })).toEqual({ betrag: 'Betrag muss eine Zahl sein.' })
    expect(fehler({ ...WERTE, von: '', bis: '' })).toEqual({ von: 'Beginn des Zeitraums fehlt.', bis: 'Ende des Zeitraums fehlt.' })
    expect(fehler({ ...WERTE, bis: '2026-10-31' })).toHaveProperty('bis')
    expect(fehler({ ...WERTE, art: 'sprachmodelle' })).toHaveProperty('verteilung')
  })

  it('Arbeit nach Stunden: kein Betrag geht mit, der gerechnete wird gezeigt', () => {
    const arbeit: BelegFormularWerte = { ...WERTE, art: 'arbeit', verteilung: 'nur_intern', erfassung: 'stunden', betrag: '999', stunden: '12,5', stundensatz: '60' }
    expect(fehler(arbeit)).toEqual({})
    expect(formularZuEingabe(arbeit)).toMatchObject({ betragEur: null, stunden: 12.5, stundensatzEur: 60 })
    expect(berechneterBetrag(arbeit)).toBe(750)
    expect(berechneterBetrag({ stunden: '12', stundensatz: '' })).toBeNull()
    expect(fehler({ ...arbeit, stundensatz: '' })).toHaveProperty('stundensatz')
    // Die Wahl „Stunden" gilt nur bei Arbeit: bei einer anderen Art zaehlt der Betrag.
    expect(formularZuEingabe({ ...arbeit, art: 'server', verteilung: 'nach_platz' })).toMatchObject({ betragEur: 999, stunden: null })
  })

  it('setzt die Verteilung beim Wechsel der Art sichtbar um', () => {
    expect(verteilungFuerArt('sprachmodelle', 'nach_platz')).toBe('nur_abgleich')
    expect(verteilungFuerArt('arbeit', 'nach_platz')).toBe('nur_intern')
    expect(verteilungFuerArt('server', 'nur_abgleich')).toBe('nur_abgleich')
  })

  it('liest einen bestehenden Beleg zurueck ins Formular', () => {
    const basis = { id: 'b1', createdAt: '', updatedAt: '', bezeichnung: 'Betreuung', art: 'arbeit', von: '2026-11-01', bis: '2026-11-30', waehrung: 'EUR', verteilung: 'nur_intern' } as const
    expect(belegZuFormular({ ...basis, betragEur: 750, stunden: 12.5, stundensatzEur: 60 })).toMatchObject({ erfassung: 'stunden', betrag: '', stunden: '12,5', stundensatz: '60' })
    expect(belegZuFormular({ ...basis, betragEur: 300.5, stunden: null, stundensatzEur: null })).toMatchObject({ erfassung: 'betrag', betrag: '300,5', stunden: '' })
    expect(belegZuFormular(null)).toMatchObject({ bezeichnung: '', von: '', betrag: '' })
  })
})
