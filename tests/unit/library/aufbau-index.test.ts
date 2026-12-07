/**
 * Stufe 2 (ADR 0015): Index seitenweise aus dem Ordner aufbauen — Ingest mit
 * der Einbettung aus der Datei, Herausnehmen, Fehler je Zeile, Pruefen schreibt nichts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({
  listeTwinFamilien: vi.fn(), ladeIndexStaende: vi.fn(), vermerkeAufbau: vi.fn(), deleteVectorsByFileId: vi.fn(),
  upsertMarkdown: vi.fn(), befundeDokument: vi.fn(), teppich: vi.fn(), quellen: vi.fn(), medien: vi.fn(), patchDocMetaJson: vi.fn(), medienAdressen: vi.fn(),
}))
vi.mock('@/lib/library/aufbau-quellen', () => ({ vermerkeQuellenAusTwin: stub.quellen, medienAusSammeldatei: stub.medien }))
vi.mock('@/lib/repositories/twin-familien-seite', () => ({ listeTwinFamilien: stub.listeTwinFamilien }))
vi.mock('@/lib/repositories/index-aufbau-vermerk', () => ({ ladeIndexStaende: stub.ladeIndexStaende, vermerkeAufbau: stub.vermerkeAufbau }))
vi.mock('@/lib/repositories/vector-repo', () => ({ deleteVectorsByFileId: stub.deleteVectorsByFileId }))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: (lib: { id: string }) => ({ libraryId: lib.id, sammlung: 'vektoren' }) }))
vi.mock('@/lib/chat/ingestion-service', () => ({ IngestionService: { upsertMarkdown: stub.upsertMarkdown } }))
vi.mock('@/lib/external-jobs/teppich-auffrischung', () => ({ fordereTeppichAuffrischungNachArbeit: stub.teppich }))
vi.mock('@/lib/library/aufbau-dokument', () => ({ befundeDokument: stub.befundeDokument }))
vi.mock('@/lib/repositories/doc-translation-overrides-repo', () => ({ patchDocMetaJson: stub.patchDocMetaJson }))
vi.mock('@/lib/library/medien/ordner', () => ({ listeMedienImOrdner: async () => new Map() }))
vi.mock('@/lib/library/aufbau-medien', () => ({ erstelleUmschreiber: () => ({}), setzeMedienAdressen: stub.medienAdressen }))
vi.mock('@/lib/library/embedding-bestand', () => ({
  embeddingModellDerLibrary: () => ({ anbieter: 'voyage', modell: 'm', dimension: 2, dateiName: 'emb-voyage-m.bin' }),
}))

import { baueIndexAusVerzeichnis } from '@/lib/library/aufbau-index'
import type { Library } from '@/types/library'

const library = { id: 'lib-1' } as unknown as Library
const familie = (sourceId: string) => ({ sourceId, sourceName: `${sourceId}.pdf`, parentId: 'eltern' })
const plan = { vorlage: 'v', sprache: 'de', twinMarkdown: 'md', twinOrdnerId: 'ordner', einbettung: { chunks: [] }, dateiStand: 'a:b', publication: null, indexedAt: '2026-03-01T00:00:00.000Z', uebersetzungen: { stand: 'keine-datei' as const } }

describe('baueIndexAusVerzeichnis', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    stub.listeTwinFamilien.mockResolvedValue({ familien: [familie('a'), familie('b'), familie('c'), familie('d')], weiterAb: 'd' })
    stub.ladeIndexStaende.mockResolvedValue(new Map())
    stub.upsertMarkdown.mockResolvedValue({ chunksUpserted: 3 })
    stub.quellen.mockResolvedValue(2)
    stub.medien.mockResolvedValue(null)
    stub.patchDocMetaJson.mockResolvedValue(true)
    stub.medienAdressen.mockResolvedValue({ umgeschrieben: 0 })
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
    expect(stub.vermerkeAufbau).toHaveBeenCalledWith({ libraryId: 'lib-1', sammlung: 'vektoren' }, 'a', { verzeichnisAufbau: 'a:b', upsertedAt: '2026-03-01T00:00:00.000Z' })
    expect(stub.deleteVectorsByFileId).toHaveBeenCalledWith({ libraryId: 'lib-1', sammlung: 'vektoren' }, 'b')
    expect(stub.teppich).toHaveBeenCalledTimes(1)
    expect(lauf).toMatchObject({ aufgebaut: 1, herausgenommen: 1 })
  })

  it('vermerkt die Quellen der Sammeldatei vor dem Ingest', async () => {
    const lauf = await baueIndexAusVerzeichnis(auftrag(true))
    expect(stub.quellen).toHaveBeenCalledWith(expect.objectContaining({ libraryId: 'lib-1', sourceId: 'a', parentId: 'eltern', twinMarkdown: 'md' }))
    expect(stub.quellen.mock.invocationCallOrder[0]).toBeLessThan(stub.upsertMarkdown.mock.invocationCallOrder[0])
    expect(lauf.zeilen[0]).toMatchObject({ sourceId: 'a', aktion: 'aufgebaut', quellen: 2 })
  })

  it('reicht _media_files der Sammeldatei an den Ingest', async () => {
    stub.medien.mockResolvedValue(['Webcast - Cover.jpg'])
    const lauf = await baueIndexAusVerzeichnis(auftrag(true))
    expect(stub.upsertMarkdown.mock.calls[0][5]).toMatchObject({ _media_files: ['Webcast - Cover.jpg'] })
    expect(lauf.zeilen[0]).toMatchObject({ medienAusSammeldatei: 1 })
  })

  it('baut nicht auf, wenn eine Quelle im Ordner fehlt', async () => {
    stub.quellen.mockRejectedValue(new Error('Quelle(n) der Sammeldatei nicht im Ordner: x.pdf'))
    const lauf = await baueIndexAusVerzeichnis(auftrag(true))
    expect(stub.upsertMarkdown).not.toHaveBeenCalled()
    expect(lauf.zeilen[0].fehler).toMatch(/nicht im Ordner/)
  })
})
