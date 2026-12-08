/**
 * Bild-Persistenz beim Extrahieren einer internen Datei (E16, Welle F2):
 * kein ImageProcessor, kein ZIP-Direkt-Upload; Bilder aus dem Twin-Ordner,
 * ohne internen Ort laut im Protokoll.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({
  processMarkdownImages: vi.fn(), uploadZip: vi.fn(), bufferLog: vi.fn(), warn: vi.fn(), finde: vi.fn(),
  library: { id: 'lib-1', config: { shadowTwin: { persistToFilesystem: true } } } as unknown,
}))
vi.mock('@/lib/services/library-service', () => ({ LibraryService: { getInstance: () => ({ getLibraryById: async () => stub.library }) } }))
vi.mock('@/lib/media/create-media-store', () => ({ resolveMediaConfig: () => ({ konto: 'x' }) }))
vi.mock('@/lib/ingestion/image-processor', () => ({ ImageProcessor: { processMarkdownImages: stub.processMarkdownImages } }))
vi.mock('@/lib/shadow-twin/shadow-twin-direct-upload', () => ({ uploadImagesFromZipDirectly: stub.uploadZip }))
vi.mock('@/lib/external-jobs-log-buffer', () => ({ bufferLog: stub.bufferLog }))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { info: vi.fn(), warn: stub.warn, error: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/storage/shadow-twin', async (original) => ({
  ...(await original<typeof import('@/lib/storage/shadow-twin')>()),
  findShadowTwinImageFromAnchorContext: stub.finde,
}))

import { persistOcrImages } from '@/lib/shadow-twin/media-persistence-service'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'

const quelle = { id: 'q1', parentId: 'root', type: 'file', metadata: { name: 'Bericht.pdf', size: 1, modifiedAt: new Date(), mimeType: 'application/pdf' } } as StorageItem
const bild = { id: 'f-0', parentId: 'twin', type: 'file', metadata: { name: 'img-0.jpeg', size: 9, modifiedAt: new Date(), mimeType: 'image/jpeg' } } as StorageItem
const provider = { getItemById: vi.fn(async () => quelle) } as unknown as StorageProvider
const zip = { base64: 'UEsDBA==', fileName: 'bilder.zip' } as never

beforeEach(() => {
  vi.clearAllMocks()
  stub.finde.mockResolvedValue(bild)
})

describe('persistOcrImages mit freigabe: intern', () => {
  it('registriert Bilder aus dem Twin-Ordner, laedt nichts hoch', async () => {
    const r = await persistOcrImages({
      libraryId: 'lib-1', sourceItemId: 'q1', markdown: '![a](img-0.jpeg)', provider, shadowTwinFolderId: 'twin', jobId: 'j1', freigabe: 'intern',
    })
    expect(stub.processMarkdownImages).not.toHaveBeenCalled()
    expect(stub.uploadZip).not.toHaveBeenCalled()
    expect(r.freigabe).toBe('intern')
    expect(r.interneBilder).toEqual([{ pfadImText: 'img-0.jpeg', name: 'img-0.jpeg', fileId: 'f-0', mimeType: 'image/jpeg', size: 9 }])
    expect(r.imageMetadata).toEqual([])
    expect(r.diagnostics).toMatchObject({ ranDirectUpload: false, ranImageProcessor: false, internOhneOrt: false, zipNichtAbgelegt: 0 })
    expect(stub.warn).not.toHaveBeenCalled()
  })

  it('ZIP-Archive ohne internen Ort: nicht abgelegt, laut im Job- und Datei-Log', async () => {
    const r = await persistOcrImages({
      libraryId: 'lib-1', sourceItemId: 'q1', markdown: 'Text', provider, zipArchives: [zip], jobId: 'j1', freigabe: 'intern',
    })
    expect(stub.uploadZip).not.toHaveBeenCalled()
    expect(r.diagnostics).toMatchObject({ hasZip: true, zipNichtAbgelegt: 1, ranDirectUpload: false })
    expect(stub.bufferLog).toHaveBeenCalledWith('j1', expect.objectContaining({ phase: 'media_persist_intern_ohne_ort', zipNichtAbgelegt: 1 }))
    expect(stub.warn).toHaveBeenCalledTimes(1)
  })

  it('ohne Provider: kein Twin-Ordner, nichts abgelegt, gemeldet', async () => {
    const r = await persistOcrImages({ libraryId: 'lib-1', sourceItemId: 'q1', markdown: '![a](img-0.jpeg)', jobId: 'j1', freigabe: 'intern' })
    expect(r.interneBilder).toEqual([])
    expect(r.diagnostics.internOhneOrt).toBe(true)
    expect(stub.bufferLog).toHaveBeenCalledWith('j1', expect.objectContaining({ phase: 'media_persist_intern_ohne_ort' }))
    expect(stub.processMarkdownImages).not.toHaveBeenCalled()
  })

  it('oeffentlich: unveraendert ueber den ImageProcessor', async () => {
    stub.processMarkdownImages.mockResolvedValue({ markdown: '![a](https://x/img.jpeg)', imageMapping: [], imageErrors: [] })
    const r = await persistOcrImages({
      libraryId: 'lib-1', sourceItemId: 'q1', markdown: '![a](img-0.jpeg)', provider, shadowTwinFolderId: 'twin', freigabe: 'oeffentlich',
    })
    expect(stub.processMarkdownImages).toHaveBeenCalledTimes(1)
    expect(r.freigabe).toBe('oeffentlich')
    expect(r.interneBilder).toEqual([])
  })
})
