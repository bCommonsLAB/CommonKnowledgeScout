/**
 * Medien-Verweise erkennen und umschreiben (ADR 0015, Stufe 2, Entscheid C1).
 */
import { describe, expect, it } from 'vitest'
import { ablageFuer, findeMedienVerweise, istEigeneLibrary, schreibeAdressenUm, zeichenketten } from '@/lib/library/medien/adressen'

const AZURE = 'https://konto.blob.core.windows.net/knowledgescout'

describe('findeMedienVerweise', () => {
  it('findet Website-Bilder und Bilder mit Bereich, Azure und lokal, je Adresse einmal', () => {
    const text = [
      `hero_image: ${AZURE}/lib-a/website/images/titel.jpg`,
      `![Bild](${AZURE}/lib-a/website/images/titel.jpg)`,
      `coverImageUrl: "${AZURE}/lib-a/books/mein-buch/abc123.png"`,
      '<img src="/api/media/lib-a/sessions/talk/f%C3%BCnf.webp">',
      'https://example.org/website/images/x.png', // kein Library-Teil davor: kein Treffer dieser Anwendung
    ].join('\n')
    expect(findeMedienVerweise(text).map((v) => [v.libraryTeil, v.pfad])).toEqual([
      ['lib-a', 'website/images/titel.jpg'],
      ['lib-a', 'books/mein-buch/abc123.png'],
      ['lib-a', 'sessions/talk/fünf.webp'],
    ])
  })

  it('ignoriert Pfade mit .. und Adressen ohne Datei', () => {
    expect(findeMedienVerweise(`${AZURE}/lib-a/website/images/../geheim.png ${AZURE}/lib-a/books/x`)).toEqual([])
  })

  it('erkennt die eigene Library auch in bereinigter Form', () => {
    const [v] = findeMedienVerweise(`${AZURE}/lib-a/books/o/h.png`)
    expect(istEigeneLibrary(v, 'Lib_A')).toBe(true)
    expect(istEigeneLibrary(v, 'lib-b')).toBe(false)
  })
})

describe('schreibeAdressenUm', () => {
  it('ersetzt in allen Zeichenketten und zaehlt', () => {
    const wert = { publicPublishing: { logoUrl: `${AZURE}/alt/website/images/logo.png`, liste: [`x ${AZURE}/alt/books/o/h.png y`] }, zahl: 3 }
    const neu = schreibeAdressenUm(wert, (v) => (v.pfad.startsWith('website') ? `/neu/${v.pfad}` : null))
    expect(neu.ersetzt).toBe(1)
    expect(neu.wert).toEqual({ publicPublishing: { logoUrl: '/neu/website/images/logo.png', liste: [`x ${AZURE}/alt/books/o/h.png y`] }, zahl: 3 })
    expect(wert.publicPublishing.logoUrl).toContain('/alt/') // Eingabe bleibt unveraendert
  })

  it('zeichenketten und ablageFuer', () => {
    expect(zeichenketten({ a: ['x', { b: 'y' }], c: 1 })).toEqual(['x', 'y'])
    expect(ablageFuer('website/images/a.png')).toBe('website')
    expect(ablageFuer('books/o/a.png')).toBe('medien')
  })
})
