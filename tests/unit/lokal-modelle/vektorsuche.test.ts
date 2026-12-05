import { describe, expect, it } from 'vitest'
import { besteTreffer, normalisiereVektor, trefferquote } from '@/lib/lokal-modelle/vektorsuche'

describe('vektorsuche', () => {
  it('ordnet nach Kosinus-Aehnlichkeit', () => {
    const abschnitte = [[1, 0], [0, 1], [1, 1]].map(normalisiereVektor)
    const t = besteTreffer(normalisiereVektor([1, 0.1]), abschnitte, 2)
    expect(t.map((x) => x.index)).toEqual([0, 2])
  })

  it('wirft bei Nullvektor und bei falscher Dimension', () => {
    expect(() => normalisiereVektor([0, 0])).toThrow()
    expect(() => besteTreffer(normalisiereVektor([1, 0]), [normalisiereVektor([1, 0, 0])], 1)).toThrow(/Dimension/)
  })

  it('zaehlt erwartete Dokumente unter den ersten K Abschnitten', () => {
    const rang = ['d1', 'd1', 'd2', 'd3', 'd4']
    expect(trefferquote(rang, ['d2', 'd4'], 3)).toEqual({ k: 3, erwartet: 2, gefunden: 1, quote: 0.5 })
    expect(trefferquote(rang, ['d2', 'd4'], 5).quote).toBe(1)
  })
})
