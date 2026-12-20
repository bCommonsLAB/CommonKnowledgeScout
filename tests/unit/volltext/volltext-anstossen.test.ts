/**
 * „Volltext erschliessen" je Datei: nur Dateien mit genau einer Adresse in
 * `original_url` bekommen `requested` und einen Job; alles andere wird genannt,
 * nichts still ausgelassen (Welle Q1).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/repositories/shadow-twin-repo', () => ({
  readTranscriptRecord: (doc: { artifacts?: { transcript?: { markdown: string } } } | undefined) => doc?.artifacts?.transcript ?? null,
}))
const status: Array<{ fileId: string; status: string; grund?: string }> = []
vi.mock('@/lib/volltext/volltext-status', () => ({
  schreibeVolltextStatus: vi.fn(async (a: { fileId: string; status: string; grund?: string }) => { status.push({ fileId: a.fileId, status: a.status, grund: a.grund }) }),
}))
const enqueue = vi.fn(async (a: { source: { itemId: string } }) => ({ jobId: `job-${a.source.itemId}` }))
vi.mock('@/lib/volltext/volltext-job', () => ({ enqueueVolltextJob: (a: { source: { itemId: string } }) => enqueue(a) }))

import { HINWEIS_KEEP_NICHT_ABGELEGT, jeEintrag, markdownDateienImOrdner, stosseVolltextAn } from '@/lib/volltext/volltext-anstossen'
import type { StorageProvider } from '@/lib/storage/types'

const dateien: Record<string, string> = {
  a: '---\ntitle: A\noriginal_url: https://example.org/a.pdf\n---\nA',
  b: '---\ntitle: B\noriginal_url:\n  - https://example.org/b1.pdf\n  - https://example.org/b2.pdf\n---\nB',
  c: '---\ntitle: C\n---\nC',
  k: '---\ntitle: K\noriginal_url: https://example.org/k.pdf\noriginal_storage: keep\n---\nK',
  f: '---\ntitle: F\noriginal_url: https://example.org/f.pdf\noriginal_storage: behalten\n---\nF',
}
const provider = {
  getBinary: vi.fn(async (id: string) => ({ blob: new Blob([dateien[id]]), mimeType: 'text/markdown' })),
  listItemsById: vi.fn(async () => [
    { id: 'c', type: 'file', metadata: { name: 'c.md' } },
    { id: 'a', type: 'file', metadata: { name: 'a.md' } },
    { id: 'p', type: 'file', metadata: { name: 'p.pdf' } },
    { id: 'u', type: 'folder', metadata: { name: 'unter.md' } },
    { id: 'b', type: 'file', metadata: { name: 'b.md' } },
  ]),
} as unknown as StorageProvider

const basis = { libraryId: 'lib', userEmail: 'person@example.org', provider, libraryConfig: undefined }
const datei = (id: string, name = `${id}.md`) => ({ itemId: id, parentId: 'ordner', name })

beforeEach(() => { status.length = 0; enqueue.mockClear() })

describe('stosseVolltextAn', () => {
  it('setzt requested und reiht einen Job ein fuer eine Datei mit einer Adresse', async () => {
    const zeile = await stosseVolltextAn({ ...basis, datei: datei('a'), twin: undefined })
    expect(zeile).toEqual({ quelle: 'a.md', sourceId: 'a', jobId: 'job-a', originalUrl: 'https://example.org/a.pdf' })
    expect(status).toEqual([{ fileId: 'a', status: 'requested', grund: undefined }])
  })

  it('meldet eine Liste als Befund, schreibt nichts und startet keinen Job', async () => {
    const zeile = await stosseVolltextAn({ ...basis, datei: datei('b'), twin: undefined })
    expect(zeile.befund?.grund).toBe('liste')
    expect(status).toEqual([])
    expect(enqueue).not.toHaveBeenCalled()
  })

  it('laesst Dateien ohne original_url unberuehrt', async () => {
    expect(await stosseVolltextAn({ ...basis, datei: datei('c'), twin: undefined })).toEqual({ quelle: 'c.md', sourceId: 'c', uebersprungen: 'kein_traeger' })
    expect(status).toEqual([])
  })

  it('ueberspringt vorhandene Transkripte, ausser mit erzwingen', async () => {
    const twin = { artifacts: { transcript: { markdown: 'schon da' } } } as never
    expect((await stosseVolltextAn({ ...basis, datei: datei('a'), twin })).uebersprungen).toBe('transkript_vorhanden')
    expect((await stosseVolltextAn({ ...basis, datei: datei('a'), twin, erzwingen: true })).jobId).toBe('job-a')
  })

  it('nennt Nicht-Markdown als Befund, ohne die Datei zu lesen', async () => {
    const zeile = await stosseVolltextAn({ ...basis, datei: datei('p', 'p.pdf'), twin: undefined })
    expect(zeile.befund?.grund).toBe('keine_markdown')
  })

  it('setzt failed mit Grund, wenn das Einreihen scheitert, und wirft weiter', async () => {
    enqueue.mockRejectedValueOnce(new Error('Datenbank weg'))
    await expect(stosseVolltextAn({ ...basis, datei: datei('a'), twin: undefined })).rejects.toThrow('Datenbank weg')
    expect(status.map((s) => s.status)).toEqual(['requested', 'failed'])
    expect(status[1].grund).toBe('einreihen_gescheitert: Datenbank weg')
  })
})

describe('markdownDateienImOrdner', () => {
  it('liefert Markdown-Dateien nach Name, seitenweise', async () => {
    const erste = await markdownDateienImOrdner({ provider, folderId: 'ordner', limit: 2 })
    expect(erste.dateien.map((d) => d.name)).toEqual(['a.md', 'b.md'])
    expect(erste).toMatchObject({ gesamt: 3, naechsterCursor: '2' })
    const zweite = await markdownDateienImOrdner({ provider, folderId: 'ordner', limit: 2, cursor: '2' })
    expect(zweite.dateien.map((d) => d.name)).toEqual(['c.md'])
    expect(zweite.naechsterCursor).toBeNull()
  })

  it('lehnt einen ungueltigen cursor ab', async () => {
    await expect(markdownDateienImOrdner({ provider, folderId: 'ordner', limit: 2, cursor: 'x' })).rejects.toThrow(/cursor "x" ist ungueltig/)
  })
})

describe('jeEintrag', () => {
  it('haelt die Reihenfolge bei begrenzter Gleichzeitigkeit', async () => {
    let laufend = 0
    let hoechstens = 0
    const r = await jeEintrag([5, 1, 3, 2], 2, async (n) => {
      laufend++; hoechstens = Math.max(hoechstens, laufend)
      await new Promise((ok) => setTimeout(ok, n))
      laufend--
      return n * 10
    })
    expect(r).toEqual([50, 10, 30, 20])
    expect(hoechstens).toBe(2)
  })
})

describe('stosseVolltextAn: Ablage des Originals (Welle Q2, O-Q11)', () => {
  it('keep ausdruecklich an der Datei: Job laeuft, Hinweis „Original nicht abgelegt“', async () => {
    const zeile = await stosseVolltextAn({ ...basis, datei: datei('k'), twin: undefined })
    expect(zeile.jobId).toBe('job-k')
    expect(zeile.hinweis).toBe(HINWEIS_KEEP_NICHT_ABGELEGT)
  })

  it('keep als Library-Vorgabe: derselbe Hinweis', async () => {
    const zeile = await stosseVolltextAn({ ...basis, libraryConfig: { originalStorage: 'keep' }, datei: datei('a'), twin: undefined })
    expect(zeile.hinweis).toBe(HINWEIS_KEEP_NICHT_ABGELEGT)
  })

  it('process_only und ohne Einstellung: kein Hinweis', async () => {
    expect((await stosseVolltextAn({ ...basis, libraryConfig: { originalStorage: 'process_only' }, datei: datei('a'), twin: undefined })).hinweis).toBeUndefined()
    expect((await stosseVolltextAn({ ...basis, datei: datei('a'), twin: undefined })).hinweis).toBeUndefined()
  })

  it('ungueltiger Wert an der Datei: Befund, nichts geschrieben, kein Job', async () => {
    const zeile = await stosseVolltextAn({ ...basis, datei: datei('f'), twin: undefined })
    expect(zeile.befund?.grund).toBe('original_einstellung')
    expect(status).toEqual([])
    expect(enqueue).not.toHaveBeenCalled()
  })
})
