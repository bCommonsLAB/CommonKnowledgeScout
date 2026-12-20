/**
 * Online-Verhalten unverändert (E16, Welle F3, Owner 08.12.2026).
 *
 * Eine Datei mit `freigabe: oeffentlich` und eine OHNE das Feld (Bestand)
 * durchlaufen den Ingest (Phase 3: Ingestion & Publizieren) mit denselben
 * Uploads in die Medienablage — Folienbilder, Cover, Textbilder, Original-PDF —
 * und derselben Lesersicht mit denselben öffentlichen Adressen wie vor F3.
 * Gegenprobe: eine interne Datei lädt nichts davon hoch.
 *
 * Die Upload-Helfer (ImageProcessor, Medienablage) sind gemockt; geprüft wird,
 * dass `upsertMarkdown` sie bei „öffentlich" und ohne Feld unverändert ruft.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({
  twins: vi.fn(),
  slides: vi.fn(),
  markdownBilder: vi.fn(),
  cover: vi.fn(),
  pdf: vi.fn(),
  bild: vi.fn(),
  meta: vi.fn(),
}))

vi.mock('@/lib/debug/logger', () => ({ FileLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/external-jobs-log-buffer', () => ({ bufferLog: vi.fn() }))
vi.mock('@/lib/external-jobs-repository', () => ({
  ExternalJobsRepository: vi.fn().mockImplementation(() => ({ traceAddEvent: vi.fn(), get: vi.fn(async () => null) })),
}))
vi.mock('@/lib/external-jobs/teppich-auffrischung', () => ({ fordereTeppichAuffrischungNachArbeit: vi.fn() }))
vi.mock('@/lib/chat/retriever-context', () => ({
  getRetrieverContext: vi.fn(async () => ({
    ctx: { library: { id: 'lib', config: {} } }, libraryKey: 'lib', ort: { art: 'test' }, facetDefs: [], dimension: 3,
  })),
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
  getShadowTwinsBySourceIds: stub.twins,
  getShadowTwinBinaryFragments: vi.fn(async () => []),
}))
vi.mock('@/lib/ingestion/image-processor', () => ({
  ImageProcessor: {
    processSlideImages: stub.slides,
    processMarkdownImages: stub.markdownBilder,
    processCoverImage: stub.cover,
    // Seite 1 aus dem Twin-Ordner: derselbe Upload-Zaehler wie processCoverImage
    ladeCoverAusTwinOrdner: async (...args: unknown[]) => {
      const url = await stub.cover(...args)
      return typeof url === 'string' ? { url, name: 'preview_001.jpg' } : null
    },
  },
}))
vi.mock('@/lib/ingestion/slide-image-resolver', () => ({
  resolveSlideImagesFromTwinFragments: vi.fn(async (_l: string, _f: string, slides: unknown[]) => ({ slides, resolved: 0, unresolved: [], sources: [] })),
}))
vi.mock('@/lib/ingestion/quellen-fragmente', () => ({ ladeGeordneteQuellen: vi.fn(async () => []) }))
vi.mock('@/lib/library/verzeichnis-nachziehen', () => ({ zieheVerzeichnisNach: vi.fn(async () => undefined) }))
vi.mock('@/lib/media/create-media-store', () => ({ resolveMediaConfig: () => ({ containerName: 'c' }) }))
vi.mock('@/lib/services/azure-storage-service', () => ({
  AzureStorageService: vi.fn().mockImplementation(() => ({
    isConfigured: () => true,
    containerExists: vi.fn(async () => true),
    pdfExistsWithScope: vi.fn(async () => false),
    uploadPdfToScope: stub.pdf,
    uploadImageToScope: stub.bild,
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

const vorberechnet = { chunks: [{ text: 'Text', embedding: [0, 1, 0] }], dimension: 3, modell: 'm', herkunft: 'test', dokumentVektor: null, kapitel: [] }

interface Zusatz { attachmentsOrder?: string; anhaenge?: string }

function markdown(freigabe?: string, zusatz: Zusatz = {}): string {
  const feld = freigabe === undefined ? '' : `freigabe: ${freigabe}\n`
  const reihenfolge = zusatz.attachmentsOrder === undefined ? '' : `attachments_order: ${zusatz.attachmentsOrder}\n`
  return `---\ntitle: Vortrag\nsummary: Kurz\n${feld}${reihenfolge}coverImageUrl: cover.jpeg\nattachments_url: '${zusatz.anhaenge ?? '["Flyer.pdf"]'}'\nslides: '[{"title":"F1","image_url":"page_001.jpeg"}]'\n---\n\nText ![Abb](img-0.jpeg)\n`
}

async function lauf(freigabe?: string, zusatz: Zusatz = {}) {
  vi.clearAllMocks()
  stub.twins.mockResolvedValue(new Map())
  stub.slides.mockImplementation(async (slides: Array<Record<string, unknown>>) => ({
    slides: slides.map((s) => ({ ...s, image_url: `https://blob/lib/sessions/q1/${String(s.image_url)}` })), errors: [],
  }))
  stub.markdownBilder.mockImplementation(async (body: string) => ({
    markdown: body.replace('img-0.jpeg', 'https://blob/lib/books/q1/img-0.jpeg'), imageErrors: [], imageMapping: [],
  }))
  stub.cover.mockResolvedValue('https://blob/lib/books/q1/cover.jpeg')
  stub.pdf.mockImplementation(async (_c: string, _l: string, _s: string, _o: string, name: string) => `https://blob/lib/books/q1/${name}`)
  await IngestionService.upsertMarkdown('o@x', 'lib', 'q1', 'Q.pdf', markdown(freigabe, zusatz), undefined, undefined, provider, 'twin', 'p', undefined, vorberechnet as never)
  const metaDoc = (stub.meta.mock.calls.at(-1)?.[1] ?? {}) as { docMetaJson?: Record<string, unknown> }
  const docMeta = metaDoc.docMetaJson ?? {}
  return {
    uploads: {
      slides: stub.slides.mock.calls.length,
      markdownBilder: stub.markdownBilder.mock.calls.length,
      cover: stub.cover.mock.calls.map((c) => c.slice(0, 7)),
      pdf: stub.pdf.mock.calls.map((c) => c.slice(0, 5)),
      bild: stub.bild.mock.calls.length,
    },
    docMeta,
  }
}

describe('Online-Verhalten unverändert: Ingest bei „öffentlich" und ohne Feld', () => {
  beforeEach(() => vi.clearAllMocks())

  it('öffentlich: Folienbilder, Textbilder, Cover und Original gehen in die Medienablage', async () => {
    const r = await lauf('oeffentlich')
    expect(r.uploads.slides).toBe(1)
    expect(r.uploads.markdownBilder).toBe(1)
    expect(r.uploads.cover.length).toBeGreaterThan(0)
    // Anhang aus dem Twin-Ordner und das Original
    expect(r.uploads.pdf).toEqual([['c', 'lib', 'sessions', 'q1', 'Flyer.pdf'], ['c', 'lib', 'sessions', 'q1', 'Q.pdf']])
  })

  it('ohne Feld (Bestand): dieselben Uploads und dieselbe Lesersicht wie „öffentlich"', async () => {
    const oeffentlich = await lauf('oeffentlich')
    const bestand = await lauf(undefined)
    expect(bestand.uploads).toEqual(oeffentlich.uploads)
    // Einziger Unterschied: das Feld, das im Frontmatter steht bzw. fehlt — F3 setzt bei
    // „öffentlich" kein eigenes Feld in die Lesersicht.
    const { freigabe: feldOeffentlich, ...restOeffentlich } = oeffentlich.docMeta
    expect(feldOeffentlich).toBe('oeffentlich')
    expect(bestand.docMeta.freigabe).toBeUndefined()
    const ohneZeit = (d: Record<string, unknown>) => JSON.parse(JSON.stringify(d, (k, v) => (/At$/.test(k) ? undefined : v)))
    expect(ohneZeit(bestand.docMeta)).toEqual(ohneZeit(restOeffentlich))
  })

  it('öffentliche Adressen in der Lesersicht wie vor F3', async () => {
    for (const freigabe of ['oeffentlich', undefined]) {
      const { docMeta } = await lauf(freigabe)
      expect(docMeta.coverImageUrl).toBe('https://blob/lib/books/q1/cover.jpeg')
      expect(docMeta.url).toBe('https://blob/lib/books/q1/Q.pdf')
      expect(docMeta.attachments_url).toEqual(['https://blob/lib/books/q1/Flyer.pdf'])
      expect(docMeta.slides).toEqual([{ title: 'F1', image_url: 'https://blob/lib/sessions/q1/page_001.jpeg' }])
      expect(String(docMeta.markdown)).toContain('https://blob/lib/books/q1/img-0.jpeg')
    }
  })

  it('Gegenprobe intern: nichts davon in der Medienablage, Lesersicht ohne Adressen', async () => {
    const r = await lauf('intern')
    expect(r.uploads).toEqual({ slides: 0, markdownBilder: 0, cover: [], pdf: [], bild: 0 })
    expect(r.docMeta.freigabe).toBe('intern')
    expect(r.docMeta.url).toBeUndefined()
    expect(r.docMeta.attachments_url).toEqual(['Flyer.pdf'])
    expect(r.docMeta.coverImageUrl).toBe('cover.jpeg')
  })
})

describe('attachments_order: none — kein Original in die Medienablage (20.12.2026)', () => {
  it('einzelnes PDF: weder Original (url) noch Anhang hochgeladen, Original-Adresse bleibt', async () => {
    const adresse = 'https://cdn.example.org/doc/Q.pdf'
    const r = await lauf('oeffentlich', { attachmentsOrder: 'none', anhaenge: `["${adresse}"]` })
    expect(r.uploads.pdf).toEqual([])
    expect(r.docMeta.url).toBeUndefined()
    expect(r.docMeta.attachments_url).toEqual([adresse])
    // Bilder (Cover aus Seite 1, Folien) sind keine Originale und gehen weiter hoch.
    expect(r.docMeta.coverImageUrl).toBe('https://blob/lib/books/q1/cover.jpeg')
  })

  it('Dateinamen in attachments_url werden gesperrt, nicht hochgeladen; Adressen bleiben', async () => {
    const adresse = 'https://cdn.example.org/doc/Original.pdf'
    const r = await lauf('oeffentlich', { attachmentsOrder: 'none', anhaenge: `["Flyer.pdf","${adresse}"]` })
    expect(r.uploads.pdf).toEqual([])
    expect(r.docMeta.attachments_url).toEqual([adresse])
    expect(r.docMeta.attachments_names).toEqual(['Original.pdf'])
  })
})
