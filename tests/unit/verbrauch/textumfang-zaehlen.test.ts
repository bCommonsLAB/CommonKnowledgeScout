/** K5-Nachtrag 2.102.0: Textumfang in MongoDB zaehlen — nur Zahlen, kein Text verlaesst die Datenbank. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ twins: [] as Array<Record<string, unknown>>, chunks: [] as Array<Record<string, unknown>>, aggregate: vi.fn() }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({
  getShadowTwinCollection: async () => ({ aggregate: (p: unknown) => { h.aggregate('twins', p); return { toArray: async () => h.twins } } }),
}))
vi.mock('@/lib/repositories/vector-repo', () => ({
  getCollectionOnly: async (name: string) => ({ aggregate: (p: unknown) => { h.aggregate(name, p); return { toArray: async () => h.chunks } } }),
}))

import { indexUmfangPipeline, twinUmfangPipeline, zaehleIndexUmfang, zaehleTwinUmfang } from '@/lib/repositories/textumfang-zaehlen'

beforeEach(() => vi.clearAllMocks())

describe('twinUmfangPipeline', () => {
  it('gibt nur Kennung, Laenge und Modellnamen heraus — das Markdown wird in der Datenbank gemessen, nicht uebertragen', () => {
    const [match, projekt] = twinUmfangPipeline('lib-1', ['s1', 's2']) as [{ $match: unknown }, { $project: Record<string, unknown> }]
    expect(match.$match).toEqual({ libraryId: 'lib-1', sourceId: { $in: ['s1', 's2'] } })
    expect(Object.keys(projekt.$project).sort()).toEqual(['_id', 'modelle', 'sourceId', 'transkriptZeichen'])
    // Markdown kommt nur als Eingabe von $strLenCP (und der Typpruefung davor) vor, nie als eigenes Feld.
    expect(projekt.$project.transkriptZeichen).toEqual({
      $cond: [{ $eq: [{ $type: '$artifacts.transcript.markdown' }, 'string'] }, { $strLenCP: '$artifacts.transcript.markdown' }, null],
    })
    const modelle = JSON.stringify(projekt.$project.modelle)
    expect(modelle).toContain('$$sprache.v.frontmatter.llm_model')
    expect(modelle).not.toContain('markdown')
    expect(twinUmfangPipeline('lib-1', null)[0]).toEqual({ $match: { libraryId: 'lib-1' } })
  })

  it('liest Laenge und Modelle; ein Transkript, das nicht als Text da steht, ist „nicht zaehlbar", nicht 0', async () => {
    h.twins = [
      { sourceId: 's1', transkriptZeichen: 4200, modelle: ['modell-a', null, ' modell-b ', ''] },
      { sourceId: 's2', transkriptZeichen: null, modelle: [] },
      { sourceId: 's3', transkriptZeichen: 0 },
    ]
    const karte = await zaehleTwinUmfang('lib-1', null)
    expect(karte.get('s1')).toEqual({ sourceId: 's1', transkriptZeichen: 4200, modelle: ['modell-a', 'modell-b'] })
    expect(karte.get('s2')).toEqual({ sourceId: 's2', transkriptZeichen: null, modelle: [] })
    expect(karte.get('s3')?.transkriptZeichen).toBeNull()
  })

  it('fragt bei leerer Liste nicht an', async () => {
    expect((await zaehleTwinUmfang('lib-1', [])).size).toBe(0)
    expect((await zaehleIndexUmfang('doc_meta__lib-1', 'lib-1', [])).size).toBe(0)
    expect(h.aggregate).not.toHaveBeenCalled()
  })
})

describe('indexUmfangPipeline', () => {
  it('summiert je Dokument die Zeichen der Chunks: Spanne im eingebetteten Text, sonst Laenge des gespeicherten Textes', () => {
    const [match, gruppe] = indexUmfangPipeline('lib-1', ['f1']) as [{ $match: unknown }, { $group: Record<string, unknown> }]
    expect(match.$match).toEqual({ kind: 'chunk', libraryId: 'lib-1', fileId: { $in: ['f1'] } })
    expect(Object.keys(gruppe.$group).sort()).toEqual(['_id', 'chunks', 'zeichen'])
    const roh = JSON.stringify(gruppe.$group)
    expect(roh).toContain('"$strLenCP":"$text"')
    expect(roh).toContain('"$subtract":["$endChar","$startChar"]')
    // Weder Text noch Vektor werden weitergereicht.
    expect(roh).not.toContain('embedding')
    expect(roh).not.toContain('$push')
    expect(roh).not.toContain('$first')
  })

  it('liefert nur Dokumente mit Zeichen; ohne Chunks fehlt das Dokument (Umfang nicht zaehlbar)', async () => {
    h.chunks = [{ _id: 'f1', zeichen: 91000, chunks: 96 }, { _id: 'f2', zeichen: 0, chunks: 1 }, { _id: null, zeichen: 5 }]
    const karte = await zaehleIndexUmfang('doc_meta__lib-1', 'lib-1', null)
    expect([...karte.entries()]).toEqual([['f1', 91000]])
    expect(h.aggregate).toHaveBeenCalledWith('doc_meta__lib-1', expect.anything())
  })
})
