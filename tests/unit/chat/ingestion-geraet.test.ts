/**
 * Ingest auf dem Geraet fuer eine Buero-Library (Welle H4b-4, E17 a).
 *
 * Gleicher Ablauf wie `ingestion-freigabe-regression.test.ts`, aber die
 * Library liegt an einer Web-Instanz: Einbettungen gehen mit der
 * Sendefunktion des Geraets (Ticket), Modell und Dimension werden geprueft,
 * Original und PDF-Anhaenge gehen in keine Medienablage (vermerkt im Trace),
 * und ein abgelehntes Meta-Dokument laesst den Ingest laut scheitern.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({
  pdf: vi.fn(), bild: vi.fn(), meta: vi.fn(), trace: vi.fn(), webBild: vi.fn(),
  einbetten: vi.fn(), frage: vi.fn(),
  senden: vi.fn(async () => new Response('{}')),
}))

vi.mock('@/lib/debug/logger', () => ({ FileLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/external-jobs-log-buffer', () => ({ bufferLog: vi.fn() }))
vi.mock('@/lib/external-jobs-repository', () => ({
  ExternalJobsRepository: vi.fn().mockImplementation(() => ({ traceAddEvent: stub.trace, get: vi.fn(async () => null) })),
}))
vi.mock('@/lib/external-jobs/teppich-auffrischung', () => ({ fordereTeppichAuffrischungNachArbeit: vi.fn() }))
vi.mock('@/lib/chat/retriever-context', () => ({
  getRetrieverContext: vi.fn(async () => ({
    ctx: { library: { id: 'buero', config: {} } }, libraryKey: 'buero', ort: { art: 'test' }, facetDefs: [], dimension: 3,
    embeddingConfig: { model: 'voyage-3-large', chunkSize: 1000, chunkOverlap: 200, dimensions: 3 },
  })),
}))
vi.mock('@/lib/chat/rag-embeddings', () => ({ embedDocumentWithSecretary: stub.einbetten, embedQuestionWithSecretary: stub.frage }))
vi.mock('@/lib/external-jobs/ausfuehrungs-ort', () => ({
  ausfuehrungsOrt: async () => ({ art: 'geraet', ort: { adresse: 'https://web.example.org', libraryId: 'buero' } }),
}))
vi.mock('@/lib/external-jobs/transformer-vom-geraet', () => ({ transformerSenderVomGeraet: () => stub.senden }))
vi.mock('@/lib/media/bild-ablage-der-library', () => ({
  bildAblageDerLibrary: async () => ({ art: 'web-instanz', ort: { adresse: 'https://web.example.org', libraryId: 'buero' } }),
  bildAnWebInstanzLaden: stub.webBild,
}))
vi.mock('@/lib/repositories/vector-repo', () => ({
  upsertVectors: vi.fn(), upsertVectorMeta: stub.meta, deleteVectorsByFileId: vi.fn(), ensureFacetIndexes: vi.fn(),
  getMetaByFileId: vi.fn(async () => null),
}))
vi.mock('@/lib/repositories/chunk-publication-status', () => ({
  publicationStatusAus: (d: Record<string, unknown>) => (d?.freigabe === 'intern' ? 'draft' : 'published'),
  setChunkPublicationStatus: vi.fn(async () => 0),
}))
vi.mock('@/lib/repositories/shadow-twin-repo', async (original) => ({
  ...(await original<typeof import('@/lib/repositories/shadow-twin-repo')>()),
  getShadowTwinsBySourceIds: vi.fn(async () => new Map()),
  getShadowTwinBinaryFragments: vi.fn(async () => []),
}))
vi.mock('@/lib/ingestion/image-processor', () => ({
  ImageProcessor: {
    processSlideImages: vi.fn(async (slides: unknown[]) => ({ slides, errors: [] })),
    processMarkdownImages: vi.fn(async (body: string) => ({ markdown: body, imageErrors: [], imageMapping: [] })),
    processCoverImage: vi.fn(async () => undefined),
    ladeCoverAusTwinOrdner: vi.fn(async () => null),
  },
}))
vi.mock('@/lib/ingestion/slide-image-resolver', () => ({
  resolveSlideImagesFromTwinFragments: vi.fn(async (_l: string, _f: string, slides: unknown[]) => ({ slides, resolved: 0, unresolved: [], sources: [] })),
}))
vi.mock('@/lib/ingestion/quellen-fragmente', () => ({ ladeGeordneteQuellen: vi.fn(async () => []) }))
vi.mock('@/lib/library/verzeichnis-nachziehen', () => ({ zieheVerzeichnisNach: vi.fn(async () => ({ nachgezogen: false, grund: 'Test' })) }))
vi.mock('@/lib/media/create-media-store', () => ({ resolveMediaConfig: () => ({ containerName: 'c' }) }))
vi.mock('@/lib/services/azure-storage-service', () => ({
  AzureStorageService: vi.fn().mockImplementation(() => ({
    isConfigured: () => true, containerExists: vi.fn(async () => true), pdfExistsWithScope: vi.fn(async () => false),
    uploadPdfToScope: stub.pdf, uploadImageToScope: stub.bild,
  })),
  calculateImageHash: () => 'hash1',
}))

import { IngestionService } from '@/lib/chat/ingestion-service'
import type { StorageProvider } from '@/lib/storage/types'

const provider = {
  getItemById: vi.fn(async () => ({ id: 'q1', type: 'file', parentId: 'p', metadata: { name: 'Q.pdf', mimeType: 'application/pdf', size: 4 } })),
  getBinary: vi.fn(async () => ({ blob: new Blob(['%PDF']), mimeType: 'application/pdf' })),
  listItemsById: vi.fn(async () => [{ id: 'anhang-1', type: 'file', parentId: 'twin', metadata: { name: 'Flyer.pdf', mimeType: 'application/pdf' } }]),
} as unknown as StorageProvider

const MARKDOWN = `---\ntitle: Vortrag\nsummary: Kurz\nfreigabe: oeffentlich\nattachments_url: '["Flyer.pdf"]'\n---\n\nText des Vortrags.\n`

function einbettung(modell = 'voyage-3-large', vektor = [0, 1, 0]) {
  stub.einbetten.mockResolvedValue({ chunks: [{ text: 'Text', index: 0, embedding: vektor }], dimensions: vektor.length, model: modell })
}

const lauf = () =>
  IngestionService.upsertMarkdown('o@x', 'buero', 'q1', 'Q.pdf', MARKDOWN, undefined, 'job-1', provider, 'twin', 'p')

beforeEach(() => {
  vi.clearAllMocks()
  einbettung()
  stub.frage.mockResolvedValue([1, 0, 0])
  stub.meta.mockResolvedValue(undefined)
})

describe('Ingest auf dem Geraet (H4b-4)', () => {
  it('Einbettungen mit der Sendefunktion des Geraets; Original und Anhang in keine Medienablage, vermerkt', async () => {
    const r = await lauf()
    expect(r.chunksUpserted).toBe(1)
    expect(stub.einbetten.mock.calls[0][2]).toMatchObject({ senden: stub.senden })
    expect(stub.frage.mock.calls[0][3]).toBe(stub.senden)
    expect(stub.pdf).not.toHaveBeenCalled()
    expect(stub.bild).not.toHaveBeenCalled()
    const docMeta = (stub.meta.mock.calls[0][1] as { docMetaJson: Record<string, unknown> }).docMetaJson
    expect(docMeta.url).toBeUndefined()
    expect(docMeta.attachments_url).toEqual(['Flyer.pdf'])
    const vermerk = stub.trace.mock.calls.find((c) => (c[1] as { name: string }).name === 'geraet_medien_nicht_hochgeladen')
    expect((vermerk?.[1] as { attributes: { nichtHochgeladen: string[] } }).attributes.nichtHochgeladen).toEqual(['Flyer.pdf', 'Original-PDF (url)'])
  })

  it('anderes Modell oder falsche Vektorlaenge: laut, nichts in den Index', async () => {
    einbettung('voyage-3')
    await expect(lauf()).rejects.toThrow(/voyage-3“.*voyage-3-large/)
    einbettung('voyage-3-large', [1, 2])
    await expect(lauf()).rejects.toThrow(/Dimension 2/)
    stub.frage.mockResolvedValue([1, 2])
    einbettung()
    await expect(lauf()).rejects.toThrow(/des Dokuments/)
    expect(stub.meta).not.toHaveBeenCalled()
  })

  it('lehnt die Web-Instanz das Meta-Dokument ab, scheitert der Ingest laut', async () => {
    stub.meta.mockRejectedValue(new Error('Interne Datei mit Adresse der Medienablage in url'))
    await expect(lauf()).rejects.toThrow(/Interne Datei mit Adresse/)
  })
})
