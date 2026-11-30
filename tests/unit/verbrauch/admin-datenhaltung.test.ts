/** Welle K6: Darstellung der Datenhaltung in der Admin-Sicht — Zustaende statt 0. */
import { describe, expect, it } from 'vitest'
import { belegtText, datenhaltungText, gegenprobeText, monatsBetragText, monatsKachel } from '@/lib/verbrauch/admin-datenhaltung'
import type { DatenhaltungAnteil, DatenhaltungMonat, DatenhaltungZustand, Gegenprobe } from '@/types/admin-datenhaltung'
import { DATENHALTUNG_ZUSTAENDE } from '@/types/admin-datenhaltung'

const nbsp = (text: string): string => text.replace(/ /g, ' ')
const anteil = (zustand: DatenhaltungZustand, ueber: Partial<DatenhaltungAnteil> = {}): DatenhaltungAnteil => ({ zustand, betragEur: null, anteil: null, belegtBytes: null, herkunft: null, ...ueber })
const MONAT: DatenhaltungMonat = {
  monat: '2026-11', betragEur: 128.4, belege: 3, verteiltEur: 128.4,
  schnappschuss: { genommenAm: '2026-11-03T04:00:00.000Z', ausloeser: 'automatisch', summe: { libraries: 3 * 1024 ** 3, gemeinsam: 0, verwaist: 0, gesamt: 3 * 1024 ** 3 }, unvollstaendig: false, fehler: [], versuche: 1, mehrfachBeansprucht: 0 },
}

describe('datenhaltungText', () => {
  it('zeigt einen verteilten Betrag mit Kennzeichnung und Anteil', () => {
    const t = datenhaltungText(anteil('verteilt', { betragEur: 32.1, anteil: 0.25, belegtBytes: 1024, herkunft: 'verteilt' }))
    expect(nbsp(t.text)).toBe('32,10 €')
    expect(t.hinweis).toBe('verteilt · 25,0 % des belegten Platzes')
  })
  it('jeder Zustand ohne Betrag hat einen eigenen Text ohne Ziffer — nie 0 €', () => {
    for (const zustand of DATENHALTUNG_ZUSTAENDE.filter((z) => z !== 'verteilt')) {
      const t = datenhaltungText(anteil(zustand))
      expect(t.text).not.toMatch(/\d|€/)
      expect(t.hinweis).not.toBeNull()
    }
    expect(datenhaltungText(anteil('kein_beleg')).text).toBe('kein Beleg')
    expect(datenhaltungText(anteil('kein_schnappschuss')).text).toBe('kein Schnappschuss')
    expect(datenhaltungText(anteil('schnappschuss_unvollstaendig')).text).toBe('Schnappschuss unvollständig')
    expect(datenhaltungText(anteil('nichts_belegt', { belegtBytes: 0 })).text).toBe('nichts belegt')
  })
  it('wirft bei „verteilt" ohne Betrag', () => {
    expect(() => datenhaltungText(anteil('verteilt'))).toThrow(/ohne Betrag/)
  })
  it('Belegt ohne Messung ist ein Strich', () => {
    expect(belegtText(anteil('kein_schnappschuss'))).toBe('–')
    expect(belegtText(anteil('kein_beleg', { belegtBytes: 1536 }))).toBe('1,5 KB')
  })
})

describe('Monat', () => {
  it('nennt Betrag und Zahl der Belege — oder „kein Beleg"', () => {
    expect(nbsp(monatsBetragText(MONAT, 'November 2026'))).toBe('Server + Datenbank im November 2026, aus 3 Belegen: 128,40 €')
    expect(nbsp(monatsBetragText({ ...MONAT, belege: 1 }, 'November 2026'))).toContain('aus 1 Beleg:')
    expect(monatsBetragText({ ...MONAT, betragEur: null, belege: 0, verteiltEur: null }, 'November 2026')).toBe('Server + Datenbank im November 2026: kein Beleg')
  })
  it('die Kachel sagt, warum nicht verteilt wurde', () => {
    expect(monatsKachel(MONAT).hinweis).toBe('verteilt nach belegtem Platz (3,0 GB in Libraries)')
    expect(monatsKachel({ ...MONAT, betragEur: null, verteiltEur: null }).text).toBe('kein Beleg')
    expect(monatsKachel({ ...MONAT, schnappschuss: null, verteiltEur: null }).hinweis).toMatch(/keinen Schnappschuss/)
    expect(monatsKachel({ ...MONAT, verteiltEur: null }).hinweis).toMatch(/keine Library belegt Platz/)
    const kaputt = MONAT.schnappschuss ? { ...MONAT.schnappschuss, unvollstaendig: true, fehler: [{ name: 'doc_meta__x', grund: 'nicht lesbar' }] } : null
    expect(monatsKachel({ ...MONAT, schnappschuss: kaputt, verteiltEur: null }).hinweis).toMatch(/unvollständig/)
  })
})

describe('gegenprobeText', () => {
  const G: Gegenprobe = { monat: '2026-11', belegeEur: 40, belege: 2, gemessenEur: 30, befragenEur: 12, erstellenEur: 18, gemessenUntergrenze: false, differenzEur: 10, differenzHoechstens: false }
  const HOCHRECHNUNG = 'Hochgerechnete Einträge (≈) zählen auf der gemessenen Seite nicht mit.'
  it('nennt beide Seiten und die Differenz mit Vorzeichen; sagt, dass Hochgerechnetes nicht mitzaehlt', () => {
    const t = gegenprobeText(G, true)
    expect(nbsp(t.belege)).toBe('40,00 € (2 Belege)')
    expect(nbsp(t.gemessen)).toBe('30,00 €')
    expect(nbsp(t.differenz ?? '')).toBe('+10,00 €')
    expect(t.hinweise).toEqual([HOCHRECHNUNG])
    expect(nbsp(gegenprobeText({ ...G, differenzEur: -5 }, true).differenz ?? '')).toBe('-5,00 €')
  })
  it('ohne Beleg, ohne Kurs und mit Luecke: Hinweise statt Zahlen', () => {
    const t = gegenprobeText({ ...G, belegeEur: null, belege: 0, gemessenEur: null, differenzEur: null, gemessenUntergrenze: true }, false)
    expect(t.belege).toBe('kein Beleg')
    expect(t.gemessen).toBe('ohne Betrag')
    expect(t.differenz).toBeNull()
    expect(t.hinweise).toHaveLength(4)
    expect(nbsp(gegenprobeText({ ...G, gemessenUntergrenze: true }, true).gemessen)).toBe('≥ 30,00 €')
  })
  it('gemessen als Untergrenze: die Differenz steht als „höchstens" da, nicht als genaue Zahl', () => {
    const t = gegenprobeText({ ...G, gemessenUntergrenze: true, differenzHoechstens: true }, true)
    expect(nbsp(t.differenz ?? '')).toBe('höchstens +10,00 €')
    expect(nbsp(gegenprobeText({ ...G, differenzEur: -5, gemessenUntergrenze: true, differenzHoechstens: true }, true).differenz ?? '')).toBe('höchstens -5,00 €')
  })
})
