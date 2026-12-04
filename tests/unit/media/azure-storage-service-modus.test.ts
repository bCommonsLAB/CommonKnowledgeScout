/**
 * Welle O2: AzureStorageService schreibt ueber die Medienablage.
 * - azure: gleiche Blob-Pfade, gleiche Header, gleiche oeffentliche URLs wie zuvor.
 * - lokal: dieselben Pfade im Ordner, relative Adressen /api/media/...
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

const h = vi.hoisted(() => ({
  uploadData: vi.fn(async () => ({})),
  exists: vi.fn(async () => true),
  deleted: [] as string[],
  blobPaths: [] as string[],
  container: '' as string,
}))

vi.mock('@/lib/debug/logger', () => ({ FileLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }))
vi.mock('@azure/storage-blob', () => ({
  BlobServiceClient: {
    fromConnectionString: () => ({
      accountName: 'konto',
      getContainerClient: (name: string) => {
        h.container = name
        return {
          exists: async () => true,
          getBlockBlobClient: (p: string) => {
            h.blobPaths.push(p)
            return { uploadData: h.uploadData, exists: h.exists, delete: async () => { h.deleted.push(p) } }
          },
          listBlobsFlat: async function* ({ prefix }: { prefix: string }) {
            yield { name: `${prefix}x.png`, properties: {} }
          },
        }
      },
    }),
  },
}))

import { AzureStorageService } from '@/lib/services/azure-storage-service'

beforeEach(() => {
  h.uploadData.mockClear()
  h.blobPaths.length = 0
  h.deleted.length = 0
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('KS_MEDIA_MODE=azure (Server, unveraendert)', () => {
  beforeEach(() => {
    vi.stubEnv('KS_MEDIA_MODE', 'azure')
    vi.stubEnv('AZURE_STORAGE_CONNECTION_STRING', 'DefaultEndpointsProtocol=https;AccountName=konto;AccountKey=eA==')
    vi.stubEnv('AZURE_STORAGE_CONTAINER_NAME', 'ingest')
  })

  it('Bild mit Scope: Pfad {lib}/{scope}/{owner}/{hash}.{ext}, Blob-URL, Cache ein Jahr', async () => {
    const svc = new AzureStorageService()
    expect(svc.isConfigured()).toBe(true)
    const url = await svc.uploadImageToScope('ingest', 'Lib_1', 'books', 'File-A', 'abc', 'png', Buffer.from('x'))
    expect(h.container).toBe('ingest')
    expect(h.blobPaths).toContain('lib-1/books/file-a/abc.png')
    expect(h.uploadData).toHaveBeenCalledWith(Buffer.from('x'), {
      blobHTTPHeaders: { blobContentType: 'image/png', blobCacheControl: 'public, max-age=31536000' },
    })
    expect(url).toBe('https://konto.blob.core.windows.net/ingest/lib-1/books/file-a/abc.png')
  })

  it('Text: kurzer Cache, URL wie PDFs', async () => {
    const svc = new AzureStorageService()
    const url = await svc.uploadTextToScope('ingest', 'lib', 'books', 'f', 'transkript.md', 'hallo')
    expect(h.uploadData).toHaveBeenCalledWith(Buffer.from('hallo', 'utf-8'), {
      blobHTTPHeaders: { blobContentType: 'text/plain; charset=utf-8', blobCacheControl: 'public, max-age=300' },
    })
    expect(url).toBe('https://konto.blob.core.windows.net/ingest/lib/books/f/transkript.md')
  })

  it('getImageUrlByHashWithScope und deleteImagesForOwner laufen ueber den Container', async () => {
    const svc = new AzureStorageService()
    expect(await svc.getImageUrlByHashWithScope('ingest', 'lib', 'sessions', 's1', 'h', 'jpg'))
      .toBe('https://konto.blob.core.windows.net/ingest/lib/sessions/s1/h.jpg')
    await svc.deleteImagesForOwner('ingest', 'lib', 'books', 'f1')
    expect(h.deleted).toEqual(['lib/books/f1/x.png'])
  })

  it('ein fremder Container ist ein Fehler, kein stiller Wechsel', async () => {
    const svc = new AzureStorageService()
    await expect(svc.uploadImageToScope('anderer', 'lib', 'books', 'f', 'h', 'png', Buffer.from('x')))
      .rejects.toThrow(/passt nicht zur eingerichteten Medienablage/)
    expect(await svc.containerExists('anderer')).toBe(false)
  })

  it('ohne Azure-Werte: nicht konfiguriert, wie bisher', () => {
    vi.stubEnv('AZURE_STORAGE_CONNECTION_STRING', '')
    expect(new AzureStorageService().isConfigured()).toBe(false)
  })
})

describe('KS_MEDIA_MODE=lokal (Desktop offline)', () => {
  let dir: string
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-medien-svc-'))
    vi.stubEnv('KS_MEDIA_MODE', 'lokal')
    vi.stubEnv('KS_MEDIA_DIR', dir)
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('legt dieselben Pfade im Ordner ab und liefert relative Adressen', async () => {
    const svc = new AzureStorageService()
    expect(svc.isConfigured()).toBe(true)
    expect(await svc.containerExists('lokal')).toBe(true)
    const url = await svc.uploadImageToScope('lokal', 'lib', 'books', 'f1', 'abc', 'png', Buffer.from('bild'))
    expect(url).toBe('/api/media/lib/books/f1/abc.png')
    expect(fs.readFileSync(path.join(dir, 'lib', 'books', 'f1', 'abc.png'), 'utf8')).toBe('bild')
    expect(await svc.getImageUrlByHashWithScope('lokal', 'lib', 'books', 'f1', 'abc', 'png')).toBe(url)
    expect(h.uploadData).not.toHaveBeenCalled()
    await svc.deleteImagesForOwner('lokal', 'lib', 'books', 'f1')
    expect(fs.existsSync(path.join(dir, 'lib', 'books', 'f1'))).toBe(false)
  })

  it('PDF aus Datei per Stream', async () => {
    const quelle = path.join(dir, 'q.pdf')
    fs.writeFileSync(quelle, 'pdf')
    const svc = new AzureStorageService()
    const url = await svc.uploadPdfToScopeFromFile('lokal', 'lib', 'books', 'f1', 'Mein Buch.pdf', quelle)
    expect(url).toBe('/api/media/lib/books/f1/Mein_Buch.pdf')
  })

  it('ohne KS_MEDIA_DIR wirft der Dienst laut', () => {
    vi.stubEnv('KS_MEDIA_DIR', undefined)
    expect(() => new AzureStorageService()).toThrow(/KS_MEDIA_DIR/)
  })
})
