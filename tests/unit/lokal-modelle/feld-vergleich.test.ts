import { describe, expect, it } from 'vitest'
import { jaccard, summiere, vergleicheErgebnis, vergleicheFeld, wortF1 } from '@/lib/lokal-modelle/feld-vergleich'

describe('vergleicheFeld', () => {
  it('ordnet leere Werte ein', () => {
    expect(vergleicheFeld('a', '', null).einordnung).toBe('beide_leer')
    expect(vergleicheFeld('a', '', 'x').einordnung).toBe('fehlt')
    expect(vergleicheFeld('a', 'x', []).einordnung).toBe('zusaetzlich')
  })

  it('vergleicht Listen als Menge, auch wenn die Referenz JSON-Text ist', () => {
    const v = vergleicheFeld('tags', ['Energie', 'Solar'], '["energie","Wind"]')
    expect(v.art).toBe('liste')
    expect(v.naehe).toBeCloseTo(1 / 3)
  })

  it('vergleicht kurze Werte wortgleich nach Normalisierung', () => {
    expect(vergleicheFeld('category', 'Energie.', ' energie').naehe).toBe(1)
    expect(vergleicheFeld('category', 'Mobilität', 'Energie').naehe).toBe(0)
  })

  it('vergleicht lange Texte ueber Wortueberschneidung', () => {
    const ref = 'Die Gemeinde beschliesst ein Photovoltaik-Projekt auf dem Dach der Schule und finanziert es mit Landesmitteln.'
    const v = vergleicheFeld('summary', 'Die Gemeinde baut Photovoltaik auf der Schule, finanziert mit Landesmitteln.', ref)
    expect(v.art).toBe('lang')
    expect(v.naehe).toBeGreaterThan(0.4)
    expect(v.naehe).toBeLessThan(1)
  })
})

describe('summiere', () => {
  it('zaehlt Abdeckung nur ueber Felder, die die Referenz fuellt', () => {
    const v = vergleicheErgebnis(['a', 'b', 'c'], { a: 'x', b: '' }, { a: 'x', b: 'y', c: '' })
    const s = summiere(v)
    expect(s.abdeckung).toBe(0.5)
    expect(s.kurzGleich).toBe(1)
    expect(s.listenNaehe).toBeNull()
  })
})

describe('Hilfsmasse', () => {
  it('jaccard und wortF1 an den Raendern', () => {
    expect(jaccard([], [])).toBe(1)
    expect(wortF1('', 'abc def')).toBe(0)
  })
})
