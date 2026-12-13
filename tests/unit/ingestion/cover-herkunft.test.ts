/**
 * Herkunft des Covers im Meta-Dokument: gerechnete Covers traegt die
 * Template-Phase nicht weiter, erzeugte und gesetzte schon.
 */
import { describe, expect, it } from 'vitest'
import { frontmatterDateiHerkunft, istGerechnetesCover } from '@/lib/ingestion/cover-herkunft'

describe('istGerechnetesCover', () => {
  it('erkennt die Herkuenfte, die der Ingest selbst rechnet', () => {
    for (const q of ['own_pdf', 'slides', 'flyer', 'own_fragment', 'media_files', 'frontmatter_datei']) {
      expect(istGerechnetesCover({ cover_source: q })).toBe(true)
    }
  })

  it('laesst Frontmatter-Covers und aeltere Dokumente ohne Herkunft stehen', () => {
    expect(istGerechnetesCover({ cover_source: 'frontmatter' })).toBe(false)
    expect(istGerechnetesCover({ coverImageUrl: 'https://x/c.jpg' })).toBe(false)
    expect(istGerechnetesCover(null)).toBe(false)
  })
})

describe('frontmatterDateiHerkunft', () => {
  it('nennt Datei, Aufloesung und bei Seitenbildern die Seite', () => {
    expect(frontmatterDateiHerkunft('q1', 'preview_001.jpg')).toEqual({ source: 'frontmatter_datei', sourceId: 'q1', datei: 'preview_001.jpg', aufloesung: 'vorschau', page: 1 })
    expect(frontmatterDateiHerkunft('q1', 'page_012.png')).toMatchObject({ aufloesung: 'hoch', page: 12 })
  })

  it('nennt bei einem Bild aus dem Text keine Seite', () => {
    expect(frontmatterDateiHerkunft('q1', 'img-0.jpeg')).toEqual({ source: 'frontmatter_datei', sourceId: 'q1', datei: 'img-0.jpeg', aufloesung: 'unbekannt' })
  })
})
