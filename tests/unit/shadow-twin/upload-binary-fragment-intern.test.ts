/**
 * Waechter in `uploadBinaryFragment` (E16, Welle F2): Gehoert die Quelle zu
 * einer internen Datei, geht nichts in die Medienablage — fuer jeden Aufrufer
 * (Upload-Route, Cover, Wizard, Seitenbilder), nicht nur die Extraktion.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'

const stub = vi.hoisted(() => ({ upload: vi.fn(async () => 'https://blob/x/img.jpeg'), upsert: vi.fn(), twins: vi.fn() }))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/shadow-twin/shadow-twin-config', () => ({ getShadowTwinConfig: () => ({ primaryStore: 'mongo', persistToFilesystem: false }) }))
vi.mock('@/lib/config/azure-storage', () => ({ resolveAzureStorageConfig: () => ({ containerName: 'c' }) }))
vi.mock('@/lib/services/azure-storage-service', () => ({
  AzureStorageService: vi.fn().mockImplementation(() => ({
    isConfigured: () => true,
    containerExists: vi.fn(async () => true),
    getImageUrlByHashWithScope: vi.fn(async () => null),
    uploadImageToScope: stub.upload,
  })),
  calculateImageHash: () => 'hash123',
}))
vi.mock('@/lib/repositories/shadow-twin-repo', async (original) => ({
  ...(await original<typeof import('@/lib/repositories/shadow-twin-repo')>()),
  upsertShadowTwinBinaryFragment: stub.upsert,
  getShadowTwinsBySourceIds: stub.twins,
}))

import { FreigabeFehler } from '@/lib/freigabe/freigabe'
import { ShadowTwinService } from '@/lib/shadow-twin/store/shadow-twin-service'
import type { Library } from '@/types/library'

function twin(freigabe: string, freigegebene_bilder?: string): ShadowTwinDocument {
  const frontmatter = freigegebene_bilder === undefined ? { freigabe } : { freigabe, freigegebene_bilder }
  return {
    libraryId: 'lib-1', sourceId: 'pdf-1', sourceName: 'Folien.pdf', parentId: 'ordner', userEmail: 'u@x',
    artifacts: { transcript: { markdown: 'Text', frontmatter, createdAt: 'x', updatedAt: 'x' } }, createdAt: 'x', updatedAt: 'x',
  }
}

function service(config: Record<string, unknown> = {}) {
  return new ShadowTwinService({
    library: { id: 'lib-1', config } as unknown as Library,
    userEmail: 'u@x', sourceId: 'pdf-1', sourceName: 'Folien.pdf', parentId: 'ordner',
  })
}
const bild = { buffer: Buffer.from('x'), fileName: 'cover.jpeg', mimeType: 'image/jpeg', kind: 'image' as const }

beforeEach(() => vi.clearAllMocks())

describe('uploadBinaryFragment: Waechter der Freigabe', () => {
  it('interne Datei: wirft FreigabeFehler, nichts hochgeladen, nichts registriert', async () => {
    stub.twins.mockResolvedValue(new Map([['pdf-1', twin('intern')]]))
    const s = service()
    await expect(s.uploadBinaryFragment(bild)).rejects.toThrow(FreigabeFehler)
    await expect(s.uploadBinaryFragment(bild)).rejects.toThrow(/internen Datei/)
    expect(stub.upload).not.toHaveBeenCalled()
    expect(stub.upsert).not.toHaveBeenCalled()
    // Die Freigabe wird je Service einmal gelesen.
    expect(stub.twins).toHaveBeenCalledTimes(1)
  })

  it('ohne Twin gilt die Mindest-Freigabe der Library: intern sperrt ebenfalls', async () => {
    stub.twins.mockResolvedValue(new Map())
    await expect(service({ mindestFreigabe: 'intern' }).uploadBinaryFragment(bild)).rejects.toThrow(FreigabeFehler)
    expect(stub.upload).not.toHaveBeenCalled()
  })

  it('oeffentliche Datei: laedt wie bisher hoch', async () => {
    stub.twins.mockResolvedValue(new Map([['pdf-1', twin('oeffentlich')]]))
    await expect(service().uploadBinaryFragment(bild)).resolves.toMatchObject({ name: 'cover.jpeg', url: 'https://blob/x/img.jpeg' })
    expect(stub.upload).toHaveBeenCalledTimes(1)
  })
  it('Online-Verhalten unverändert: Twin ohne Feld (Bestand) laedt wie bisher hoch', async () => {
    const ohneFeld = twin('oeffentlich')
    delete (ohneFeld.artifacts.transcript as { frontmatter?: Record<string, unknown> }).frontmatter
    stub.twins.mockResolvedValue(new Map([['pdf-1', ohneFeld]]))
    await expect(service().uploadBinaryFragment(bild)).resolves.toMatchObject({ name: 'cover.jpeg', url: 'https://blob/x/img.jpeg' })
    expect(stub.upload).toHaveBeenCalledTimes(1)
  })

  it('F3: einzeln freigegebenes Bild einer internen Datei geht durch, andere nicht', async () => {
    stub.twins.mockResolvedValue(new Map([['pdf-1', twin('intern', '["_Folien.pdf/cover.jpeg"]')]]))
    const s = service()
    await expect(s.uploadBinaryFragment(bild)).resolves.toMatchObject({ name: 'cover.jpeg' })
    await expect(s.uploadBinaryFragment({ ...bild, fileName: 'img-1.jpeg' })).rejects.toThrow(/freigegebene_bilder/)
    // Nur Bilder: ein freigegebener Name gilt nicht fuer andere Arten.
    await expect(s.uploadBinaryFragment({ ...bild, kind: 'audio' as const })).rejects.toThrow(FreigabeFehler)
    expect(stub.upload).toHaveBeenCalledTimes(1)
  })
})
