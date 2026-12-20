/**
 * Welle Q1-Sichtbarkeit — Dimension des Suchindex gegen die Library pruefen.
 *
 * Befund 20.12.2026 (Library CPR): Index mit 2048 Dimensionen, Konfiguration
 * 1024. Die Existenzpruefung sah nur den Namen; erst die Frage scheiterte.
 */
import { describe, expect, it, vi } from 'vitest'
import { dimensionDesIndex, pruefeIndexDimension } from '@/lib/repositories/vektor-index-dimension'

/** So liefert listSearchIndexes den Index, den buildVectorSearchIndexDefinition anlegt. */
function knnIndex(dimensions: number, schluessel: 'latestDefinition' | 'definition' = 'latestDefinition') {
  return {
    name: 'vector_search_idx',
    status: 'READY',
    [schluessel]: { mappings: { dynamic: true, fields: { embedding: { type: 'knnVector', dimensions, similarity: 'cosine' }, kind: { type: 'token' } } } },
  }
}

describe('dimensionDesIndex', () => {
  it('liest knnVector aus latestDefinition und definition', () => {
    expect(dimensionDesIndex(knnIndex(2048))).toBe(2048)
    expect(dimensionDesIndex(knnIndex(1024, 'definition'))).toBe(1024)
  })

  it('liest auch einen Index vom Typ vectorSearch', () => {
    const index = { name: 'v', latestDefinition: { fields: [{ type: 'filter', path: 'kind' }, { type: 'vector', path: 'embedding', numDimensions: 1024, similarity: 'cosine' }] } }
    expect(dimensionDesIndex(index)).toBe(1024)
  })

  it('liefert null ohne lesbare Definition', () => {
    expect(dimensionDesIndex({ name: 'vector_search_idx', status: 'READY' })).toBeNull()
    expect(dimensionDesIndex(null)).toBeNull()
    expect(dimensionDesIndex({ latestDefinition: { mappings: { fields: { embedding: { dimensions: '2048' } } } } })).toBeNull()
  })
})

describe('pruefeIndexDimension', () => {
  it('wirft bei Abweichung mit beiden Werten und dem Weg hinaus', () => {
    expect(() => pruefeIndexDimension({ index: knnIndex(2048), erwartet: 1024, collectionName: 'doc_meta__cpr' }))
      .toThrow(/"doc_meta__cpr" hat 2048 Dimensionen, die Library-Konfiguration verlangt 1024.*neu einbetten/)
  })

  it('schweigt bei passender Dimension', () => {
    expect(() => pruefeIndexDimension({ index: knnIndex(1024), erwartet: 1024, collectionName: 'c' })).not.toThrow()
  })

  it('meldet eine nicht lesbare Dimension ausdruecklich, ohne zu werfen', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(() => pruefeIndexDimension({ index: { name: 'vector_search_idx' }, erwartet: 1024, collectionName: 'c' })).not.toThrow()
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/nicht lesbar.*1024/))
    warn.mockRestore()
  })
})
