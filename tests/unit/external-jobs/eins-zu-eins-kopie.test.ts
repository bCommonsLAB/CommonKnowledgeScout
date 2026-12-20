/**
 * @fileoverview Befund B1 (20.12.2026): Eine 1:1-Kopie (`markdown-page`,
 * `website-page`) wird vor dem Ingest mit der Datei abgeglichen.
 *
 * Prueffall aus der Q1-Abnahme: Katalogseite vor Q1 publiziert (Kopie ohne
 * `original_url`), danach bekam die Datei `original_url` und ein Transkript am
 * Twin. `index_aktualisieren` ingestierte die alte Kopie — ohne `original_url`
 * baute der Anhang nichts, der Volltext kam nicht in die Suche.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  getMarkdown: vi.fn(),
  upsertMarkdown: vi.fn(async () => ({})),
  getLibrary: vi.fn(async () => ({ id: 'lib-1' })),
}))

vi.mock('@/lib/debug/logger', () => ({
  FileLogger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
  UILogger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))
vi.mock('@/lib/services/library-service', () => ({
  LibraryService: { getInstance: () => ({ getLibrary: mocks.getLibrary }) },
}))
vi.mock('@/lib/shadow-twin/store/shadow-twin-service', () => ({
  ShadowTwinService: class { getMarkdown = mocks.getMarkdown; upsertMarkdown = mocks.upsertMarkdown },
}))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({
  toArtifactKey: (key: unknown) => key,
  // Transkript des Originals am Twin der Katalogseite (aus volltext_erschliessen).
  getShadowTwinArtifact: vi.fn(async (args: { artifactKey: { kind: string } }) =>
    args.artifactKey.kind === 'transcript' ? { markdown: 'Art. 8 Abs. 1 Buchst. a: bis 1 MW' } : null),
}))
vi.mock('@/lib/shadow-twin/artifact-resolver', () => ({ resolveArtifact: vi.fn(async () => null) }))
vi.mock('@/lib/shadow-twin/shadow-twin-config', () => ({ getShadowTwinConfig: () => ({}) }))

import { loadShadowTwinMarkdown } from '@/lib/external-jobs/phase-shadow-twin-loader'
import { istEinsZuEinsKopie } from '@/lib/external-jobs/eins-zu-eins-kopie'
import { baueIngestAnhang } from '@/lib/external-jobs/ingest-anhang'
import type { RequestContext } from '@/types/external-jobs'
import type { StorageProvider } from '@/lib/storage/types'

const ALTE_KOPIE = '---\ndetailViewType: "book"\ntitle: "Dekret 199/2021"\n---\nKatalogtext'
const DATEI_NEU = '---\ndetailViewType: "book"\ntitle: "Dekret 199/2021"\noriginal_url: "https://example.org/dekret.pdf"\nfulltext_status: "done"\n---\nKatalogtext'

function ctx(template: string, name = 'Dekret 199-2021.md'): RequestContext {
  return {
    jobId: 'job-b1',
    job: {
      jobId: 'job-b1', libraryId: 'lib-1', userEmail: 'u@example.org', job_type: 'text',
      correlation: { jobId: 'job-b1', libraryId: 'lib-1', source: { name, itemId: 'src-1', parentId: 'p', mediaType: 'markdown' }, options: { targetLanguage: 'de' } },
      parameters: { template },
    },
    body: {}, callbackToken: undefined, internalBypass: true,
  } as unknown as RequestContext
}

function providerMit(datei: string): StorageProvider {
  return {
    getBinary: vi.fn(async () => ({ blob: new Blob([datei]), mimeType: 'text/markdown' })),
    listItemsById: vi.fn(async () => []),
    createFolder: vi.fn(async (_parent: string, name: string) => ({ id: `ordner:${name}`, type: 'folder', metadata: { name } })),
  } as unknown as StorageProvider
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getMarkdown.mockImplementation(async () => ({ id: 'mongo-kopie', name: 'kopie.md', markdown: ALTE_KOPIE }))
})

describe('istEinsZuEinsKopie', () => {
  it('kennt genau die beiden Kopie-Vorlagen', () => {
    expect(istEinsZuEinsKopie('markdown-page')).toBe(true)
    expect(istEinsZuEinsKopie('website-page')).toBe(true)
    expect(istEinsZuEinsKopie('policy-cpr-en')).toBe(false)
    expect(istEinsZuEinsKopie(undefined)).toBe(false)
  })
})

describe('Loader Prio 0: 1:1-Kopie gegen die Datei', () => {
  it('Datei geaendert: Kopie wird erneuert, Ingest bekommt die neuen Felder', async () => {
    const provider = providerMit(DATEI_NEU)
    const r = await loadShadowTwinMarkdown(ctx('markdown-page'), provider, 'forIngestOrPassthrough')
    expect(r?.markdown).toBe(DATEI_NEU)
    expect(r?.meta).toMatchObject({ original_url: 'https://example.org/dekret.pdf', fulltext_status: 'done' })
    expect(mocks.upsertMarkdown).toHaveBeenCalledWith({
      kind: 'transformation', targetLanguage: 'de', templateName: 'markdown-page',
      markdown: DATEI_NEU, shadowTwinFolderId: 'ordner:_Dekret 199-2021.md',
    })
  })

  it('Datei unveraendert: nichts geschrieben', async () => {
    const r = await loadShadowTwinMarkdown(ctx('markdown-page'), providerMit(ALTE_KOPIE), 'forIngestOrPassthrough')
    expect(r?.markdown).toBe(ALTE_KOPIE)
    expect(mocks.upsertMarkdown).not.toHaveBeenCalled()
  })

  it('Transformation mit echter Vorlage bleibt unberuehrt (Datei wird nicht gelesen)', async () => {
    const provider = providerMit(DATEI_NEU)
    const r = await loadShadowTwinMarkdown(ctx('policy-cpr-en'), provider, 'forIngestOrPassthrough')
    expect(r?.markdown).toBe(ALTE_KOPIE)
    expect(provider.getBinary).not.toHaveBeenCalled()
    expect(mocks.upsertMarkdown).not.toHaveBeenCalled()
  })

  it('ungueltiges Frontmatter der Datei: laut, kein Weiter mit der alten Kopie', async () => {
    const kaputt = '---\ntitle: "Dekret"\ntags: ["a", b]\n---\nText'
    await expect(loadShadowTwinMarkdown(ctx('markdown-page'), providerMit(kaputt), 'forIngestOrPassthrough'))
      .rejects.toThrow(/nicht erneuerbar/)
    expect(mocks.upsertMarkdown).not.toHaveBeenCalled()
  })

  it('leere Datei: laut', async () => {
    await expect(loadShadowTwinMarkdown(ctx('website-page'), providerMit('   '), 'forIngestOrPassthrough'))
      .rejects.toThrow(/Datei ist leer/)
  })
})

describe('Prueffall Q1-Abnahme: index_aktualisieren ohne Neu-Publizieren', () => {
  it('nachtraeglich gesetztes original_url + Transkript am Twin → Volltext im Anhang', async () => {
    const provider = providerMit(DATEI_NEU)
    const geladen = await loadShadowTwinMarkdown(ctx('markdown-page'), provider, 'forIngestOrPassthrough')
    const { anhang, entscheidung } = await baueIngestAnhang({
      parameters: undefined, library: { config: undefined } as never, libraryId: 'lib-1', sourceId: 'src-1',
      sourceName: 'Dekret 199-2021.md', parentId: 'p', targetLanguage: 'de', provider, meta: geladen?.meta ?? {},
    })
    expect(entscheidung).toEqual({ anhang: true, quelle: 'standard' })
    expect(anhang?.sections).toHaveLength(1)
    expect(anhang?.markdown).toContain('bis 1 MW')
  })

  it('Gegenprobe: mit der alten Kopie gaebe es keinen Anhang (so entstand B1)', async () => {
    const provider = providerMit(ALTE_KOPIE)
    const geladen = await loadShadowTwinMarkdown(ctx('markdown-page'), provider, 'forIngestOrPassthrough')
    const { anhang } = await baueIngestAnhang({
      parameters: undefined, library: { config: undefined } as never, libraryId: 'lib-1', sourceId: 'src-1',
      sourceName: 'Dekret 199-2021.md', parentId: 'p', targetLanguage: 'de', provider, meta: geladen?.meta ?? {},
    })
    expect(anhang).toBeNull()
  })
})
