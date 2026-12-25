/**
 * Bewusstes Loeschen einer Quelle nimmt Twin, Index, Medien und Segmente mit,
 * oder nennt, was uebrig blieb (shadow-twin-contracts §10).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Library } from '@/types/library'
import { medienablage, speicher } from './quelle-loeschen.fixtures'

const h = vi.hoisted(() => ({
  twins: new Map<string, Record<string, unknown>>(),
  index: new Map<string, Record<string, unknown>>(),
  segmente: new Set<string>(),
  blobs: new Set<string>(),
  sammeldateien: [] as Array<{ sourceId: string; sourceName: string }>,
  auffrischung: vi.fn(async () => 'eingereiht'),
  indexFehler: null as Error | null,
}))
const auswahl = (m: Map<string, unknown>, ids: string[]) => new Map(ids.filter((i) => m.has(i)).map((i) => [i, m.get(i)]))

vi.mock('@/lib/repositories/shadow-twin-repo', () => ({
  getShadowTwinsBySourceIds: async (a: { sourceIds: string[] }) => auswahl(h.twins, a.sourceIds),
  deleteShadowTwinBySourceId: async (_l: string, id: string) => { h.twins.delete(id) },
}))
vi.mock('@/lib/repositories/vector-repo', () => ({
  getByFileIds: async (_o: unknown, ids: string[]) => auswahl(h.index, ids),
  deleteVectorsByFileId: async (_o: unknown, id: string) => {
    if (h.indexFehler) throw h.indexFehler
    h.index.delete(id)
  },
}))
vi.mock('@/lib/repositories/transcript-segments-repo', () => ({
  deleteTranscriptSegments: async (_l: string, id: string) => { h.segmente.delete(id) },
  getTranscriptSegments: async (a: { sourceId: string }) => (h.segmente.has(a.sourceId) ? {} : null),
}))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: () => ({ libraryId: 'lib', sammlung: 's' }) }))
vi.mock('@/lib/repositories/shadow-twin-sammeldatei', () => ({ findeSammeldateienMitQuelle: async () => h.sammeldateien }))
vi.mock('@/lib/repositories/bestand-zaehlen', () => ({
  zaehleTwinBestand: async () => [...h.twins.keys()].map((sourceId) => ({ sourceId })),
  leseIngestierteFileIds: async () => [...h.index.keys()],
}))
vi.mock('@/lib/external-jobs/teppich-auffrischung', () => ({ fordereTeppichAuffrischungNachArbeit: h.auffrischung }))
vi.mock('@/lib/media/medienablage-der-library', () => ({ verlangeMedienablageDieserInstanz: async () => undefined }))
vi.mock('@/lib/media/create-media-store', () => ({
  resolveMediaConfig: () => ({ mode: 'lokal', containerName: 'lokal' }),
  createMediaStore: () => medienablage(h.blobs),
}))

import { loescheQuelle } from '@/lib/quelle-loeschen/quelle-loeschen'
import { loescheVerwaistenTwin } from '@/lib/quelle-loeschen/verwaister-twin'

const BASE = { library: { id: 'lib', config: {} } as unknown as Library, userEmail: 'person@example.org' }

function erschlossen(id: string, name: string, bild = `${id}.png`, parentId = 'root') {
  h.twins.set(id, { sourceId: id, sourceName: name, parentId, artifacts: { transcript: { markdown: `Text ![](${bild})` } } })
  h.index.set(id, { fileId: id })
  h.segmente.add(id)
  h.blobs.add(`lib/books/${id.toLowerCase().slice(0, 63)}/${bild}`)
}
const bestand = () => ({ twins: [...h.twins.keys()], index: [...h.index.keys()], segmente: [...h.segmente], blobs: [...h.blobs] })

beforeEach(() => {
  for (const m of [h.twins, h.index, h.segmente, h.blobs]) m.clear()
  h.sammeldateien = []
  h.indexFehler = null
  vi.clearAllMocks()
})

describe('loescheQuelle', () => {
  it('Datei: Twin, Index, Medien, Segmente, Twin-Ordner und Medien-Kopie sind weg; andere Quellen bleiben', async () => {
    erschlossen('q1', 'a.pdf')
    erschlossen('q2', 'b.pdf')
    const { items, provider } = speicher([
      ['q1', 'root', 'a.pdf'], ['t1', 'root', '_a.pdf', 'folder'], ['t1x', 't1', 'a.md'], ['q2', 'root', 'b.pdf'],
      ['ks', 'root', '.knowledgescout', 'folder'], ['m', 'ks', 'medien', 'folder'], ['bk', 'm', 'books', 'folder'],
      ['mq', 'bk', 'q1', 'folder'], ['kopie', 'mq', 'q1.png'],
    ])
    const e = await loescheQuelle({ ...BASE, provider, itemId: 'q1' })
    expect(e).toMatchObject({ twins: 1, indexEintraege: 1, medien: 1, uebrig: [] })
    expect(bestand()).toEqual({ twins: ['q2'], index: ['q2'], segmente: ['q2'], blobs: ['lib/books/q2/q2.png'] })
    expect([...items.keys()].filter((id) => ['q1', 't1', 't1x', 'kopie'].includes(id))).toEqual([])
    expect(h.auffrischung).toHaveBeenCalledTimes(1)
  })

  it('Ordner: jede Quelle darin, auch in Unterordnern mit _; Dateien ohne Twin zaehlen nicht', async () => {
    erschlossen('q1', 'a.pdf')
    erschlossen('q2', 'b.pdf')
    erschlossen('q3', 'c.pdf')
    const { provider } = speicher([
      ['o', 'root', 'Ordner', 'folder'], ['q1', 'o', 'a.pdf'], ['t1', 'o', '_a.pdf', 'folder'], ['t1x', 't1', 'a.md'],
      ['u', 'o', '_Ablage', 'folder'], ['q2', 'u', 'b.pdf'], ['n', 'o', 'notiz.txt'], ['q3', 'root', 'c.pdf'],
    ])
    expect(await loescheQuelle({ ...BASE, provider, itemId: 'o' })).toMatchObject({ twins: 2, indexEintraege: 2, uebrig: [] })
    expect(bestand().twins).toEqual(['q3'])
    expect(provider.listItemsById).not.toHaveBeenCalledWith('t1')
  })

  it('Scheitert der Speicher oder ist der Ordner nicht lesbar, bleibt alles stehen', async () => {
    erschlossen('q1', 'a.pdf')
    const { provider } = speicher([['o', 'root', 'Ordner', 'folder'], ['q1', 'o', 'a.pdf']])
    const vorher = bestand()
    provider.deleteItem.mockRejectedValueOnce(new Error('gesperrt'))
    await expect(loescheQuelle({ ...BASE, provider, itemId: 'q1' })).rejects.toThrow('gesperrt')
    provider.deleteItem.mockClear()
    provider.listItemsById.mockRejectedValueOnce(new Error('Netz weg'))
    await expect(loescheQuelle({ ...BASE, provider, itemId: 'o' })).rejects.toThrow('Netz weg')
    expect(provider.deleteItem).not.toHaveBeenCalled()
    expect(bestand()).toEqual(vorher)
  })

  it('Ein gescheiterter Schritt steht in uebrig, die anderen laufen trotzdem', async () => {
    erschlossen('q1', 'a.pdf')
    h.sammeldateien = [{ sourceId: 's', sourceName: 'Sammlung.md' }]
    h.indexFehler = new Error('Index weg')
    const { provider } = speicher([['q1', 'root', 'a.pdf']])
    const e = await loescheQuelle({ ...BASE, provider, itemId: 'q1' })
    expect(e.uebrig).toEqual([{ sourceId: 'q1', name: 'a.pdf', was: 'index', grund: 'Index weg' }])
    expect(e.hinweise.join(' ')).toMatch(/Sammlung\.md/)
    expect(bestand()).toEqual({ twins: [], index: ['q1'], segmente: [], blobs: [] })
  })

  it('Artefakt im Twin-Ordner loeschen laesst den Twin der Quelle stehen', async () => {
    erschlossen('q1', 'a.pdf')
    const { provider } = speicher([['q1', 'root', 'a.pdf'], ['t1', 'root', '_a.pdf', 'folder'], ['t1x', 't1', 'a.md']])
    await loescheQuelle({ ...BASE, provider, itemId: 't1x' })
    await loescheQuelle({ ...BASE, provider, itemId: 't1' })
    expect(bestand()).toEqual({ twins: ['q1'], index: ['q1'], segmente: ['q1'], blobs: ['lib/books/q1/q1.png'] })
  })

  it('Geteilter Medienordner: fremde und unklare Dateien bleiben, unklare werden gemeldet', async () => {
    const lang = 'x'.repeat(70)
    erschlossen(`${lang}1`, 'a.pdf', 'nur-a.png')
    erschlossen(`${lang}2`, 'b.pdf', 'nur-b.png')
    const ordner = `lib/books/${'x'.repeat(63)}`
    h.blobs.add(`${ordner}/unklar.png`)
    const { provider } = speicher([[`${lang}1`, 'root', 'a.pdf'], [`${lang}2`, 'root', 'b.pdf']])
    const e = await loescheQuelle({ ...BASE, provider, itemId: `${lang}1` })
    expect([...h.blobs].sort()).toEqual([`${ordner}/nur-b.png`, `${ordner}/unklar.png`])
    expect(e.uebrig.map((u) => u.grund)).toEqual([expect.stringMatching(/unklar\.png.*mehrerer Quellen/)])
  })

  it('lehnt den Hauptordner ab', async () => {
    const { provider } = speicher([['q1', 'root', 'a.pdf']])
    await expect(loescheQuelle({ ...BASE, provider, itemId: 'root' })).rejects.toThrow(/Hauptordner/)
    expect(provider.deleteItem).not.toHaveBeenCalled()
  })
})

describe('loescheVerwaistenTwin', () => {
  const lauf = (provider: ReturnType<typeof speicher>['provider'], nurVorschau = false) =>
    loescheVerwaistenTwin({ ...BASE, provider, sourceId: 'weg', nurVorschau })

  it('Vorschau aendert nichts; danach ist alles weg, auch der Twin-Ordner', async () => {
    erschlossen('weg', 'alt.m4a')
    const { items, provider } = speicher([['andere', 'root', 'x.md'], ['tw', 'root', '_alt.m4a', 'folder']])
    const vorher = bestand()
    expect(await lauf(provider, true)).toMatchObject({ vorschau: true, sourceName: 'alt.m4a', transkript: true, imIndex: true, twinOrdner: true })
    expect(bestand()).toEqual(vorher)
    expect(await lauf(provider)).toMatchObject({ twins: 1, indexEintraege: 1, medien: 1, twinOrdnerGeloescht: true, uebrig: [] })
    expect(bestand()).toEqual({ twins: [], index: [], segmente: [], blobs: [] })
    expect(items.has('tw')).toBe(false)
  })

  it('lehnt ab: Quelle noch da, unklare Antwort, leerer Speicher, nichts gespeichert', async () => {
    erschlossen('weg', 'alt.m4a')
    const vorher = bestand()
    await expect(lauf(speicher([['weg', 'root', 'alt.m4a']]).provider)).rejects.toThrow(/noch im Speicher/)
    const { provider } = speicher([['andere', 'root', 'x.md']])
    provider.getItemById.mockRejectedValueOnce(Object.assign(new Error('Datei nicht gefunden? Anmeldung abgelaufen'), { code: 'AUTH_ERROR' }))
    await expect(lauf(provider)).rejects.toThrow(/nicht sicher/)
    await expect(lauf(speicher([]).provider)).rejects.toThrow(/leer oder nicht richtig verbunden/)
    expect(bestand()).toEqual(vorher)
    await expect(loescheVerwaistenTwin({ ...BASE, provider, sourceId: 'unbekannt', nurVorschau: false })).rejects.toThrow(/weder Twin noch/)
  })

  it('laesst den Twin-Ordner stehen, wenn eine gleichnamige Datei zurueck ist', async () => {
    erschlossen('weg', 'alt.m4a')
    const { items, provider } = speicher([['neu', 'root', 'alt.m4a'], ['tw', 'root', '_alt.m4a', 'folder']])
    await lauf(provider)
    expect(items.has('tw')).toBe(true)
    expect(h.twins.size).toBe(0)
  })
})
