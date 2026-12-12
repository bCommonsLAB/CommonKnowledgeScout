/**
 * Welle J3: Cover aus den Seitenbildern der Quellen-Twins —
 * `src/lib/ingestion/cover-aus-quellen.ts` und die Ordnung aus
 * `quellen-fragmente.ts` (reine Auswahl, ohne Mongo).
 */

import { describe, expect, it } from 'vitest'
import { coverAufloesung, waehleCover } from '@/lib/ingestion/cover-aus-quellen'
import { COVER_KANDIDATEN_SEITE_1 } from '@/lib/ingestion/image-processor'
import { ordneQuellen, type Fragment, type QuellenTwin } from '@/lib/ingestion/quellen-fragmente'

function seiten(variant: 'thumbnail' | 'page-render', n: number, base: string): Fragment[] {
  const prefix = variant === 'thumbnail' ? 'preview' : 'page'
  return Array.from({ length: n }, (_, i) => ({
    name: `${prefix}_${String(i + 1).padStart(3, '0')}.jpeg`,
    url: `${base}/${prefix}_${String(i + 1).padStart(3, '0')}.jpeg`,
    variant, pageNumber: i + 1,
  }))
}

const eigener: QuellenTwin = { sourceId: 'sammel', sourceName: 'Vortrag.md', fragments: [], eigener: true }
const audio: QuellenTwin = { sourceId: 'audio', sourceName: 'Vortrag.mp3', fragments: [], eigener: false }

describe('waehleCover', () => {
  it('nimmt die erste Seite der Folien-PDF (Titelfolie), page-render als Cover, thumbnail als Vorschau', () => {
    const folien: QuellenTwin = {
      sourceId: 'folien', sourceName: 'Folien.pdf', eigener: false,
      fragments: [...seiten('thumbnail', 5, 'https://b/f'), ...seiten('page-render', 5, 'https://b/f')],
    }
    const flyer: QuellenTwin = { sourceId: 'flyer', sourceName: 'Einladung.pdf', eigener: false, fragments: seiten('thumbnail', 1, 'https://b/e') }
    const cover = waehleCover(ordneQuellen(eigener, [audio, flyer, folien]))
    expect(cover).toEqual({
      coverImageUrl: 'https://b/f/page_001.jpeg',
      coverThumbnailUrl: 'https://b/f/preview_001.jpeg',
      quelle: 'slides', sourceId: 'folien', sourceName: 'Folien.pdf', page: 1,
    })
  })

  it('nimmt thumbnail, wenn page-render fehlt', () => {
    const folien: QuellenTwin = { sourceId: 'folien', sourceName: 'Folien.pdf', eigener: false, fragments: seiten('thumbnail', 1, 'https://b/f') }
    const cover = waehleCover(ordneQuellen(eigener, [folien]))
    expect(cover?.coverImageUrl).toBe('https://b/f/preview_001.jpeg')
    expect(cover?.coverThumbnailUrl).toBeUndefined()
    expect(cover?.page).toBe(1)
    expect(cover?.quelle).toBe('slides')
  })

  it('nimmt den Flyer (erste Seite), wenn es keine Folien-PDF gibt', () => {
    const flyer: QuellenTwin = { sourceId: 'flyer', sourceName: 'Flyer Tagung.pdf', eigener: false, fragments: seiten('page-render', 2, 'https://b/e') }
    const cover = waehleCover(ordneQuellen(eigener, [audio, flyer]))
    expect(cover).toMatchObject({ coverImageUrl: 'https://b/e/page_001.jpeg', quelle: 'flyer', page: 1 })
  })

  it('nimmt beim einzelnen PDF die erste Seite des Dokuments selbst (Befund 12.12.: Buch bekam das Lizenz-Logo)', () => {
    const buch: QuellenTwin = {
      sourceId: 'buch', sourceName: 'Die Welt der Commons.pdf', eigener: true,
      fragments: [{ name: 'img-0.jpeg', url: 'https://b/logo.jpeg' }, ...seiten('page-render', 3, 'https://b/b'), ...seiten('thumbnail', 3, 'https://b/b')],
    }
    expect(waehleCover(ordneQuellen(buch, []))).toEqual({
      coverImageUrl: 'https://b/b/page_001.jpeg', coverThumbnailUrl: 'https://b/b/preview_001.jpeg',
      quelle: 'own_pdf', sourceId: 'buch', sourceName: 'Die Welt der Commons.pdf', page: 1,
    })
  })

  it('ein PDF ohne Seitenbilder liefert kein eigenes Cover', () => {
    const buch: QuellenTwin = { sourceId: 'buch', sourceName: 'Text.pdf', eigener: true, fragments: [{ name: 'img-0.jpeg', url: 'https://b/logo.jpeg' }] }
    expect(waehleCover(ordneQuellen(buch, []))).toBeNull()
  })

  it('liefert null ohne PDF mit Seitenbildern und ignoriert eine eigene Sammeldatei (kein PDF)', () => {
    const eigenerMitBildern: QuellenTwin = { ...eigener, fragments: seiten('thumbnail', 3, 'https://b/s') }
    const pdfOhneBilder: QuellenTwin = { sourceId: 'p', sourceName: 'Unterlagen.pdf', eigener: false, fragments: [] }
    expect(waehleCover(ordneQuellen(eigenerMitBildern, [audio, pdfOhneBilder]))).toBeNull()
  })
})

