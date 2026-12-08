/**
 * Seitenbilder aus dem Twin-Ordner registrieren (Sync-Engine, Extraktion):
 * bei freigabe: intern nichts spiegeln, Fragment mit Datei-Kennung (E16, Welle F2).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ upsertFragment: vi.fn(), uploadBinaryFragment: vi.fn(), freigabeDerQuelle: vi.fn() }))
vi.mock('@/lib/services/library-service', () => ({ LibraryService: { getInstance: () => ({ getLibrary: async () => ({ id: 'lib-1', config: {} }) }) } }))
vi.mock('@/lib/freigabe/freigabe-start', () => ({ freigabeDerQuelle: stub.freigabeDerQuelle }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({ upsertShadowTwinBinaryFragment: stub.upsertFragment }))
vi.mock('@/lib/shadow-twin/store/shadow-twin-service', () => ({ ShadowTwinService: class { uploadBinaryFragment = stub.uploadBinaryFragment } }))

import { reconstructPageImages } from '@/lib/shadow-twin/reconstruct-from-storage'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'

function datei(id: string, name: string): StorageItem {
  return { id, parentId: 'twin', type: 'file', metadata: { name, size: 7, modifiedAt: new Date(), mimeType: 'image/jpeg' } } as StorageItem
}

const quelle = datei('q1', 'Bericht.pdf')
const items = [datei('p1', 'page_001.jpeg'), datei('v1', 'preview_001.jpg'), datei('m', 'page_001.de.md')]
const getBinary = vi.fn(async () => ({ blob: new Blob([new Uint8Array([1, 2])]) }))
const provider = { getBinary } as unknown as StorageProvider
const args = { provider, libraryId: 'lib-1', userEmail: 'o@x', sourceItem: quelle, parentId: 'root', items }

beforeEach(() => vi.clearAllMocks())

describe('reconstructPageImages', () => {
  it('intern: registriert mit fileId, liest und laedt nichts', async () => {
    stub.freigabeDerQuelle.mockResolvedValue('intern')
    expect(await reconstructPageImages(args)).toBe(2)
    expect(getBinary).not.toHaveBeenCalled()
    expect(stub.uploadBinaryFragment).not.toHaveBeenCalled()
    expect(stub.upsertFragment).toHaveBeenCalledWith('lib-1', 'q1', expect.objectContaining({
      name: 'page_001.jpeg', fileId: 'p1', kind: 'image', variant: 'page-render', pageNumber: 1,
    }))
    expect(stub.upsertFragment).toHaveBeenCalledWith('lib-1', 'q1', expect.objectContaining({ name: 'preview_001.jpg', fileId: 'v1', variant: 'preview' }))
    for (const [, , fragment] of stub.upsertFragment.mock.calls) expect(fragment).not.toHaveProperty('url')
  })

  it('oeffentlich: spiegelt wie bisher ueber uploadBinaryFragment', async () => {
    stub.freigabeDerQuelle.mockResolvedValue('oeffentlich')
    expect(await reconstructPageImages(args)).toBe(2)
    expect(stub.uploadBinaryFragment).toHaveBeenCalledTimes(2)
    expect(stub.upsertFragment).not.toHaveBeenCalled()
  })

  it('ohne Seitenbilder: entscheidet keine Freigabe', async () => {
    expect(await reconstructPageImages({ ...args, items: [datei('m', 'page_001.de.md')] })).toBe(0)
    expect(stub.freigabeDerQuelle).not.toHaveBeenCalled()
  })
})
