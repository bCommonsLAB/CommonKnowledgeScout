/**
 * Herkunft des Covers im Meta-Dokument: gerechnete Covers traegt die
 * Template-Phase nicht weiter, erzeugte und gesetzte schon.
 */
import { describe, expect, it } from 'vitest'
import { istGerechnetesCover } from '@/lib/ingestion/cover-herkunft'

describe('istGerechnetesCover', () => {
  it('erkennt die Herkuenfte, die der Ingest selbst rechnet', () => {
    for (const q of ['own_pdf', 'slides', 'flyer', 'own_fragment', 'media_files']) {
      expect(istGerechnetesCover({ cover_source: q })).toBe(true)
    }
  })

  it('laesst Frontmatter-Covers und aeltere Dokumente ohne Herkunft stehen', () => {
    expect(istGerechnetesCover({ cover_source: 'frontmatter' })).toBe(false)
    expect(istGerechnetesCover({ coverImageUrl: 'https://x/c.jpg' })).toBe(false)
    expect(istGerechnetesCover(null)).toBe(false)
  })
})
