/**
 * @fileoverview Traeger erkennen: `original_url` mit genau einer Adresse
 * lesen (Konzept v6 §15), jede Abweichung als Befund — nichts wird still
 * ausgewaehlt oder umgedeutet.
 */

import { describe, it, expect } from 'vitest'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { adressKennung, leseTraegerAdresse, leseTraegerAdresseAusMarkdown } from '@/lib/volltext/traeger-adressen'

const A = 'https://example.org/a.pdf'
const B = 'https://example.org/b.pdf'

describe('leseTraegerAdresse', () => {
  it('ohne Feld: kein Traeger, kein Befund (bestehende Libraries unveraendert)', () => {
    expect(leseTraegerAdresse({ title: 'x', document_url: A })).toEqual({ istTraeger: false, adresse: null, befund: null })
  })

  it('liest genau eine Adresse, getrimmt, mit stabiler Kennung', () => {
    const r = leseTraegerAdresse({ original_url: ` ${A} ` })
    expect(r).toEqual({ istTraeger: true, adresse: { url: A, kennung: adressKennung(A) }, befund: null })
    expect(r.adresse?.kennung).toMatch(/^[0-9a-f]{16}$/)
  })

  it('Kennung haengt nur an der Adresse (deterministisch, Leerraum getrimmt)', () => {
    expect(adressKennung(A)).toBe(adressKennung(`  ${A}\n`))
    expect(adressKennung(A)).not.toBe(adressKennung(`${A}?x=1`))
  })

  it('eine Liste ist ein Befund — auch mit nur einem Eintrag, nichts wird ausgewaehlt', () => {
    for (const liste of [[A], [A, B]]) {
      const r = leseTraegerAdresse({ original_url: liste })
      expect(r.istTraeger).toBe(true)
      expect(r.adresse).toBeNull()
      expect(r.befund).toEqual(expect.objectContaining({ grund: 'liste' }))
    }
  })

  it('mehrere Adressen in einem Text sind ein Befund', () => {
    const r = leseTraegerAdresse({ original_url: `${A}, ${B}` })
    expect(r.adresse).toBeNull()
    expect(r.befund?.grund).toBe('mehrere_adressen')
  })

  it('das ueberholte Listenfeld original_urls ist ein Befund, nicht still ignoriert', () => {
    const r = leseTraegerAdresse({ original_urls: [A] })
    expect(r.istTraeger).toBe(true)
    expect(r.befund?.grund).toBe('altes_listenfeld')
  })

  it('original_url geht vor, wenn beide Felder stehen', () => {
    expect(leseTraegerAdresse({ original_url: A, original_urls: [B] }).adresse?.url).toBe(A)
  })

  it.each([
    ['', 'leer'],
    ['   ', 'leer'],
    [null, 'leer'],
    [42, 'kein_text'],
    ['kein link', 'keine_adresse'],
    ['ftp://example.org/x.pdf', 'kein_http'],
  ])('Wert %j ergibt Befund %s', (wert, grund) => {
    const r = leseTraegerAdresse({ original_url: wert })
    expect(r.istTraeger).toBe(true)
    expect(r.adresse).toBeNull()
    expect(r.befund?.grund).toBe(grund)
  })

  it('kuerzt sehr lange Werte im Befund', () => {
    const r = leseTraegerAdresse({ original_url: `x${'a'.repeat(500)}` })
    expect(r.befund?.wert.length).toBeLessThanOrEqual(201)
  })
})

describe('leseTraegerAdresseAusMarkdown (mit dem echten Parser)', () => {
  const lies = (text: string) => leseTraegerAdresseAusMarkdown(text, parseFrontmatter(text).meta)

  it('liest eine Adresse mit Query-Teil', () => {
    expect(lies(`---\ntitle: A\noriginal_url: ${A}?x=1&y=2\n---\nbody`).adresse?.url).toBe(`${A}?x=1&y=2`)
  })

  it('YAML-Blockliste ist ein Befund liste, nicht leer', () => {
    expect(lies(`---\noriginal_url:\n  - ${A}\n  - ${B}\n---\n`).befund?.grund).toBe('liste')
  })

  it('YAML-Flow-Liste ist ein Befund liste, nicht keine_adresse', () => {
    expect(lies(`---\noriginal_url: [${A}]\n---\n`).befund?.grund).toBe('liste')
  })

  it('leerer Wert bleibt leer; Datei ohne Feld ist kein Traeger', () => {
    expect(lies('---\noriginal_url:\ntitle: x\n---\n').befund?.grund).toBe('leer')
    expect(lies('---\ntitle: x\n---\n').istTraeger).toBe(false)
  })
})
