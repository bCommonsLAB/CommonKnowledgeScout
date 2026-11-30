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
    expect(nbsp(gesamtBetragText({ kostenUsd: 2, kostenEur: 1.8, kostenStatus: 'bekannt', hochgerechnetUsd: null, hochgerechnetEur: null, gemessenAnteil: 1, gemessenAnteilMindestens: false }).text)).toBe('1,80 €')
  })

  it('zeigt mit Hochrechnung „≈ Summe" und nennt beide Teile und den gemessenen Anteil', () => {
    const t = gesamtBetragText({ kostenUsd: 2, kostenEur: 1.8, kostenStatus: 'untergrenze', hochgerechnetUsd: 6, hochgerechnetEur: 5.4, gemessenAnteil: 0.25, gemessenAnteilMindestens: true })
    expect(nbsp(t.text)).toBe('≈ 7,20 €')
    expect(nbsp(t.hinweis ?? '')).toBe('davon hochgerechnet 5,40 € · gemessen: ≥ 1,80 € (mindestens 25 % des Betrags) · Untergrenze: ein Teil der Aufrufe hat keinen Preis')
  })

  it('rechnet ohne Kurs in US-Dollar und sagt, wenn nichts gemessen ist', () => {
    const t = gesamtBetragText({ kostenUsd: null, kostenEur: null, kostenStatus: null, hochgerechnetUsd: 6, hochgerechnetEur: null, gemessenAnteil: 0, gemessenAnteilMindestens: false })
    expect(nbsp(t.text)).toBe('≈ 6,00 $')
    expect(t.hinweis).toBe('vollständig hochgerechnet, nichts gemessen')
  })

  it('zaehlt einen gemessenen Teil ohne Preis nicht als 0: zeigt die Schaetzung und sagt, was fehlt', () => {
    const t = gesamtBetragText({ kostenUsd: null, kostenEur: null, kostenStatus: 'unbekannt', hochgerechnetUsd: 6, hochgerechnetEur: 5.4, gemessenAnteil: null, gemessenAnteilMindestens: false })
    expect(nbsp(t.text)).toBe('≈ 5,40 €')
    expect(t.hinweis).toContain('der gemessene Teil hat keinen Preis und fehlt im Betrag')
  })

  it('setzt kein ≈ vor einen gemessenen Betrag, wenn die Hochrechnung nur Wege ohne Modell enthaelt (0 USD)', () => {
    const t = gesamtBetragText({ kostenUsd: 2, kostenEur: 1.8, kostenStatus: 'bekannt', hochgerechnetUsd: 0, hochgerechnetEur: 0, gemessenAnteil: 1, gemessenAnteilMindestens: false })
    expect(nbsp(t.text)).toBe('1,80 €')
    expect(t.text).not.toContain('≈')
    expect(t.hinweis).toContain('nur Wege ohne Modell')
    // Auch eine Untergrenze bleibt eine Untergrenze, ohne ≈.
    const u = gesamtBetragText({ kostenUsd: 2, kostenEur: 1.8, kostenStatus: 'untergrenze', hochgerechnetUsd: 0, hochgerechnetEur: 0, gemessenAnteil: 1, gemessenAnteilMindestens: true })
    expect(nbsp(u.text)).toBe('≥ 1,80 €')
    // Ohne Messwerte: 0 €, keine Schaetzung.
    expect(nbsp(gesamtBetragText({ kostenUsd: null, kostenEur: null, kostenStatus: null, hochgerechnetUsd: 0, hochgerechnetEur: 0, gemessenAnteil: null, gemessenAnteilMindestens: false }).text)).toBe('0 €')
  })

  it('zaehlt kostenlos Gemessenes als 0 und nennt es', () => {
    const t = gesamtBetragText({ kostenUsd: 0, kostenEur: 0, kostenStatus: 'kostenlos', hochgerechnetUsd: 6, hochgerechnetEur: 5.4, gemessenAnteil: 0, gemessenAnteilMindestens: false })
    expect(nbsp(t.text)).toBe('≈ 5,40 €')
    expect(nbsp(t.hinweis ?? '')).toContain('gemessen: 0 € (kein Modell)')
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
    // Artefakte: der Nenner sind gelungene Aufrufe, nicht Jobs.
    expect(nbsp(postenText({ ...POSTEN, art: null, einheit: 'artefakte', menge: 12, preisJeEinheitUsd: 0.02, stichprobe: { zeilen: 9, jobs: 4, menge: 9, libraries: 2 } })))
      .toBe('12 Artefakte · 0,020 $ je Artefakt (ein Aufruf) · Stichprobe: 9 Aufrufe in 4 Jobs aus 2 Libraries')
  })

  it('sagt, ob eine Hochrechnung gelaufen ist und von wann', () => {
    expect(anteilText(null)).toBe('–')
    expect(nbsp(anteilText(0.834))).toBe('83 %')
    expect(nbsp(anteilText(0.834, true))).toBe('mindestens 83 %')
    expect(hochrechnungHinweis(null)).toContain('keine Hochrechnung gelaufen')
    expect(hochrechnungHinweis('2026-11-30T12:00:00.000Z')).toContain('Stand 30.11.2026')
  })
})
