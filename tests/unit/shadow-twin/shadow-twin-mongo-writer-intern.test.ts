/**
 * Writer bei freigabe: intern (E16, Welle F2): relative Pfade in den Twin-Ordner,
 * Fragmente mit Datei-Kennung, Stempel `freigabe: intern`; ohne Wert im
 * Auftrag uebernimmt der Writer den Wert des bestehenden Twins.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({
  persistOcrImages: vi.fn(), upsertMarkdown: vi.fn(), freigabeDerQuelle: vi.fn(),
  library: { id: 'lib-1', config: { shadowTwin: { primaryStore: 'mongo', persistToFilesystem: true } } } as unknown,
}))
vi.mock('@/lib/services/library-service', () => ({ LibraryService: { getInstance: () => ({ getLibrary: async () => stub.library }) } }))
vi.mock('@/lib/urheberschaft/bestimmen', () => ({
  urheberDerHandlung: async () => ({ erstelltVon: 'anna@example.org', imNamenVon: null }), urheberDerQuelle: async () => 'bert@example.org',
}))
vi.mock('@/lib/urheberschaft/ereignisse-schreiben', () => ({ meldeAufbereitet: vi.fn() }))
vi.mock('@/lib/shadow-twin/media-persistence-service', () => ({
  persistOcrImages: stub.persistOcrImages,
  freezeMarkdownImageUrls: () => { throw new Error('intern friert nicht ein') },
}))
vi.mock('@/lib/freigabe/freigabe-start', () => ({ freigabeDerQuelle: stub.freigabeDerQuelle }))
// Welle Q2: ohne Einstellung gilt die Vorgabe keep/copy — Verhalten wie vor Q2.
const originale = vi.hoisted(() => ({ storage: 'keep' }))
vi.mock('@/lib/originale/originale-der-quelle', () => ({
  originaleDerQuelle: async () => ({ storage: { wert: originale.storage, herkunft: 'library' }, display: { wert: 'link', herkunft: 'library' } }),
}))
vi.mock('@/lib/shadow-twin/store/shadow-twin-service', () => ({
  ShadowTwinService: class { upsertMarkdown = stub.upsertMarkdown },
}))
vi.mock('@/lib/shadow-twin/shadow-twin-config', () => ({ getShadowTwinConfig: () => ({ primaryStore: 'mongo', persistToFilesystem: true }) }))

import { persistShadowTwinToMongo } from '@/lib/shadow-twin/shadow-twin-mongo-writer'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'

const quelle = { id: 'q1', parentId: 'root', type: 'file', metadata: { name: 'Bericht.pdf', size: 1, modifiedAt: new Date(), mimeType: 'application/pdf' } } as StorageItem
const provider = {} as StorageProvider
const strategy = { mode: 'azure-with-fs-backup', writeToAzure: true, writeToFilesystem: true, rationale: 'test' }

function internesErgebnis(markdown: string) {
  return {
    markdown, imageMetadata: [], imageMapping: [], imageErrors: [], strategy, freigabe: 'intern',
    interneBilder: [{ pfadImText: 'img-0.jpeg', name: 'img-0.jpeg', fileId: 'f-0', mimeType: 'image/jpeg', size: 9 }],
    diagnostics: { hasZip: false, zipArchiveCount: 0, ranDirectUpload: false, ranImageProcessor: false, zipNichtAbgelegt: 0, internOhneOrt: false },
  }
}

const basis = {
  libraryId: 'lib-1', userEmail: 'o@x', sourceItem: quelle, provider, shadowTwinFolderId: 'twin',
  artifactKey: { sourceId: 'q1', kind: 'transcript' as const, targetLanguage: 'de' }, markdown: '![a](img-0.jpeg)',
  generatedBy: 'knowledgescout/pipeline',
}

beforeEach(() => {
  vi.clearAllMocks()
  originale.storage = 'keep'
  stub.persistOcrImages.mockImplementation(async (a: { markdown: string }) => internesErgebnis(a.markdown))
})

describe('persistShadowTwinToMongo bei intern', () => {
  it('Auftrag sagt intern: relative Pfade, fileId-Fragmente, Stempel intern', async () => {
    const r = await persistShadowTwinToMongo({ ...basis, freigabe: 'intern' })
    expect(stub.freigabeDerQuelle).not.toHaveBeenCalled()
    expect(stub.persistOcrImages).toHaveBeenCalledWith(expect.objectContaining({ freigabe: 'intern' }))
    expect(r.markdown).toContain('![a](_Bericht.pdf/img-0.jpeg)')
    expect(r.markdown).toMatch(/^---[\s\S]*freigabe: "intern"[\s\S]*---/)
    expect(r.diagnostics).toMatchObject({ freigabe: 'intern', binaryFragmentsCount: 1 })
    const gespeichert = stub.upsertMarkdown.mock.calls[0][0] as { binaryFragments: Array<Record<string, unknown>>; markdown: string }
    expect(gespeichert.binaryFragments).toEqual([expect.objectContaining({ name: 'img-0.jpeg', fileId: 'f-0', kind: 'image' })])
    expect(gespeichert.binaryFragments[0]).not.toHaveProperty('url')
    expect(gespeichert.markdown).toBe(r.markdown)
  })

  it('ohne Wert im Auftrag: entscheidet mit derselben Regel wie der Start (Wert des bestehenden Twins)', async () => {
    stub.freigabeDerQuelle.mockResolvedValue('intern')
    const r = await persistShadowTwinToMongo({ ...basis })
    expect(stub.freigabeDerQuelle).toHaveBeenCalledWith({ libraryId: 'lib-1', libraryConfig: (stub.library as { config: unknown }).config, sourceId: 'q1' })
    expect(stub.persistOcrImages).toHaveBeenCalledWith(expect.objectContaining({ freigabe: 'intern' }))
    expect(r.markdown).toMatch(/freigabe: "intern"/)
  })

  it('unlesbare Freigabe: der Writer wirft, nichts wird gespeichert', async () => {
    stub.freigabeDerQuelle.mockRejectedValue(new Error('Freigabe widerspruechlich'))
    await expect(persistShadowTwinToMongo({ ...basis })).rejects.toThrow('widerspruechlich')
    expect(stub.persistOcrImages).not.toHaveBeenCalled()
    expect(stub.upsertMarkdown).not.toHaveBeenCalled()
  })
})

describe('persistShadowTwinToMongo bei original_storage process_only (Welle Q2, O-Q2)', () => {
  it('oeffentliche Datei: Bilder nehmen den internen Weg, die Freigabe bleibt oeffentlich', async () => {
    originale.storage = 'process_only'
    const r = await persistShadowTwinToMongo({ ...basis, freigabe: 'oeffentlich' })
    expect(stub.persistOcrImages).toHaveBeenCalledWith(expect.objectContaining({ freigabe: 'intern' }))
    expect(r.markdown).toContain('![a](_Bericht.pdf/img-0.jpeg)')
    expect(r.markdown).toMatch(/freigabe: "oeffentlich"/)
    const gespeichert = stub.upsertMarkdown.mock.calls[0][0] as { binaryFragments: Array<Record<string, unknown>> }
    expect(gespeichert.binaryFragments[0]).not.toHaveProperty('url')
  })
})
