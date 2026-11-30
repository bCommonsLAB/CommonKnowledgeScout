/** Welle K5: Darstellung der Hochrechnung in der Admin-Sicht — „≈", Anteil, Herkunft. */
import { describe, expect, it } from 'vitest'
import { anteilText, gesamtBetragText, herkunftText, hochrechnungHinweis, postenText } from '@/lib/verbrauch/admin-hochrechnung'
import type { VerbrauchHochrechnung } from '@/lib/verbrauch/hochrechnung-typen'

const nbsp = (s: string) => s.replace(/ /g, ' ')
const POSTEN: VerbrauchHochrechnung = {
  lauf: 'l1', datum: '2026-11-30T12:00:00.000Z', art: 'pdf', einheit: 'seiten', menge: 1200, dokumente: 40, preisJeEinheitUsd: 0.001, kostenUsd: 1.2,
  ohneModell: false, stichprobe: { zeilen: 5, jobs: 5, menge: 286, libraries: 3 },
}

describe('gesamtBetragText', () => {
  it('zeigt ohne Hochrechnung den gemessenen Betrag wie bisher', () => {
    expect(nbsp(gesamtBetragText({ kostenUsd: 2, kostenEur: 1.8, kostenStatus: 'bekannt', hochgerechnetUsd: null, hochgerechnetEur: null, gemessenAnteil: 1 }).text)).toBe('1,80 €')
  })

  it('zeigt mit Hochrechnung „≈ Summe" und nennt beide Teile und den gemessenen Anteil', () => {
    const t = gesamtBetragText({ kostenUsd: 2, kostenEur: 1.8, kostenStatus: 'untergrenze', hochgerechnetUsd: 6, hochgerechnetEur: 5.4, gemessenAnteil: 0.25 })
    expect(nbsp(t.text)).toBe('≈ 7,20 €')
    expect(nbsp(t.hinweis ?? '')).toBe('davon hochgerechnet 5,40 € · gemessen: ≥ 1,80 € (25 % des Betrags) · Untergrenze: ein Teil der Aufrufe hat keinen Preis')
  })

  it('rechnet ohne Kurs in US-Dollar und ohne Messwerte nur mit der Schaetzung', () => {
    const t = gesamtBetragText({ kostenUsd: null, kostenEur: null, kostenStatus: null, hochgerechnetUsd: 6, hochgerechnetEur: null, gemessenAnteil: 0 })
    expect(nbsp(t.text)).toBe('≈ 6,00 $')
    expect(nbsp(t.hinweis ?? '')).toContain('gemessen: noch nichts erfasst (0 % des Betrags)')
  })
})

describe('Herkunft, Posten, Hinweis', () => {
  it('nennt die Herkunft je Schritt', () => {
    expect(herkunftText({ jobs: 3, hochgerechnetUsd: null, hochgerechnetDokumente: 0 })).toBe('gemessen')
    expect(herkunftText({ jobs: 0, hochgerechnetUsd: 1, hochgerechnetDokumente: 40 })).toBe('hochgerechnet')
    expect(herkunftText({ jobs: 3, hochgerechnetUsd: 1, hochgerechnetDokumente: 40 })).toBe('gemessen: 3 von 43 Dokumenten')
  })

  it('nennt Preis je Einheit und Stichprobe eines Postens', () => {
    expect(nbsp(postenText(POSTEN))).toBe('PDF: 1.200 Seiten · 0,001 $ je Seite · Stichprobe: 5 Jobs aus 3 Libraries')
    expect(nbsp(postenText({ ...POSTEN, art: 'aufnahme', einheit: 'sekunden', menge: 7200, preisJeEinheitUsd: 0.000075 }))).toContain('Aufnahmen: 120 Minuten · 0,0045 $ je Minute')
    expect(nbsp(postenText({ ...POSTEN, art: 'office', einheit: 'dokumente', menge: 4, ohneModell: true }))).toBe('Office: 4 Dokumente · kein Modell, 0 $')
  })

  it('sagt, ob eine Hochrechnung gelaufen ist und von wann', () => {
    expect(anteilText(null)).toBe('–')
    expect(nbsp(anteilText(0.834))).toBe('83 %')
    expect(hochrechnungHinweis(null)).toContain('keine Hochrechnung gelaufen')
    expect(hochrechnungHinweis('2026-11-30T12:00:00.000Z')).toContain('Stand 30.11.2026')
  })
})