describe('Schalter cover_from_sources', () => {
  it('ist ohne Angabe an, mit false aus, und kennt keinen dritten Wert', async () => {
    const { coverAusQuellenErlaubt } = await import('@/lib/ingestion/cover-aus-quellen')
    expect(coverAusQuellenErlaubt({})).toBe(true)
    expect(coverAusQuellenErlaubt({ cover_from_sources: true })).toBe(true)
    expect(coverAusQuellenErlaubt({ cover_from_sources: false })).toBe(false)
    expect(coverAusQuellenErlaubt({ cover_from_sources: 'false' })).toBe(false)
    expect(() => coverAusQuellenErlaubt({ cover_from_sources: 'nein' })).toThrow('weder true noch false')
  })
})

describe('istCoverAusQuellen', () => {
  it('erkennt ein Seitenbild einer Quelle, nicht ein fremdes oder eigenes Bild', async () => {
    const { istCoverAusQuellen } = await import('@/lib/ingestion/cover-aus-quellen')
    const quellen = [
      { sourceId: 'sammel', sourceName: 'Session.md', fragments: [{ name: 'eigen.jpg', url: 'https://b/eigen.jpg' }], eigener: true },
      { sourceId: 'q1', sourceName: '28 Statement.pdf', fragments: [{ name: 'page_2.jpeg', url: 'https://b/q1/page_2.jpeg', pageNumber: 2 }], eigener: false },
    ]
    expect(istCoverAusQuellen('https://b/q1/page_2.jpeg', quellen)).toBe(true)
    expect(istCoverAusQuellen('https://b/eigen.jpg', quellen)).toBe(false)
    expect(istCoverAusQuellen('https://woanders/cover.png', quellen)).toBe(false)
    expect(istCoverAusQuellen('', quellen)).toBe(false)
  })
})

describe('Cover aus dem Twin-Ordner (Seite 1)', () => {
  it('sucht das Seitenrendering vor der Vorschau', () => {
    const erste = COVER_KANDIDATEN_SEITE_1.findIndex((n) => n.startsWith('page_'))
    const vorschau = COVER_KANDIDATEN_SEITE_1.findIndex((n) => n.startsWith('preview'))
    expect(erste).toBe(0)
    expect(vorschau).toBeGreaterThan(erste)
  })

  it('nennt die Aufloesung am Namen, Unbekanntes als unbekannt', () => {
    expect(coverAufloesung('page_001.png')).toBe('hoch')
    expect(coverAufloesung('preview_001.jpg')).toBe('vorschau')
    expect(coverAufloesung('preview001.jpg')).toBe('vorschau')
    expect(coverAufloesung('umschlag.jpg')).toBe('unbekannt')
  })
})
