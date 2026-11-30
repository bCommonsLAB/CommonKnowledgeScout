/** K5-Nachtrag: Seitenzahl eines PDF aus den Seitenbildern, sonst aus `pages` der Transformation. */
import { describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ zeilen: [] as Array<Record<string, unknown>> }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({
  getShadowTwinCollection: async () => ({ aggregate: () => ({ toArray: async () => h.zeilen }) }),
}))
vi.mock('@/lib/repositories/vector-repo', () => ({ getCollectionOnly: vi.fn() }))

import { twinBestandPipeline, zaehleTwinBestand } from '@/lib/repositories/bestand-zaehlen'

const basis = { sourceName: 'a.pdf', hatTranskript: true, transformationen: 1 }

describe('Seitenzahl am Bestand', () => {
  it('nimmt die Seitenbilder vor dem Feld pages der Transformation', async () => {
    h.zeilen = [
      { ...basis, sourceId: 's1', seiten: 12, seitenTransformation: 14 },
      { ...basis, sourceId: 's2', seiten: null, seitenTransformation: 80 },
      { ...basis, sourceId: 's3', seiten: null, seitenTransformation: null },
    ]
    const zeilen = await zaehleTwinBestand('lib-1')
    expect(zeilen.map((z) => [z.seiten, z.seitenAus])).toEqual([[12, 'seitenbilder'], [80, 'transformation'], [null, null]])
  })

  it('nimmt aus der Transformation nur ganze, positive Zahlen', async () => {
    h.zeilen = [
      { ...basis, sourceId: 's1', seitenTransformation: 0 },
      { ...basis, sourceId: 's2', seitenTransformation: 3.5 },
      { ...basis, sourceId: 's3', seitenTransformation: '80' },
    ]
    const zeilen = await zaehleTwinBestand('lib-1')
    expect(zeilen.every((z) => z.seiten === null && z.seitenAus === null)).toBe(true)
  })

  it('liest pages nur als Zahl aus dem Frontmatter und uebertraegt keinen Text', () => {
    const projekt = JSON.stringify((twinBestandPipeline('lib-1')[1] as { $project: Record<string, unknown> }).$project)
    expect(projekt).toContain('"$isNumber":"$$sprache.v.frontmatter.pages"')
    expect(projekt).not.toContain('markdown')
  })
})
