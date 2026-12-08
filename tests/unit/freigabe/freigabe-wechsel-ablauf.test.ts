/**
 * `wechsleFreigabe` (E16, Welle F4): Reihenfolge und Wirkung des Wechsels.
 * Medienablage im Speicher, Twins und Lesersicht gemockt.
 *
 * - Ohne Bestaetigung aendert sich nichts (kein Twin, keine Ablage).
 * - öffentlich → intern: erst Twins und Lesersicht ohne die toten Adressen,
 *   dann loeschen; einzeln freigegebene Bilder bleiben (Pfad aus dem Hash).
 * - Scheitert das Schreiben der Twins (Drift), wird nichts geloescht.
 * - intern → öffentlich: keine Ablage, Lesersicht folgt, Cover-Hinweis.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MediaEntry } from '@/lib/media/media-store'

const stub = vi.hoisted(() => ({
  twins: vi.fn(),
  schreibe: vi.fn(),
  lesersicht: vi.fn(),
  folder: vi.fn(),
  konfig: vi.fn(),
  ablage: new Map<string, number>(),
  reihenfolge: [] as string[],
}))
vi.mock('@/lib/repositories/shadow-twin-repo', async (original) => ({
  ...(await original<typeof import('@/lib/repositories/shadow-twin-repo')>()),
  getShadowTwinsBySourceIds: stub.twins,
}))
vi.mock('@/lib/freigabe/freigabe-wechsel-twins', () => ({ schreibeFreigabeInTwins: stub.schreibe }))
vi.mock('@/lib/freigabe/freigabe-wechsel-lesersicht', () => ({ lesersichtFolgtWechsel: stub.lesersicht }))
vi.mock('@/lib/storage/shadow-twin', () => ({
  findShadowTwinFolder: stub.folder,
  findShadowTwinImageFromAnchorContext: async (_q: unknown, name: string) => (name === 'img-0.jpeg' ? { id: 'bild-1' } : null),
}))
vi.mock('@/lib/media/create-media-store', () => ({
  resolveMediaConfig: stub.konfig,
  createMediaStore: () => ({
    async *listFlat(prefix: string): AsyncIterable<MediaEntry> {
      for (const [name, size] of stub.ablage) if (name.startsWith(prefix)) yield { name, size }
    },
    getBlobUrl: (p: string) => `https://ablage.example/${p}`,
    deleteBlob: async (p: string) => {
      stub.reihenfolge.push('loeschen')
      stub.ablage.delete(p)
    },
  }),
}))

import { calculateImageHash } from '@/lib/services/azure-storage-service'
import { wechsleFreigabe } from '@/lib/freigabe/freigabe-wechsel-ablauf'

const BILD = Buffer.from('freigegebenes Bild')
const provider = {
  getItemById: async () => ({ id: 'q1', parentId: 'p', type: 'file', metadata: { name: 'a.pdf' } }),
  getBinary: async () => ({ blob: new Blob([BILD]), mimeType: 'image/jpeg' }),
}
const library = { id: 'lib', config: {} }

function twin(transkript: Record<string, unknown>, transformation?: Record<string, unknown>) {
  return {
    libraryId: 'lib', sourceId: 'q1', sourceName: 'a.pdf', parentId: 'p', userEmail: 'o@x',
    artifacts: {
      transcript: { markdown: 'T', frontmatter: transkript, createdAt: 'x', updatedAt: 'x' },
      ...(transformation ? { transformation: { vortrag: { de: { markdown: 'X', frontmatter: transformation, createdAt: 'x', updatedAt: 'x' } } } } : {}),
    },
  }
}

function aufruf(freigabe: string, bestaetigt: boolean) {
  return wechsleFreigabe({
    library: library as never, userEmail: 'o@x', provider: provider as never, sourceId: 'q1', freigabe, bestaetigt,
  })
}

beforeEach(() => {
  stub.reihenfolge.length = 0
  stub.ablage = new Map([
    ['lib/books/q1/aaaa.jpeg', 1],
    ['lib/books/q1/a.pdf', 1],
    [`lib/books/q1/${calculateImageHash(BILD)}.jpeg`, 1],
    ['lib/books/q2/fremd.jpeg', 1],
  ])
  stub.konfig.mockReturnValue({ mode: 'azure', containerName: 'c' })
  stub.folder.mockResolvedValue({ id: 'ordner' })
  stub.schreibe.mockReset().mockImplementation(async () => {
    stub.reihenfolge.push('twins')
    return { twins: [], fragmente: 0 }
  })
  stub.lesersicht.mockReset().mockImplementation(async () => {
    stub.reihenfolge.push('lesersicht')
    return { stand: 'aktualisiert', entfernteAdressen: [], ingestJobId: 'job-1' }
  })
})

describe('wechsleFreigabe', () => {
  it('ohne Bestaetigung: nur die Rueckfrage, nichts geaendert', async () => {
    stub.twins.mockResolvedValue(new Map([['q1', twin({})]]))
    const r = await aufruf('intern', false)
    expect(r.ergebnis).toBe('rueckfrage')
    expect(stub.schreibe).not.toHaveBeenCalled()
    expect(stub.lesersicht).not.toHaveBeenCalled()
    expect(stub.ablage.size).toBe(4)
  })

  it('öffentlich → intern: Twins und Lesersicht vor dem Loeschen, freigegebenes Bild bleibt, fremde Quelle unberuehrt', async () => {
    stub.twins.mockResolvedValue(new Map([['q1', twin({ freigegebene_bilder: '["img-0.jpeg"]' })]]))
    const r = await aufruf('intern', true)
    if (r.ergebnis !== 'gewechselt') throw new Error('erwartet: gewechselt')
    expect(stub.reihenfolge).toEqual(['twins', 'lesersicht', 'loeschen', 'loeschen'])
    const tote = stub.schreibe.mock.calls[0][0].tote as Set<string>
    expect([...tote].sort()).toEqual(['https://ablage.example/lib/books/q1/a.pdf', 'https://ablage.example/lib/books/q1/aaaa.jpeg'])
    expect(stub.schreibe.mock.calls[0][0].neu).toBe('intern')
    expect([...stub.ablage.keys()].sort()).toEqual([`lib/books/q1/${calculateImageHash(BILD)}.jpeg`, 'lib/books/q2/fremd.jpeg'])
    expect(r.medienablage).toMatchObject({ stand: 'geprueft', geloescht: 2, fehler: [] })
    expect(r.medienablage?.behalten).toEqual([`lib/books/q1/${calculateImageHash(BILD)}.jpeg`])
  })

  it('Twins scheitern (Drift): nichts geloescht', async () => {
    stub.twins.mockResolvedValue(new Map([['q1', twin({})]]))
    stub.schreibe.mockRejectedValue(new Error('Drift'))
    await expect(aufruf('intern', true)).rejects.toThrow('Drift')
    expect(stub.ablage.size).toBe(4)
    expect(stub.lesersicht).not.toHaveBeenCalled()
  })

  it('ohne Medienablage: kein Loeschen, Hinweis statt Stille', async () => {
    stub.twins.mockResolvedValue(new Map([['q1', twin({})]]))
    stub.konfig.mockReturnValue(null)
    const r = await aufruf('intern', true)
    if (r.ergebnis !== 'gewechselt') throw new Error('erwartet: gewechselt')
    expect(r.medienablage?.stand).toBe('nicht-eingerichtet')
    expect(r.hinweise[0]).toMatch(/keine Medienablage/)
    expect(stub.ablage.size).toBe(4)
  })

  it('intern → öffentlich: keine Ablage, Lesersicht folgt, Cover-Hinweis ohne Cover', async () => {
    stub.twins.mockResolvedValue(new Map([['q1', twin({ freigabe: 'intern' }, { freigabe: 'intern' })]]))
    const r = await aufruf('oeffentlich', false)
    if (r.ergebnis !== 'gewechselt') throw new Error('erwartet: gewechselt')
    expect(stub.schreibe.mock.calls[0][0]).toMatchObject({ neu: 'oeffentlich' })
    expect((stub.schreibe.mock.calls[0][0].tote as Set<string>).size).toBe(0)
    expect(stub.reihenfolge).toEqual(['twins', 'lesersicht'])
    expect(r.medienablage).toBeUndefined()
    expect(r.hinweise[0]).toMatch(/kein Cover/)
    expect(stub.ablage.size).toBe(4)
  })

  it('öffentlich → öffentlich (Bestand ohne Feld): abgewiesen, nichts geaendert', async () => {
    stub.twins.mockResolvedValue(new Map([['q1', twin({})]]))
    await expect(aufruf('oeffentlich', true)).rejects.toThrow(/schon „Öffentlich“/)
    expect(stub.schreibe).not.toHaveBeenCalled()
    expect(stub.ablage.size).toBe(4)
  })
})
