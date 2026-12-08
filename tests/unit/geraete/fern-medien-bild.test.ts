/**
 * Welle H4b-2: Fern-Aufruf `medien.bildHochladen` an der Web-Instanz. Die
 * Rechte (Mitgestalten, Leserin 403, fremde Library 403) prueft
 * `fern-schreiben.test.ts` fuer alle schreibenden Aufrufe; hier die Grenzen
 * des Aufrufs selbst: Argumente, Inhaltstyp nach Liste mit Pruefung der
 * ersten Bytes, Groesse, base64, Pfad von der Web-Instanz.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({
  vorhanden: vi.fn(async (): Promise<string | null> => null),
  hoch: vi.fn(async () => 'https://blob.web/lib-1/books/s1/h.png'),
  config: vi.fn((): { mode: string; containerName: string } | null => ({ mode: 'azure', containerName: 'c' })),
}))
vi.mock('@/lib/media/create-media-store', () => ({ resolveMediaConfig: stub.config }))
vi.mock('@/lib/services/azure-storage-service', () => ({
  calculateImageHash: () => 'h16',
  AzureStorageService: class {
    getImageUrlByHashWithScope = stub.vorhanden
    uploadImageToScope = stub.hoch
  },
}))

import { FernArgumentFehler } from '@/lib/geraete/fern-argumente'
import type { FernKontext } from '@/lib/geraete/fern-eintrag'
import { FERN_AUFRUFE } from '@/lib/geraete/fern-aufrufe'
import { BILD_MAX_BYTES } from '@/lib/geraete/medien-bild-format'
import type { Library } from '@/types/library'

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7])
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1])
const eintrag = FERN_AUFRUFE.get('medien.bildHochladen')!

function rufe(argumente: Record<string, unknown>) {
  const k: FernKontext = {
    person: { userEmail: 'p@x', kennung: 'g1' },
    library: { id: 'lib-1', config: { secretaryService: {} } } as unknown as Library,
    argumente: { quelle: 's1', bereich: 'books', inhaltsTyp: 'image/png', daten: PNG.toString('base64'), ...argumente },
  }
  return eintrag.ausfuehren(k)
}

beforeEach(() => { vi.clearAllMocks() })

describe('medien.bildHochladen', () => {
  it('steht in FERN_AUFRUFE mit Recht Mitgestalten', () => {
    expect(eintrag.recht).toBe('library-mitgestalten')
  })

  it('laedt hoch; Pfad setzt die Web-Instanz (Library aus der Pruefung, Hash, Endung aus dem Typ)', async () => {
    await expect(rufe({})).resolves.toEqual({ ok: true, adresse: 'https://blob.web/lib-1/books/s1/h.png', hash: 'h16', vorhanden: false })
    expect(stub.hoch).toHaveBeenCalledWith('c', 'lib-1', 'books', 's1', 'h16', 'png', PNG, 'image/png')
  })

  it('gleicher Inhalt liegt schon da: Adresse ohne neuen Upload', async () => {
    stub.vorhanden.mockResolvedValueOnce('https://blob.web/alt.png')
    await expect(rufe({})).resolves.toMatchObject({ adresse: 'https://blob.web/alt.png', vorhanden: true })
    expect(stub.hoch).not.toHaveBeenCalled()
  })

  it.each([
    ['unbekanntes Argument (Pfad vom Geraet)', { pfad: 'lib-2/books/x.png' }, /Unbekannte Argumente/],
    ['SVG', { inhaltsTyp: 'image/svg+xml' }, /nimmt die Medienablage nicht an/],
    ['PDF', { inhaltsTyp: 'application/pdf' }, /nimmt die Medienablage nicht an/],
    ['Typ passt nicht zum Inhalt', { inhaltsTyp: 'image/jpeg' }, /kein Bild vom Typ image\/jpeg/],
    ['kein base64', { daten: 'nicht base64!' }, /kein gültiges base64/],
    ['leer', { daten: '' }, /„daten“ fehlt/],
    ['zu gross', { daten: Buffer.alloc(BILD_MAX_BYTES + 1).toString('base64') }, /1 bis \d+ Bytes/],
    ['weit zu gross (vor dem Dekodieren)', { daten: 'A'.repeat(BILD_MAX_BYTES * 2) }, /größer als/],
    ['falscher Bereich', { bereich: 'website' }, /books/],
    ['Quelle mit Pfadzeichen', { quelle: '../x y' }, /„quelle“/],
  ])('%s: 400 (FernArgumentFehler), nichts geschrieben', async (_name, argumente, meldung) => {
    const r = rufe(argumente)
    await expect(r).rejects.toThrow(FernArgumentFehler)
    await expect(rufe(argumente)).rejects.toThrow(meldung)
    expect(stub.hoch).not.toHaveBeenCalled()
  })

  it('JPEG mit passenden ersten Bytes geht', async () => {
    await expect(rufe({ inhaltsTyp: 'image/jpeg', daten: JPEG.toString('base64') })).resolves.toMatchObject({ ok: true })
    expect(stub.hoch).toHaveBeenCalledWith('c', 'lib-1', 'books', 's1', 'h16', 'jpg', JPEG, 'image/jpeg')
  })

  it('Library ohne Medienablage an der Web-Instanz: 400 mit Klartext', async () => {
    stub.config.mockReturnValueOnce(null)
    await expect(rufe({})).rejects.toThrow(/keine Medienablage/)
  })
})
