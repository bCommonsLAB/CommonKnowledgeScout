/**
 * Welle Q2: Was Buch- und Sitzungsansicht zum Original und zur Fundstelle zeigen.
 */
import { describe, it, expect, vi } from 'vitest'
import { originalAnzeige, fundstelleBeschriftung, mapToBookDetail } from '@ks/module-explorer'
import { mapToSessionDetail } from '@/lib/mappers/doc-meta-mappers'
import { sessionQuellVerweise } from '@/components/library/session-quell-verweise'

const t = (k: string) => k

describe('originalAnzeige', () => {
  it('ohne Einstellung gilt copy: kein zusaetzlicher Link, wie vor Q2', () => {
    expect(originalAnzeige({ url: 'https://blob.example.org/a.pdf', original_url: 'https://amt.example.org/a.pdf' }))
      .toEqual({ display: 'copy' })
  })

  it('link: Link zum Original aus original_url', () => {
    expect(originalAnzeige({ original_display: 'link', original_url: 'https://amt.example.org/a.pdf' }))
      .toEqual({ display: 'link', originalUrl: 'https://amt.example.org/a.pdf' })
  })

  it('link ohne Adresse und none: kein Link zum Original', () => {
    expect(originalAnzeige({ original_display: 'link' }).originalUrl).toBeUndefined()
    expect(originalAnzeige({ original_display: 'none', original_url: 'https://amt.example.org/a.pdf' }).originalUrl).toBeUndefined()
  })

  it('Fundstelle steht unabhaengig von original_display', () => {
    for (const d of ['link', 'copy', 'none']) {
      const a = originalAnzeige({ original_display: d, source: 'Katalog', source_url: 'https://katalog.example.org/1' })
      expect(a.fundstelleName).toBe('Katalog')
      expect(a.fundstelleUrl).toBe('https://katalog.example.org/1')
    }
  })

  it('keine Adresse ohne http(s)', () => {
    expect(originalAnzeige({ original_display: 'link', original_url: 'dekret.pdf', source_url: 'javascript:alert(1)' }))
      .toEqual({ display: 'link' })
  })

  it('unbekannter Wert wird laut gemeldet und zeigt keinen Link', () => {
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(originalAnzeige({ original_display: 'kopie', original_url: 'https://amt.example.org/a.pdf' })).toEqual({ display: 'none' })
    expect(fehler).toHaveBeenCalledOnce()
    fehler.mockRestore()
  })

  it('Beschriftung der Fundstelle: Name, sonst Host', () => {
    expect(fundstelleBeschriftung({ fundstelleName: 'Katalog', fundstelleUrl: 'https://k.example.org/1' })).toBe('Katalog')
    expect(fundstelleBeschriftung({ fundstelleUrl: 'https://k.example.org/1' })).toBe('k.example.org')
    expect(fundstelleBeschriftung({})).toBeUndefined()
  })
})

describe('Mapper der Detailansichten', () => {
  const docMetaJson = {
    title: 'Dekret',
    original_display: 'link',
    original_url: 'https://amt.example.org/a.pdf',
    source: 'Katalog',
    source_url: 'https://katalog.example.org/1',
  }

  it('Buch: Original und Fundstelle in BookDetailData', () => {
    const b = mapToBookDetail({ docMetaJson })
    expect(b.original_display).toBe('link')
    expect(b.original_url).toBe('https://amt.example.org/a.pdf')
    expect(b.source).toBe('Katalog')
    expect(b.source_url).toBe('https://katalog.example.org/1')
  })

  it('Sitzung: Original und Fundstelle in SessionDetailData', () => {
    const s = mapToSessionDetail({ docMetaJson })
    expect(s.original_url).toBe('https://amt.example.org/a.pdf')
    expect(s.source).toBe('Katalog')
    expect(s.source_url).toBe('https://katalog.example.org/1')
  })
})

describe('sessionQuellVerweise', () => {
  it('Originalseite, Original und Fundstelle, doppelte Adressen einmal', () => {
    const r = sessionQuellVerweise({
      url: 'https://katalog.example.org/1',
      original_url: 'https://amt.example.org/a.pdf',
      source: 'Katalog',
      source_url: 'https://katalog.example.org/1',
    }, t)
    expect(r.verweise).toEqual([
      { name: 'event.originalPage', url: 'https://katalog.example.org/1' },
      { name: 'original.openOriginal', url: 'https://amt.example.org/a.pdf' },
    ])
    expect(r.fundstelleOhneAdresse).toBeUndefined()
  })

  it('Fundstelle ohne Adresse steht als Text', () => {
    const r = sessionQuellVerweise({ source: 'Katalog' }, t)
    expect(r.verweise).toEqual([])
    expect(r.fundstelleOhneAdresse).toBe('original.source: Katalog')
  })

  it('Fundstelle mit Adresse als Verweis', () => {
    const r = sessionQuellVerweise({ source_url: 'https://k.example.org/1' }, t)
    expect(r.verweise).toEqual([{ name: 'original.source: k.example.org', url: 'https://k.example.org/1' }])
  })
})
