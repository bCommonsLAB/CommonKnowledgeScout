/**
 * B1 — `publiziereMarkdownQuelle`: Reihenfolge Twin → Ingest, deterministischer
 * Vorlagenname, Warnungen blockieren ohne trotzWarnungen, harte Fehler immer.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  upsertTwin: vi.fn(async () => ({})),
  twinOptions: [] as unknown[],
  ingest: vi.fn(async (..._args: unknown[]) => ({ chunksUpserted: 3, docUpserted: true, index: 'i' })),
  getMeta: vi.fn(),
  deleteVectors: vi.fn(async () => {}),
  buildAppendix: vi.fn(async (): Promise<unknown> => null),
}))

vi.mock('@/lib/shadow-twin/store/shadow-twin-service', () => ({
  ShadowTwinService: class {
    constructor(opts: unknown) { h.twinOptions.push(opts) }
    upsertMarkdown = h.upsertTwin
  },
}))
vi.mock('@/lib/external-jobs/ingest-source-appendix', () => ({ buildSourceAppendix: h.buildAppendix }))
vi.mock('@/lib/chat/ingestion-service', () => ({ IngestionService: { upsertMarkdown: h.ingest } }))
vi.mock('@/lib/repositories/vector-repo', () => ({
  getMetaByFileId: h.getMeta,
  deleteVectorsByFileId: h.deleteVectors,
}))

import { depubliziereQuelle, publiziereMarkdownQuelle, VORLAGE_MARKDOWN, VORLAGE_WEBSITE, vorlageFuer } from '@/lib/mcp/website-publizieren'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'

const LIB = { id: 'lib-1', config: { chat: { vectorStore: { collectionName: 'col' } } } } as unknown as Library
const SOURCE = { itemId: 'src-1', parentId: 'parent-1', name: 'Startseite.md' }
const SEITE = '---\ndetailViewType: "website"\ntitle: "Startseite"\nlanguage: "de"\ntargetLanguage: "de"\n---\n<!-- section layout=text-only -->\n## Hi\n<!-- /section -->'

function providerMit(markdown: string): StorageProvider {
  return {
    getBinary: vi.fn(async () => ({ blob: new Blob([markdown]), mimeType: 'text/markdown' })),
    listItemsById: vi.fn(async () => []),
    createFolder: vi.fn(async (_parent: string, name: string) => ({ id: `ordner:${name}`, type: 'folder', metadata: { name } })),
  } as unknown as StorageProvider
}

beforeEach(() => {
  h.upsertTwin.mockClear()
  h.ingest.mockClear()
  h.twinOptions.length = 0
  h.buildAppendix.mockReset()
  h.buildAppendix.mockResolvedValue(null)
})

describe('publiziereMarkdownQuelle', () => {
  it('registriert die Transformation website-page und ingestiert unveraendert', async () => {
    const zeile = await publiziereMarkdownQuelle({
      library: LIB, userEmail: 'a@b.c', provider: providerMit(SEITE), source: SOURCE, zielsprache: 'de', trotzWarnungen: false,
    })
    expect(h.upsertTwin).toHaveBeenCalledWith({ kind: 'transformation', targetLanguage: 'de', templateName: VORLAGE_WEBSITE, markdown: SEITE, shadowTwinFolderId: 'ordner:_Startseite.md' })
    expect(h.twinOptions[0]).toMatchObject({ sourceId: 'src-1', sourceName: 'Startseite.md', parentId: 'parent-1' })
    expect(h.ingest).toHaveBeenCalledWith('a@b.c', 'lib-1', 'src-1', 'Startseite.md', SEITE, undefined, undefined, expect.anything(), undefined, undefined, undefined)
    expect(h.upsertTwin.mock.invocationCallOrder[0]).toBeLessThan(h.ingest.mock.invocationCallOrder[0])
    expect(zeile).toMatchObject({ fileId: 'src-1', detailViewType: 'website', chunks: 3, warnungen: [] })
    expect(zeile.navigationSlug).toMatch(/^startseite-/)
  })

  it('Warnungen ohne trotzWarnungen: nichts geschrieben, Grund genannt', async () => {
    const md = '---\ntitle: "Notiz"\n---\nText'
    const zeile = await publiziereMarkdownQuelle({
      library: LIB, userEmail: 'a@b.c', provider: providerMit(md), source: { ...SOURCE, name: 'Notiz.md' }, zielsprache: 'de', trotzWarnungen: false,
    })
    expect(zeile.uebersprungen).toMatch(/trotzWarnungen/)
    expect(zeile.warnungen.length).toBeGreaterThan(0)
    expect(h.upsertTwin).not.toHaveBeenCalled()
    expect(h.ingest).not.toHaveBeenCalled()
  })

  it('mit trotzWarnungen wird eine Notiz ohne Typ als markdown-page publiziert', async () => {
    const md = '---\ntitle: "Notiz"\n---\nText'
    const zeile = await publiziereMarkdownQuelle({
      library: LIB, userEmail: 'a@b.c', provider: providerMit(md), source: { ...SOURCE, name: 'Notiz.md' }, zielsprache: 'de', trotzWarnungen: true,
    })
    expect(zeile.fileId).toBe('src-1')
    expect(h.upsertTwin).toHaveBeenCalledWith(expect.objectContaining({ templateName: VORLAGE_MARKDOWN }))
  })

  it('harter Fehler (ungueltiger Marker) wird auch mit trotzWarnungen nicht publiziert', async () => {
    const md = SEITE.replace('layout=text-only', 'layout=kachel')
    const zeile = await publiziereMarkdownQuelle({
      library: LIB, userEmail: 'a@b.c', provider: providerMit(md), source: SOURCE, zielsprache: 'de', trotzWarnungen: true,
    })
    expect(zeile.uebersprungen).toMatch(/^Fehler: Sektions-Marker/)
    expect(h.upsertTwin).not.toHaveBeenCalled()
  })

  it('Nicht-Markdown-Quellen werden mit Verweis auf quelle_erschliessen abgewiesen', async () => {
    await expect(publiziereMarkdownQuelle({
      library: LIB, userEmail: 'a@b.c', provider: providerMit(''), source: { ...SOURCE, name: 'rede.m4a' }, zielsprache: 'de', trotzWarnungen: true,
    })).rejects.toThrow(/quelle_erschliessen/)
  })
})

describe('publiziereMarkdownQuelle: Such-Anhang (Befund B2)', () => {
  const KATALOG = '---\ndetailViewType: "book"\ntitle: "Dekret"\noriginal_url: "https://example.org/dekret.pdf"\nfulltext_status: "done"\n---\nKatalogtext'
  const ANHANG = { markdown: '--- Anhang beginnt hier ---\n\n## Anhang 1: Dekret.md (Transkript)\n\nVolltext', sections: [{ index: 1 }] }

  it('baut den Anhang auf demselben Weg wie phase-ingest und gibt ihn an den Ingest', async () => {
    h.buildAppendix.mockResolvedValue(ANHANG)
    const zeile = await publiziereMarkdownQuelle({
      library: LIB, userEmail: 'a@b.c', provider: providerMit(KATALOG), source: { ...SOURCE, name: 'Dekret.md' }, zielsprache: 'de', trotzWarnungen: true,
    })
    expect(h.buildAppendix).toHaveBeenCalledWith(expect.objectContaining({
      libraryId: 'lib-1', sourceId: 'src-1', sourceName: 'Dekret.md', parentId: 'parent-1', targetLanguage: 'de',
      ingestedIsTransformation: false,
      meta: expect.objectContaining({ original_url: 'https://example.org/dekret.pdf' }),
    }))
    expect(h.ingest.mock.calls[0]?.[10]).toBe(ANHANG)
    expect(zeile.anhangKapitel).toBe(1)
  })

  it('Library-Schalter ingestSourceAppendix: false — kein Anhang, kein Aufbau', async () => {
    const lib = { ...LIB, config: { ...LIB.config, ingestSourceAppendix: false } } as unknown as Library
    const zeile = await publiziereMarkdownQuelle({
      library: lib, userEmail: 'a@b.c', provider: providerMit(KATALOG), source: { ...SOURCE, name: 'Dekret.md' }, zielsprache: 'de', trotzWarnungen: true,
    })
    expect(h.buildAppendix).not.toHaveBeenCalled()
    expect(h.ingest.mock.calls[0]?.[10]).toBeUndefined()
    expect(zeile.anhangKapitel).toBe(0)
  })
})

describe('vorlageFuer', () => {
  it('ist deterministisch je Typ', () => {
    expect(vorlageFuer('website')).toBe('website-page')
    expect(vorlageFuer('book')).toBe('markdown-page')
    expect(vorlageFuer(null)).toBe('markdown-page')
  })
})

describe('depubliziereQuelle', () => {
  it('loescht nur, wenn ein Meta-Dokument existiert, und sagt es', async () => {
    h.getMeta.mockResolvedValueOnce(null)
    expect(await depubliziereQuelle({ userEmail: 'anna@example.org', library: LIB, fileId: 'f' })).toEqual({ fileId: 'f', warPubliziert: false })
    expect(h.deleteVectors).not.toHaveBeenCalled()
    h.getMeta.mockResolvedValueOnce({ fileId: 'f' })
    expect(await depubliziereQuelle({ userEmail: 'anna@example.org', library: LIB, fileId: 'f' })).toEqual({ fileId: 'f', warPubliziert: true })
    expect(h.deleteVectors).toHaveBeenCalledWith({ libraryId: 'lib-1', sammlung: 'col' }, 'f')
  })
})
