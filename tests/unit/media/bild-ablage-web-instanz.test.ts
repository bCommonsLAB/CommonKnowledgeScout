/**
 * Welle H4b-2, Punkt 2: Bilder oeffentlicher Dateien einer verbundenen Library
 * gehen vom Geraet in die Medienablage der Web-Instanz (`medien.bildHochladen`).
 * Geprueft an beiden Stellen, die Bilder hochladen: `uploadBinaryFragment`
 * (Seitenbilder, Cover) und `ImageProcessor` (Bilder im Transkript).
 *
 * Online-Verhalten unveraendert: Ohne Verbindung (Web-Instanz) laden beide wie
 * bisher in die eigene Ablage, ohne Leitung und ohne Netz. Bei „intern“ geht
 * nichts hoch, der Waechter bleibt; Nicht-Bilder bleiben laut gesperrt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'

const stub = vi.hoisted(() => ({
  hier: vi.fn(async () => 'https://blob.hier/x.jpeg'),
  dort: vi.fn(async () => ({ adresse: 'https://blob.web/lib/books/pdf-1/h.jpg', hash: 'h', vorhanden: false })),
  upsert: vi.fn(),
  twins: vi.fn(),
}))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/shadow-twin/shadow-twin-config', () => ({ getShadowTwinConfig: () => ({ primaryStore: 'mongo', persistToFilesystem: false }) }))
vi.mock('@/lib/config/azure-storage', () => ({ resolveAzureStorageConfig: () => ({ containerName: 'c' }) }))
vi.mock('@/lib/services/azure-storage-service', () => ({
  AzureStorageService: vi.fn().mockImplementation(() => ({
    isConfigured: () => true,
    containerExists: vi.fn(async () => true),
    getImageUrlByHashWithScope: vi.fn(async () => null),
    uploadImageToScope: stub.hier,
  })),
  calculateImageHash: () => 'hash123',
}))
vi.mock('@/lib/repositories/shadow-twin-repo', async (original) => ({
  ...(await original<typeof import('@/lib/repositories/shadow-twin-repo')>()),
  upsertShadowTwinBinaryFragment: stub.upsert,
  getShadowTwinsBySourceIds: stub.twins,
}))
vi.mock('@/lib/verbindung/bild-an-web-instanz', () => ({ bildAnWebInstanz: stub.dort }))

import { FreigabeFehler } from '@/lib/freigabe/freigabe'
import { ImageProcessor } from '@/lib/ingestion/image-processor'
import { bildAblageDerLibrary } from '@/lib/media/bild-ablage-der-library'
import { ShadowTwinService } from '@/lib/shadow-twin/store/shadow-twin-service'
import { datenortWieNachNeustart } from '@/lib/verbindung/datenort-merken'
import { BRUECKE_SCHLUESSEL, type GeraeteBruecke } from '@/lib/verbindung/geraete-bruecke'
import { schreibeVerbindung } from '@/lib/verbindung/verbindung-ablage'
import type { Library } from '@/types/library'

const WEB = 'https://web.example.org'
const fetchSpion = vi.fn(async () => new Response('null'))

function twin(freigabe: string): ShadowTwinDocument {
  return {
    libraryId: 'lib-1', sourceId: 'pdf-1', sourceName: 'Folien.pdf', parentId: 'ordner', userEmail: 'u@x',
    artifacts: { transcript: { markdown: 'Text', frontmatter: { freigabe }, createdAt: 'x', updatedAt: 'x' } }, createdAt: 'x', updatedAt: 'x',
  }
}
const service = () => new ShadowTwinService({
  library: { id: 'lib-1', config: {} } as unknown as Library, userEmail: 'u@x', sourceId: 'pdf-1', sourceName: 'Folien.pdf', parentId: 'ordner',
})
const bild = { buffer: Buffer.from('x'), fileName: 'page_001.jpeg', mimeType: 'image/jpeg', kind: 'image' as const }

type Hochladen = (...a: unknown[]) => Promise<string>
const ipHochladen = (libraryId: string): Promise<string> =>
  (ImageProcessor as unknown as { uploadImageWithDeduplication: Hochladen }).uploadImageWithDeduplication(
    { getImageUrlByHashWithScope: async () => null, uploadImageToScope: stub.hier }, 'c', libraryId, 'books', 'pdf-1', Buffer.from('y'), 'png', 'img-0.png', undefined, 'test',
  )

async function verbinde(): Promise<void> {
  let inhalt: string | null = null
  const b: GeraeteBruecke = {
    ablageSicher: () => true,
    ablageLesen: async () => inhalt,
    ablageSchreiben: async (s: string) => { inhalt = s },
    ablageLoeschen: async () => { inhalt = null },
    anmeldeFenster: async () => { throw new Error('nicht gebraucht') },
  }
  ;(globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL] = b
  await schreibeVerbindung(b, {
    fassung: 1, adresse: WEB, kennung: 'geraet-1', geraetName: 'Rechner', schluessel: `ksg_${'a'.repeat(64)}`,
    verbundenAm: '2026-12-07T10:00:00.000Z', libraries: [{ id: 'lib-1', label: 'Büro', rolle: 'owner', auchAufDiesemGeraet: false }],
  })
  datenortWieNachNeustart()
}

beforeEach(() => {
  vi.clearAllMocks()
  ImageProcessor.clearImageCache()
  datenortWieNachNeustart()
  vi.stubGlobal('fetch', fetchSpion)
  stub.twins.mockResolvedValue(new Map([['pdf-1', twin('oeffentlich')]]))
})

afterEach(() => {
  datenortWieNachNeustart()
  delete (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('Online-Verhalten unverändert (Web-Instanz, keine Verbindung)', () => {
  it('die Weiche meldet „diese-instanz“, auch ohne KS_DB_MODE', async () => {
    vi.stubEnv('KS_DB_MODE', '')
    expect(await bildAblageDerLibrary('lib-1')).toEqual({ art: 'diese-instanz' })
  })

  it('uploadBinaryFragment laedt in die eigene Ablage, ohne Leitung und ohne Netz', async () => {
    await expect(service().uploadBinaryFragment(bild)).resolves.toMatchObject({ url: 'https://blob.hier/x.jpeg' })
    expect(stub.hier).toHaveBeenCalledTimes(1)
    expect(stub.dort).not.toHaveBeenCalled()
    expect(fetchSpion).not.toHaveBeenCalled()
  })

  it('ImageProcessor laedt in die eigene Ablage, ohne Leitung', async () => {
    expect(await ipHochladen('lib-1')).toBe('https://blob.hier/x.jpeg')
    expect(stub.dort).not.toHaveBeenCalled()
    expect(fetchSpion).not.toHaveBeenCalled()
  })

  it('interne Datei: der Waechter sperrt wie bisher', async () => {
    stub.twins.mockResolvedValue(new Map([['pdf-1', twin('intern')]]))
    await expect(service().uploadBinaryFragment(bild)).rejects.toThrow(FreigabeFehler)
    expect(stub.hier).not.toHaveBeenCalled()
  })
})

describe('Geraet: verbundene Library', () => {
  beforeEach(async () => { await verbinde() })

  it('uploadBinaryFragment: Bild geht an die Web-Instanz, Adresse von dort, nichts in die Ablage des Geraets', async () => {
    const f = await service().uploadBinaryFragment(bild)
    expect(f).toMatchObject({ url: 'https://blob.web/lib/books/pdf-1/h.jpg', hash: 'hash123', kind: 'image' })
    expect(stub.dort).toHaveBeenCalledWith({ adresse: WEB, libraryId: 'lib-1' }, expect.objectContaining({ quelle: 'pdf-1', bereich: 'books', inhaltsTyp: 'image/jpeg' }))
    expect(stub.hier).not.toHaveBeenCalled()
    expect(stub.upsert).toHaveBeenCalledWith('lib-1', 'pdf-1', expect.objectContaining({ url: 'https://blob.web/lib/books/pdf-1/h.jpg' }))
  })

  it('ImageProcessor: Bild geht an die Web-Instanz, Inhaltstyp aus der Endung', async () => {
    expect(await ipHochladen('lib-1')).toBe('https://blob.web/lib/books/pdf-1/h.jpg')
    expect(stub.dort).toHaveBeenCalledWith({ adresse: WEB, libraryId: 'lib-1' }, expect.objectContaining({ quelle: 'pdf-1', inhaltsTyp: 'image/png' }))
    expect(stub.hier).not.toHaveBeenCalled()
  })

  it('interne Datei: nichts geht hoch, der Waechter bleibt', async () => {
    stub.twins.mockResolvedValue(new Map([['pdf-1', twin('intern')]]))
    await expect(service().uploadBinaryFragment(bild)).rejects.toThrow(FreigabeFehler)
    expect(stub.dort).not.toHaveBeenCalled()
    expect(stub.hier).not.toHaveBeenCalled()
  })

  it('kein Bild (z. B. PDF-Original): bleibt laut gesperrt', async () => {
    await expect(service().uploadBinaryFragment({ ...bild, fileName: 'a.pdf', mimeType: 'application/pdf', kind: 'pdf' as const }))
      .rejects.toThrow(/nur Bilder öffentlicher Dateien/)
    expect(stub.dort).not.toHaveBeenCalled()
    expect(stub.hier).not.toHaveBeenCalled()
  })
})
