/** Liste „Reste geloeschter Dateien“: nur, was nachweislich fehlt; Verschobenes, Uebergebenes und Unklares nie. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Library } from '@/types/library'
import { speicher } from './quelle-loeschen.fixtures'

interface Twin { sourceId: string; sourceName: string; updatedAt?: Date; sourceContentHash?: string; sourceSize?: number }
const h = vi.hoisted(() => ({ twins: [] as Twin[], index: [] as Array<{ fileId: string; fileName?: string }>, jobs: [] as Array<{ sourceId: string; name: string | null; zuletzt: Date }> }))
vi.mock('@/lib/repositories/bestand-zaehlen', () => ({ zaehleTwinBestand: async () => h.twins, leseIngestierteFileIds: async () => h.index.map((i) => i.fileId) }))
vi.mock('@/lib/repositories/external-jobs-wartung-repo', () => ({ findeQuellenMitAuftragsInhalt: async () => h.jobs }))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: () => ({}) }))
vi.mock('@/lib/repositories/vector-repo', () => ({ getByFileIds: async (_o: unknown, ids: string[]) => new Map(h.index.filter((i) => ids.includes(i.fileId)).map((i) => [i.fileId, i])) }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({ getShadowTwinsBySourceIds: async ({ sourceIds }: { sourceIds: string[] }) => new Map(h.twins.filter((t) => sourceIds.includes(t.sourceId)).map((t) => [t.sourceId, t])) }))
vi.mock('@/lib/repositories/shadow-twin-suche', () => ({ findeQuellKandidaten: async ({ hashes }: { hashes: string[] }) => h.twins.filter((t) => t.sourceContentHash && hashes.includes(t.sourceContentHash)) }))
vi.mock('@/lib/quelle-loeschen/spuren-entfernen', () => ({ grundAus: (e: unknown) => (e instanceof Error ? e.message : String(e)) }))

import { findeReste } from '@/lib/quelle-loeschen/reste'
import { ausserhalbDerLibrary } from '@/lib/storage/library-grenze'
import { durchlaufeSpeicher } from '@/lib/quelle-loeschen/speicher-durchgang'

const library = { id: 'lib' } as Library
const TAG = (n: number) => new Date(Date.UTC(2026, 10, n))
const lauf = (s: ReturnType<typeof speicher>) => findeReste({ library, provider: s.provider })
const basis = () => speicher([['ordner', 'root', 'Ordner', 'folder'], ['tief', 'ordner', '_Alt', 'folder'], ['da', 'root', 'da.pdf']])

beforeEach(() => {
  h.twins = [{ sourceId: 'da', sourceName: 'da.pdf' }]
  h.index = []
  h.jobs = []
})

describe('findeReste', () => {
  it('nennt fehlende Quellen aus Twin, Index und Auftraegen, juengste zuerst', async () => {
    h.twins.push({ sourceId: 'w1', sourceName: 'weg.pdf', updatedAt: TAG(1) })
    h.index = [{ fileId: 'da' }, { fileId: 'w1' }, { fileId: 'w2', fileName: 'nur-index.md' }]
    h.jobs = [{ sourceId: 'da', name: 'da.pdf', zuletzt: TAG(9) }, { sourceId: 'w3', name: null, zuletzt: TAG(3) }]
    expect(await lauf(basis())).toEqual({
      sicher: true, vielleichtVerschoben: [], uebergeben: 0, unklar: 0,
      reste: [
        { sourceId: 'w3', name: null, zuletzt: TAG(3).toISOString() }, { sourceId: 'w1', name: 'weg.pdf', zuletzt: TAG(1).toISOString() },
        { sourceId: 'w2', name: 'nur-index.md', zuletzt: null },
      ],
    })
  })

  it('verschoben (Name), umbenannt (Quellkennung oder Groesse) und uebergeben gehoeren nicht dazu', async () => {
    const s = basis()
    const lege = (id: string, name: string, size = 1) => s.items.set(id, { id, parentId: 'tief', type: 'file', metadata: { name, size, modifiedAt: TAG(1), mimeType: '' } })
    lege('n1', 'Verschoben.PDF')
    lege('n2', 'neuer name.pdf')
    lege('n3', 'anders.mp3', 4711)
    lege('n4', 'Verweis – gegeben.pdf.md')
    h.twins.push(
      { sourceId: 'a1', sourceName: 'verschoben.pdf' }, { sourceId: 'a2', sourceName: 'alter name.pdf', sourceContentHash: 'H' }, { sourceId: 'n2', sourceName: 'neuer name.pdf', sourceContentHash: 'H' },
      { sourceId: 'a3', sourceName: 'ton.mp3', sourceSize: 4711 }, { sourceId: 'a4', sourceName: 'gegeben.pdf' }, { sourceId: 'a5', sourceName: 'bild.png', sourceSize: 4711 },
    )
    expect(await lauf(s)).toMatchObject({
      reste: [{ sourceId: 'a5' }], uebergeben: 1,
      vielleichtVerschoben: [{ name: 'verschoben.pdf', ort: '/Ordner/_Alt/Verschoben.PDF' }, { name: 'alter name.pdf', ort: '/Ordner/_Alt/neuer name.pdf' }, { name: 'ton.mp3', ort: '/Ordner/_Alt/anders.mp3' }],
    })
  })

  it('leerer Speicher oder ein unlesbarer Ordner: nichts anbieten, Grund nennen', async () => {
    h.twins.push({ sourceId: 'w1', sourceName: 'weg.pdf' })
    expect(await lauf(speicher([]))).toEqual({ sicher: false, grund: expect.stringMatching(/nicht richtig verbunden/) })
    const s = basis()
    const liste = s.provider.listItemsById.getMockImplementation()
    s.provider.listItemsById.mockImplementation(async (id: string) => { if (id === 'tief') throw new Error('Zeit abgelaufen'); return liste!(id) })
    expect(await lauf(s)).toEqual({ sicher: false, grund: expect.stringMatching(/Zeit abgelaufen/) })
    await expect(durchlaufeSpeicher(basis().provider, 2)).rejects.toThrow(/nicht ganz gelesen/)
  })

  it('nur ein ausdrueckliches „nicht gefunden“ zaehlt', async () => {
    h.twins.push({ sourceId: 'w1', sourceName: 'weg.pdf' }, { sourceId: 'w2', sourceName: 'weg2.pdf' })
    const s = basis()
    s.provider.getItemById.mockImplementation(async (id: string) => {
      if (s.items.has(id)) return s.items.get(id)!
      throw id === 'w3' ? ausserhalbDerLibrary('test') : Object.assign(new Error('x'), id === 'w2' ? { status: 401 } : { status: 404 })
    })
    // w3 liegt ausserhalb des Library-Ordners, die Pfad-Kennung stammt aus einem anderen Speicher.
    h.twins.push({ sourceId: 'w3', sourceName: 'weg3.pdf' }, { sourceId: Buffer.from('Alt/weg4.pdf').toString('base64'), sourceName: 'weg4.pdf' })
    expect(await lauf(s)).toMatchObject({ reste: [{ sourceId: 'w1' }], unklar: 3 })
  })

  it('findet der Speicher auch Vorhandenes nicht, bietet die Liste nichts an', async () => {
    h.twins.push({ sourceId: 'w1', sourceName: 'weg.pdf' })
    const s = basis()
    s.provider.getItemById.mockRejectedValue(Object.assign(new Error('x'), { status: 404 }))
    expect(await lauf(s)).toEqual({ sicher: false, grund: expect.stringMatching(/auch vorhandene Dateien nicht/) })
  })
})
