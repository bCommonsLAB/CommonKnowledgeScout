/**
 * Publizieren einer internen Datei (E16, Welle F3): Adressen frueherer Laeufe
 * raus, Namen freigegebener Bilder durch ihre Adresse ersetzen, sonst nichts.
 */
import { describe, expect, it } from 'vitest'
import { bildnamenDerLesersicht, entferneAdressen, ersetzeFreigegebeneBilder } from '@/lib/freigabe/interne-veroeffentlichung'

const URL = 'https://blob/lib/books/q1/abc.jpeg'

describe('bildnamenDerLesersicht', () => {
  it('sammelt Namen aus Medienfeldern, Folien und Text, keine Adressen', () => {
    const namen = bildnamenDerLesersicht(
      { coverImageUrl: 'cover.jpeg', galleryImageUrls: ['g1.png', URL], slides: [{ image_url: 'page_001.jpeg' }] },
      '![a](_Q.pdf/img-0.jpeg) <img src="img-1.jpeg"> ![b](https://x/y.png)',
    )
    expect(namen.sort()).toEqual(['cover.jpeg', 'g1.png', 'img-0.jpeg', 'img-1.jpeg', 'page_001.jpeg'])
  })
})

describe('entferneAdressen', () => {
  it('entfernt Original, Anhaenge, Vorschaubild und Bild-Adressen; Namen bleiben', () => {
    const { docMeta, felder } = entferneAdressen({
      url: 'https://blob/q.pdf', attachments_url: ['https://blob/a.pdf'], coverThumbnailUrl: 'https://blob/t.webp',
      coverImageUrl: 'cover.jpeg', galleryImageUrls: [URL], slides: [{ image_url: URL, title: 'F1' }, { image_url: 'p2.jpeg' }], title: 'T',
    })
    expect(felder.sort()).toEqual(['attachments_url', 'coverThumbnailUrl', 'galleryImageUrls', 'slides.image_url', 'url'])
    expect(docMeta).toEqual({ coverImageUrl: 'cover.jpeg', slides: [{ title: 'F1' }, { image_url: 'p2.jpeg' }], title: 'T' })
  })

  it('ohne Adressen: nichts zu tun', () => {
    expect(entferneAdressen({ coverImageUrl: 'c.jpeg' }).felder).toEqual([])
  })
})

describe('ersetzeFreigegebeneBilder', () => {
  it('ersetzt nur Namen mit Adresse, in Feldern, Folien und Text', () => {
    const adressen = new Map([['cover.jpeg', URL], ['img-0.jpeg', 'https://blob/i0.jpeg']])
    const r = ersetzeFreigegebeneBilder(
      { coverImageUrl: '_Q.pdf/cover.jpeg', speakers_image_url: ['s.jpeg'], slides: [{ image_url: 'cover.jpeg' }] },
      '![a](_Q.pdf/img-0.jpeg) ![b](img-1.jpeg)',
      adressen,
    )
    expect(r.docMeta).toEqual({ coverImageUrl: URL, speakers_image_url: ['s.jpeg'], slides: [{ image_url: URL }] })
    expect(r.markdown).toBe('![a](https://blob/i0.jpeg) ![b](img-1.jpeg)')
    expect(r.ersetzt).toBe(3)
  })
})

describe('entferneAdressen: Link zum Original und zur Fundstelle (Welle Q2, O-Q6)', () => {
  it('entfernt original_url und source_url bei intern, auch fremde Adressen; source bleibt', () => {
    const r = entferneAdressen({
      original_url: 'https://example.org/dekret.pdf', source_url: 'https://katalog.example.org/eintrag/1', source: 'Katalog',
    })
    expect(r.docMeta).toEqual({ source: 'Katalog' })
    expect(r.felder).toEqual(['original_url', 'source_url'])
  })
})
