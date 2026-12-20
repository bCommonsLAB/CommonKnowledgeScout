/**
 * @fileoverview Traeger erkennen: `original_urls` lesen, jede Abweichung als
 * Befund — nichts wird still weggelassen oder umgedeutet.
 */

import { describe, it, expect } from 'vitest'
import { adressKennung, leseTraegerAdressen } from '@/lib/volltext/traeger-adressen'

const A = 'https://example.org/a.pdf'
const B = 'https://example.org/b.pdf'

describe('leseTraegerAdressen', () => {
  it('ohne Feld: kein Traeger, keine Befunde (bestehende Libraries unveraendert)', () => {
    expect(leseTraegerAdressen({ title: 'x', document_url: A })).toEqual({ istTraeger: false, adressen: [], befunde: [] })
  })

  it('liest zwei Adressen in Reihenfolge mit Position und stabiler Kennung', () => {
    const r = leseTraegerAdressen({ original_urls: [A, ` ${B} `] })
    expect(r.istTraeger).toBe(true)
    expect(r.befunde).toEqual([])
    expect(r.adressen.map((a) => [a.url, a.position])).toEqual([[A, 0], [B, 1]])
    expect(r.adressen[0].kennung).toBe(adressKennung(A))
    expect(r.adressen[1].kennung).toBe(adressKennung(B))
    expect(r.adressen[0].kennung).toMatch(/^[0-9a-f]{16}$/)
    expect(r.adressen[0].kennung).not.toBe(r.adressen[1].kennung)
  })

  it('Kennung haengt nur an der Adresse (deterministisch, Leerraum getrimmt)', () => {
    expect(adressKennung(A)).toBe(adressKennung(`  ${A}\n`))
    expect(adressKennung(A)).not.toBe(adressKennung(`${A}?x=1`))
  })

  it('eine einzelne Adresse als Text ist ein Befund, keine Liste', () => {
    const r = leseTraegerAdressen({ original_urls: A })
    expect(r.istTraeger).toBe(true)
    expect(r.adressen).toEqual([])
    expect(r.befunde).toEqual([expect.objectContaining({ grund: 'feld_keine_liste', position: null, wert: A })])
  })

  it('leere Liste: Traeger ohne Adressen und ohne Befund', () => {
    expect(leseTraegerAdressen({ original_urls: [] })).toEqual({ istTraeger: true, adressen: [], befunde: [] })
  })

  it('meldet leere, ungueltige, nicht-HTTP, nicht-Text und doppelte Eintraege mit Position', () => {
    const r = leseTraegerAdressen({ original_urls: [A, '', 'kein link', 'ftp://example.org/x.pdf', 42, A, B] })
    expect(r.adressen.map((a) => a.url)).toEqual([A, B])
    expect(r.adressen.map((a) => a.position)).toEqual([0, 6])
    expect(r.befunde.map((b) => [b.grund, b.position])).toEqual([
      ['leer', 1],
      ['keine_adresse', 2],
      ['kein_http', 3],
      ['kein_text', 4],
      ['doppelt', 5],
    ])
    expect(r.befunde[4].hinweis).toContain('Stelle 0')
  })

  it('kuerzt sehr lange Werte im Befund', () => {
    const lang = `x${'a'.repeat(500)}`
    const r = leseTraegerAdressen({ original_urls: [lang] })
    expect(r.befunde[0].wert.length).toBeLessThanOrEqual(201)
  })
})
