/**
 * Stufe 2 (ADR 0015): Index seitenweise aus dem Ordner aufbauen — Ingest mit
 * der Einbettung aus der Datei, Herausnehmen, Fehler je Zeile, Pruefen schreibt nichts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({
  listeTwinFamilien: vi.fn(), ladeIndexStaende: vi.fn(), vermerkeAufbau: vi.fn(), deleteVectorsByFileId: vi.fn(),
  upsertMarkdown: vi.fn(), befundeDokument: vi.fn(), teppich: vi.fn(),
}))
vi.mock('@/lib/repositories/twin-familien-seite', () => ({ listeTwinFamilien: stub.listeTwinFamilien }))
vi.mock('@/lib/repositories/index-aufbau-vermerk', () => ({ ladeIndexStaende: stub.ladeIndexStaende, vermerkeAufbau: stub.vermerkeAufbau }))
vi.mock('@/lib/repositories/vector-repo', () => ({ deleteVectorsByFileId: stub.deleteVectorsByFileId, getVectorCollectionName: () => 'vektoren' }))
vi.mock('@/lib/chat/ingestion-service', () => ({ IngestionService: { upsertMarkdown: stub.upsertMarkdown } }))
vi.mock('@/lib/external-jobs/teppich-auffrischung', () => ({ fordereTeppichAuffrischungNachArbeit: stub.teppich }))
vi.mock('@/lib/library/aufbau-dokument', () => ({ befundeDokument: stub.befundeDokument }))
vi.mock('@/lib/library/embedding-bestand', () => ({
  embeddingModellDerLibrary: () => ({ anbieter: 'voyage', modell: 'm', dimension: 2, dateiName: 'emb-voyage-m.bin' }),
}))

import { baueIndexAusVerzeichnis } from '@/lib/library/aufbau-index'
import type { Library } from '@/types/library'

const library = { id: 'lib-1' } as unknown as Library
const familie = (sourceId: string) => ({ sourceId, sourceName: `${sourceId}.pdf`, parentId: 'eltern' })
const plan = { vorlage: 'v', sprache: 'de', twinMarkdown: 'md', twinOrdnerId: 'ordner', einbettung: { chunks: [] }, dateiStand: 'a:b', publication: null, indexedAt: '2026-03-01T00:00:00.000Z' }

describe('baueIndexAusVerzeichnis', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    stub.listeTwinFamilien.mockResolvedValue({ familien: [familie('a'), familie('b'), familie('c'), familie('d')], weiterAb: 'd' })
    stub.ladeIndexStaende.mockResolvedValue(new Map())
    stub.upsertMarkdown.mockResolvedValue({ chunksUpserted: 3 })
    stub.befundeDokument.mockImplementation(async ({ doc }: { doc: { sourceId: string } }) => {
      if (doc.sourceId === 'a') return { stand: 'aufzubauen', plan }
      if (doc.sourceId === 'b') return { stand: 'herauszunehmen', grund: 'indexed: false' }
      if (doc.sourceId === 'c') return { stand: 'nicht-im-index' }
      throw new Error('kaputt')
    })
  })

  const auftrag = (schreiben: boolean) => ({ library, userEmail: 'o@x', provider: { listItemsById: vi.fn(async () => []) } as never, schreiben, anzahl: 25 })

  it('prueft ohne zu schreiben und zaehlt nicht-im-index nur', async () => {
    const lauf = await baueIndexAusVerzeichnis(auftrag(false))
    expect(lauf.zeilen.map((z) => [z.sourceId, z.stand])).toEqual([['a', 'aufzubauen'], ['b', 'herauszunehmen'], ['d', 'fehler']])
    expect(lauf.zaehler).toMatchObject({ aufzubauen: 1, herauszunehmen: 1, 'nicht-im-index': 1, fehler: 1 })
    expect(lauf.zeilen[2].fehler).toBe('kaputt')
    expect(lauf.weiterAb).toBe('d')
    expect(stub.upsertMarkdown).not.toHaveBeenCalled()
    expect(stub.deleteVectorsByFileId).not.toHaveBeenCalled()
  })

  it('baut mit der Einbettung aus der Datei auf und nimmt heraus', async () => {
    const lauf = await baueIndexAusVerzeichnis(auftrag(true))
    expect(stub.upsertMarkdown).toHaveBeenCalledTimes(1)
    const args = stub.upsertMarkdown.mock.calls[0]
    expect(args.slice(0, 5)).toEqual(['o@x', 'lib-1', 'a', 'a.pdf', 'md'])
    expect(args[5]).toMatchObject({ publication: null })
    expect(args[8]).toBe('ordner')
    expect(args[11]).toBe(plan.einbettung)
    expect(stub.vermerkeAufbau).toHaveBeenCalledWith('vektoren', 'a', { verzeichnisAufbau: 'a:b', upsertedAt: '2026-03-01T00:00:00.000Z' })
    expect(stub.deleteVectorsByFileId).toHaveBeenCalledWith('vektoren', 'b')
    expect(stub.teppich).toHaveBeenCalledTimes(1)
    expect(lauf).toMatchObject({ aufgebaut: 1, herausgenommen: 1 })
  })
})
