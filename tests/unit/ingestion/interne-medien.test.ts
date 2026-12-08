/**
 * Ingest einer internen Datei (E16, Welle F3): nur einzeln freigegebene Bilder
 * gehen in die Medienablage; fehlende melden sich laut, nichts still.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ upload: vi.fn(), finde: vi.fn(), konfig: vi.fn() }))
vi.mock('@/lib/services/azure-storage-service', () => ({
  AzureStorageService: vi.fn().mockImplementation(() => ({ isConfigured: () => true, uploadImageToScope: stub.upload })),
  calculateImageHash: () => 'hash1',
}))
vi.mock('@/lib/media/create-media-store', () => ({ resolveMediaConfig: stub.konfig }))
vi.mock('@/lib/storage/shadow-twin', () => ({ findShadowTwinImageFromAnchorContext: stub.finde }))

import { publiziereInterneMedien } from '@/lib/ingestion/interne-medien'
import type { StorageProvider } from '@/lib/storage/types'

const provider = {
  getItemById: vi.fn(async () => ({ id: 'q1', type: 'file', parentId: 'p', metadata: { name: 'Q.pdf' } })),
  getBinary: vi.fn(async () => ({ blob: new Blob(['bild']), mimeType: 'image/jpeg' })),
} as unknown as StorageProvider

const basis = {
  provider, shadowTwinFolderId: 'twin', libraryId: 'lib', fileId: 'q1', scope: 'books' as const, libraryConfig: undefined,
  docMeta: { coverImageUrl: 'cover.jpeg', url: 'https://blob/alt.pdf', title: 'T' },
  markdown: '![a](_Q.pdf/img-0.jpeg) ![b](_Q.pdf/img-1.jpeg)',
}

beforeEach(() => {
  vi.clearAllMocks()
  stub.konfig.mockReturnValue({ containerName: 'c' })
  stub.finde.mockImplementation(async (_q: unknown, name: string) => ({ id: `id-${name}`, metadata: { name } }))
  stub.upload.mockImplementation(async () => 'https://blob/lib/books/q1/hash1.jpeg')
})

describe('publiziereInterneMedien', () => {
  it('ohne freigegebene Bilder: nichts hochgeladen, alte Adressen aus der Lesersicht entfernt', async () => {
    const r = await publiziereInterneMedien({ ...basis, medien: { freigabe: 'intern', freigegebeneBilder: new Set() } })
    expect(stub.upload).not.toHaveBeenCalled()
    expect(r.docMeta).toEqual({ coverImageUrl: 'cover.jpeg', title: 'T' })
    expect(r.entfernteAdressen).toEqual(['url'])
    expect(r.markdown).toBe(basis.markdown)
  })

  it('freigegebenes Bild: hochgeladen und im Text ersetzt, andere bleiben Namen', async () => {
    const r = await publiziereInterneMedien({ ...basis, medien: { freigabe: 'intern', freigegebeneBilder: new Set(['img-0.jpeg', 'nirgends.png']) } })
    expect(stub.upload).toHaveBeenCalledTimes(1)
    expect(stub.upload).toHaveBeenCalledWith('c', 'lib', 'books', 'q1', 'hash1', 'jpeg', expect.any(Buffer), 'image/jpeg')
    expect(r.markdown).toBe('![a](https://blob/lib/books/q1/hash1.jpeg) ![b](_Q.pdf/img-1.jpeg)')
    expect(r.docMeta.coverImageUrl).toBe('cover.jpeg')
    expect(r.fehler).toEqual([])
  })

  it('freigegebenes Bild nicht im Twin-Ordner: gemeldet, Name bleibt', async () => {
    stub.finde.mockResolvedValue(null)
    const r = await publiziereInterneMedien({ ...basis, medien: { freigabe: 'intern', freigegebeneBilder: new Set(['cover.jpeg']) } })
    expect(r.fehler).toEqual([{ name: 'cover.jpeg', grund: 'nicht im Twin-Ordner gefunden' }])
    expect(r.docMeta.coverImageUrl).toBe('cover.jpeg')
  })

  it('Medienablage nicht eingerichtet: jedes freigegebene Bild gemeldet', async () => {
    stub.konfig.mockReturnValue(null)
    const r = await publiziereInterneMedien({ ...basis, medien: { freigabe: 'intern', freigegebeneBilder: new Set(['cover.jpeg']) } })
    expect(r.fehler).toEqual([{ name: 'cover.jpeg', grund: 'Medienablage nicht eingerichtet' }])
    expect(stub.upload).not.toHaveBeenCalled()
  })
})
