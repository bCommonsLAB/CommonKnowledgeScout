/** Welle K7: Darstellung der Admin-Sicht „Kosten" — Betrag mit Status, Menge, Preis je Einheit. */
import { describe, expect, it } from 'vitest'
import {
  SCHRITT_NAMEN, befragenText, betragText, datumText, geld, jeEinheitText, mengeText, ohneAngabeText,
} from '@/lib/verbrauch/admin-darstellung'
import { VERBRAUCH_SCHRITTE } from '@/lib/verbrauch/erschliessung-typen'

/** Intl trennt Betrag und Währung mit geschütztem Leerzeichen. */
const glatt = (text: string): string => text.replace(/ /g, ' ')

describe('geld', () => {
  it('zeigt 0 ohne Nachkommastellen und kleine Beträge mit genug Stellen', () => {
    expect(glatt(geld(0, 'EUR'))).toBe('0 €')
    expect(glatt(geld(12.5, 'EUR'))).toBe('12,50 €')
    expect(glatt(geld(0.08, 'EUR'))).toBe('0,080 €')
    expect(glatt(geld(0.000891, 'USD'))).toBe('0,000891 $')
  })
})

describe('betragText', () => {
  it('nennt „noch nichts erfasst" statt 0, wenn kein Status vorliegt', () => {
    expect(betragText({ kostenUsd: null, kostenEur: null, kostenStatus: null })).toEqual({ text: 'noch nichts erfasst', hinweis: null })
  })
  it('zeigt einen bekannten Betrag in Euro ohne Hinweis', () => {
    const b = betragText({ kostenUsd: 2, kostenEur: 1.8, kostenStatus: 'bekannt' })
    expect(glatt(b.text)).toBe('1,80 €')
    expect(b.hinweis).toBeNull()
  })
  it('setzt „≥" vor eine Untergrenze und sagt, warum', () => {
    const b = betragText({ kostenUsd: 2, kostenEur: 1.8, kostenStatus: 'untergrenze' })
    expect(glatt(b.text)).toBe('≥ 1,80 €')
    expect(b.hinweis).toContain('keinen Preis')
  })
  it('zeigt „ohne Preis", nie 0, wenn kein Preis bekannt ist', () => {
    expect(betragText({ kostenUsd: null, kostenEur: null, kostenStatus: 'unbekannt' }).text).toBe('ohne Preis')
  })
  it('zeigt „0 €" mit „kein Modell" für Wege ohne Modell', () => {
    const b = betragText({ kostenUsd: 0, kostenEur: null, kostenStatus: 'kostenlos' })
    expect(glatt(b.text)).toBe('0 €')
    expect(b.hinweis).toBe('kein Modell')
  })
  it('zeigt ohne Kurs den gemessenen Betrag in US-Dollar, keinen Euro-Betrag', () => {
    expect(glatt(betragText({ kostenUsd: 2, kostenEur: null, kostenStatus: 'bekannt' }).text)).toBe('2,00 $')
  })
  it('wirft, wenn ein Status mit Betrag keinen Betrag trägt', () => {
    expect(() => betragText({ kostenUsd: null, kostenEur: null, kostenStatus: 'bekannt' })).toThrow(/ohne Betrag/)
  })
})

describe('mengeText', () => {
  it('nennt die Einheit, die der Schritt hat', () => {
    expect(mengeText({ seiten: 80, sekunden: 0, tokens: 0 })).toBe('80 Seiten')
    expect(mengeText({ seiten: 1, sekunden: 0, tokens: 0 })).toBe('1 Seite')
    expect(mengeText({ seiten: 0, sekunden: 161.4, tokens: 0 })).toBe('161 s')
    expect(mengeText({ seiten: 0, sekunden: 0, tokens: 92160 })).toBe('92.160 Tokens')
  })
  it('verbindet mehrere Einheiten und zeigt ohne Menge einen Strich', () => {
    expect(mengeText({ seiten: 80, sekunden: 0, tokens: 2460 })).toBe('80 Seiten · 2.460 Tokens')
    expect(mengeText({ seiten: 0, sekunden: 0, tokens: 0 })).toBe('–')
  })
})

