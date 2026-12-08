/**
 * Freigabe einer Datei (E16, Welle F1): Werte, Bestandsregel, Mindest-Freigabe,
 * „intern" ist seit F3 waehlbar.
 */
import { describe, expect, it } from 'vitest'
import {
  FREIGABE_VORGABE,
  FreigabeFehler,
  INTERN_GEBAUT,
  freigabeDerDatei,
  haeltMindestEin,
  leseFreigabe,
  mindestFreigabeDerLibrary,
  vorauswahlFuerNeueDatei,
  waehlbareFreigaben,
} from '@/lib/freigabe/freigabe'
import { freigabeAusAuftrag, freigabeFuerAuftrag, pruefeMindestFreigabeAenderung } from '@/lib/freigabe/freigabe-auftrag'

describe('Bestandsregel freigabeDerDatei', () => {
  it('fehlendes Feld gilt als oeffentlich und sagt, dass die Regel gegriffen hat', () => {
    expect(freigabeDerDatei(undefined, 'x')).toEqual({ freigabe: 'oeffentlich', ausBestandsregel: true })
    expect(freigabeDerDatei(null, 'x')).toEqual({ freigabe: 'oeffentlich', ausBestandsregel: true })
    expect(freigabeDerDatei('', 'x')).toEqual({ freigabe: 'oeffentlich', ausBestandsregel: true })
  })

  it('gesetzte Werte gelten so, wie sie stehen', () => {
    expect(freigabeDerDatei('intern', 'x')).toEqual({ freigabe: 'intern', ausBestandsregel: false })
    expect(freigabeDerDatei('oeffentlich', 'x')).toEqual({ freigabe: 'oeffentlich', ausBestandsregel: false })
  })

  it('unbekannter Wert ist ein Fehler, kein Ersatz', () => {
    expect(() => freigabeDerDatei('vertraulich', 'Transkript a.md')).toThrow(FreigabeFehler)
    expect(() => freigabeDerDatei('Öffentlich', 'Transkript a.md')).toThrow(/Transkript a\.md/)
    expect(() => leseFreigabe(true, 'Formular')).toThrow(FreigabeFehler)
  })
})

describe('Mindest-Freigabe der Library', () => {
  it('fehlt = Vorgabe oeffentlich', () => {
    expect(FREIGABE_VORGABE).toBe('oeffentlich')
    expect(mindestFreigabeDerLibrary(undefined)).toBe('oeffentlich')
    expect(mindestFreigabeDerLibrary({})).toBe('oeffentlich')
    expect(mindestFreigabeDerLibrary({ mindestFreigabe: 'intern' })).toBe('intern')
  })

  it('unbekannter Wert ist ein Fehler', () => {
    expect(() => mindestFreigabeDerLibrary({ mindestFreigabe: 'privat' })).toThrow(FreigabeFehler)
  })

  it('je Datei nur strenger', () => {
    expect(haeltMindestEin('intern', 'oeffentlich')).toBe(true)
    expect(haeltMindestEin('oeffentlich', 'oeffentlich')).toBe(true)
    expect(haeltMindestEin('oeffentlich', 'intern')).toBe(false)
  })
})

describe('Dialog: waehlbare Werte', () => {
  it('ohne Einschraenkung ist oeffentlich vorausgewaehlt; intern ist seit F3 waehlbar', () => {
    expect(INTERN_GEBAUT).toBe(true)
    expect(vorauswahlFuerNeueDatei('oeffentlich')).toBe('oeffentlich')
    const wahl = waehlbareFreigaben('oeffentlich')
    expect(wahl.find((w) => w.freigabe === 'oeffentlich')).toEqual({ freigabe: 'oeffentlich', waehlbar: true })
    expect(wahl.find((w) => w.freigabe === 'intern')).toEqual({ freigabe: 'intern', waehlbar: true })
  })

  it('Library auf intern: oeffentlich ist mit Begruendung gesperrt', () => {
    const oeffentlich = waehlbareFreigaben('intern').find((w) => w.freigabe === 'oeffentlich')
    expect(oeffentlich?.waehlbar).toBe(false)
    expect(oeffentlich?.grund).toMatch(/nur strenger/)
  })
})

describe('Server: freigabeFuerAuftrag', () => {
  it('ohne Angabe gilt die Mindest-Freigabe der Library', () => {
    expect(freigabeFuerAuftrag({ angefragt: undefined, mindest: 'oeffentlich' })).toBe('oeffentlich')
  })

  it('nimmt oeffentlich an', () => {
    expect(freigabeFuerAuftrag({ angefragt: 'oeffentlich', mindest: 'oeffentlich' })).toBe('oeffentlich')
  })

  it('nimmt intern an (seit F3)', () => {
    expect(freigabeFuerAuftrag({ angefragt: 'intern', mindest: 'oeffentlich' })).toBe('intern')
    expect(freigabeFuerAuftrag({ angefragt: undefined, mindest: 'intern' })).toBe('intern')
  })

  it('weist lockerer als die Mindest-Freigabe ab', () => {
    expect(() => freigabeFuerAuftrag({ angefragt: 'oeffentlich', mindest: 'intern' })).toThrow(/lockerer/)
  })

  it('weist unbekannte Werte ab', () => {
    expect(() => freigabeFuerAuftrag({ angefragt: 'alle', mindest: 'oeffentlich' })).toThrow(FreigabeFehler)
  })

  it('bestehender Twin behaelt seinen Wert; ein anderer Wunsch ist ein Fehler (Wechsel nur ueber freigabe_wechseln, F4)', () => {
    const bestehend = { freigabe: 'oeffentlich' as const, ausBestandsregel: true }
    expect(freigabeFuerAuftrag({ angefragt: undefined, mindest: 'oeffentlich', bestehend })).toBe('oeffentlich')
    expect(freigabeFuerAuftrag({ angefragt: 'oeffentlich', mindest: 'oeffentlich', bestehend })).toBe('oeffentlich')
    expect(() => freigabeFuerAuftrag({ angefragt: 'intern', mindest: 'oeffentlich', bestehend })).toThrow(/freigabe_wechseln/)
  })
})

describe('freigabeAusAuftrag', () => {
  it('fehlt = undefined (Weg ohne Dialog), gesetzt = Wert, unbekannt = Fehler', () => {
    expect(freigabeAusAuftrag(undefined)).toBeUndefined()
    expect(freigabeAusAuftrag({})).toBeUndefined()
    expect(freigabeAusAuftrag({ freigabe: 'oeffentlich' })).toBe('oeffentlich')
    expect(() => freigabeAusAuftrag({ freigabe: 'x' })).toThrow(FreigabeFehler)
  })
})

describe('pruefeMindestFreigabeAenderung (PATCH/PUT der Library)', () => {
  it('gleicher Wert: keine Pruefung (auch ein schon gespeichertes intern bleibt speicherbar)', () => {
    expect(() => pruefeMindestFreigabeAenderung('intern', 'intern')).not.toThrow()
  })
  it('oeffentlich und intern sind speicherbar (seit F3), Unbekanntes nie', () => {
    expect(() => pruefeMindestFreigabeAenderung(undefined, 'oeffentlich')).not.toThrow()
    expect(() => pruefeMindestFreigabeAenderung('oeffentlich', 'intern')).not.toThrow()
    expect(() => pruefeMindestFreigabeAenderung(undefined, 'alle')).toThrow(FreigabeFehler)
    expect(() => pruefeMindestFreigabeAenderung('oeffentlich', null)).toThrow(FreigabeFehler)
  })
})
