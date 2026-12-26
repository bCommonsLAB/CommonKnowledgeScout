/** Der Zugang endet am Library-Ordner: Pruefung von Kennungen und Namen. */
import { describe, expect, it } from 'vitest'
import { grenzStatus, pfadAusKennung, pruefeEintragsname, pruefeRelativenPfad } from '@/lib/storage/library-grenze'

const kennung = (pfad: string) => Buffer.from(pfad).toString('base64')

describe('Namen neuer Eintraege', () => {
  it.each(['Teil..2.pdf', '..Notiz.md', 'Übersicht äöüß.md', '100 % fertig.txt', 'Preis 5%2 Rest.md', 'a:b?.txt', '.legal', '...', '日本語.md', "O'Neil & Söhne #1.md"])(
    'laesst %s zu', (name) => {
      expect(pruefeEintragsname(name, 'test')).toBe(name)
    })

  it.each(['', '  ', '.', '..', '.. ', 'a/b', 'a\\b', '../a', '%2e%2e', '%2E.', 'a%2fb', 'a%5Cb', '%252e%252e%252fb', 'a\0b', 'a%00b', 'a\nb', undefined, 7])(
    'weist %j ab', (name) => {
      expect(() => pruefeEintragsname(name, 'test')).toThrow(/Ungueltiger Name/)
    })
})

describe('Pfad aus einer Kennung', () => {
  it.each(['a.md', 'Teil..2.pdf', 'Übersicht/Größe..neu/..x.md', 'a/b/c/d/e/f/g/h/i/j.md', 'x%2Fy.md', 'a�b.md'])('laesst %s zu', (pfad) => {
    expect(pfadAusKennung(kennung(pfad), 'test')).toBe(pfad)
  })

  it('root ist der Library-Ordner', () => expect(pfadAusKennung('root', 'test')).toBe(''))

  it.each(['..', '../a', 'a/../../b', 'a/./b', '/a', 'a//b', 'a\\..\\..\\b', '%2e%2e/a', 'a/%2e%2e%2f%2e%2e/b', 'a\0b'])('weist %j ab', (pfad) => {
    expect(() => pfadAusKennung(kennung(pfad), 'test')).toThrow()
  })

  it('nennt den abgewiesenen Pfad nicht und traegt einen Status', () => {
    try {
      pruefeRelativenPfad('../geheim/ort', 'test')
      expect.unreachable()
    } catch (error) {
      expect((error as Error).message).not.toContain('geheim')
      expect(grenzStatus(error)).toBe(403)
    }
  })
})