describe('jeEinheitText', () => {
  const basis = { seiten: 0, sekunden: 0, tokens: 0, kostenUsd: null, kostenEur: null, kostenStatus: 'bekannt' as const }
  it('rechnet je Seite, je Minute und je 1.000 Tokens', () => {
    expect(glatt(jeEinheitText({ ...basis, seiten: 80, kostenUsd: 0.08, kostenEur: 0.08 }))).toBe('0,001 € je Seite')
    expect(glatt(jeEinheitText({ ...basis, sekunden: 120, kostenUsd: 0.02, kostenEur: 0.02 }))).toBe('0,010 € je Minute')
    expect(glatt(jeEinheitText({ ...basis, tokens: 2000, kostenUsd: 0.04, kostenEur: null }))).toBe('0,020 $ je 1.000 Tokens')
  })
  it('zeigt einen Strich bei mehreren Einheiten, ohne Menge, bei Untergrenze und ohne Preis', () => {
    expect(jeEinheitText({ ...basis, seiten: 80, tokens: 100, kostenUsd: 0.08, kostenEur: 0.08 })).toBe('–')
    expect(jeEinheitText({ ...basis, kostenUsd: 0.08, kostenEur: 0.08 })).toBe('–')
    expect(jeEinheitText({ ...basis, seiten: 80, kostenUsd: 0.08, kostenEur: 0.08, kostenStatus: 'untergrenze' })).toBe('–')
    expect(jeEinheitText({ ...basis, tokens: 100, kostenStatus: 'unbekannt' })).toBe('–')
    expect(jeEinheitText({ ...basis, seiten: 3, kostenUsd: 0, kostenStatus: 'kostenlos' })).toBe('–')
  })
})

describe('Texte am Rand', () => {
  it('erwähnt Aufrufe ohne Angabe nur, wenn es welche gibt', () => {
    expect(ohneAngabeText(0)).toBeNull()
    expect(ohneAngabeText(1)).toBe('1 Aufruf ohne Angabe')
    expect(ohneAngabeText(3)).toBe('3 Aufrufe ohne Angabe')
  })
  it('zeigt Fragen als Untergrenze, sobald welche ohne Preis dabei sind', () => {
    expect(befragenText({ fragen: 0, kostenEur: 0, ohnePreis: 0 }).text).toBe('keine Fragen')
    expect(glatt(befragenText({ fragen: 12, kostenEur: 0.5, ohnePreis: 0 }).text)).toBe('0,500 €')
    const u = befragenText({ fragen: 12, kostenEur: 0.5, ohnePreis: 2 })
    expect(glatt(u.text)).toBe('≥ 0,500 €')
    expect(u.hinweis).toBe('12 Fragen, davon 2 ohne Preis')
  })
  it('zeigt ohne Kurs die Zahl der Fragen und keinen Betrag', () => {
    const b = befragenText({ fragen: 12, kostenEur: null, ohnePreis: 0 })
    expect(b.text).toBe('12 Fragen')
    expect(b.hinweis).toContain('kein Kurs')
  })
  it('formatiert das Datum und wirft bei einem ungültigen', () => {
    expect(datumText('2026-11-30T09:01:00.000Z')).toBe('30.11.2026')
    expect(datumText(null)).toBe('–')
    expect(() => datumText('gestern')).toThrow(/Ungültiges Datum/)
  })
  it('hat für jeden Schritt einen deutschen Namen', () => {
    expect(Object.keys(SCHRITT_NAMEN).sort()).toEqual([...VERBRAUCH_SCHRITTE].sort())
    expect(SCHRITT_NAMEN.cover).toBe('Cover-Bild')
  })
})
