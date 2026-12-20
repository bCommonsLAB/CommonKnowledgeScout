/**
 * @fileoverview Suchindex-Setup darf nicht am Lese-Cache haengen (Befund 16.10.2026).
 *
 * Eine neue Library, deren Galerie vor dem ersten Ingest gelesen wurde
 * (getCollectionOnly fuellt den Collection-Cache), bekam beim Ingest keinen
 * `vector_search_idx` — der Story-Modus fand dann nichts.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { Library } from '@/types/library'

const state = vi.hoisted(() => ({ searchIndexes: [] as Array<{ name: string }> }))

const col = vi.hoisted(() => ({
  collectionName: 'doc_meta__lib-neu',
  createIndex: vi.fn(async () => 'ok'),
  listSearchIndexes: vi.fn(() => ({ toArray: async () => state.searchIndexes })),
  db: {
    databaseName: 'test',
    command: vi.fn(async (cmd: { createSearchIndexes?: string; indexes?: Array<{ name: string }> }) => {
      if (cmd.createSearchIndexes) state.searchIndexes.push({ name: cmd.indexes?.[0]?.name ?? '' })
      return { ok: 1 }
    }),
  },
}))

vi.mock('@/lib/mongodb-service', () => ({ getCollection: vi.fn(async () => col) }))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { getCollectionOnly, getVectorCollection, VECTOR_SEARCH_INDEX_NAME } from '@/lib/repositories/vector-repo'

const library = { id: 'lib-neu', label: 'Neu', type: 'nextcloud', path: '/', isEnabled: true, config: {} } as unknown as Library

describe('getVectorCollection: Index-Setup trotz vorherigem Lesezugriff', () => {
  beforeEach(() => {
    state.searchIndexes = []
    vi.clearAllMocks()
    vi.spyOn(console, 'log').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('legt den Suchindex an, auch wenn getCollectionOnly die Collection schon geholt hat', async () => {
    await getCollectionOnly('doc_meta__lib-neu') // Lesepfad (Galerie) zuerst

    // ensureVectorSearchIndex wartet nach dem Anlegen 3 s auf Atlas (echte Uhr)
    await getVectorCollection('doc_meta__lib-neu', 2048, library)

    const creates = col.db.command.mock.calls.filter(([c]) => 'createSearchIndexes' in (c as object))
    expect(creates).toHaveLength(1)
    expect(state.searchIndexes.map((i) => i.name)).toEqual([VECTOR_SEARCH_INDEX_NAME])
  }, 10_000)

  it('fuehrt das Setup je Prozess nur einmal aus', async () => {
    const callsVorher = col.db.command.mock.calls.length
    await getVectorCollection('doc_meta__lib-neu', 2048, library)
    expect(col.db.command.mock.calls.length).toBe(callsVorher)
    expect(col.createIndex).not.toHaveBeenCalled()
  })

  // Welle Q1-Sichtbarkeit (Befund 20.12.2026): Name allein reichte, die Dimension wurde nie verglichen.
  it('scheitert laut, wenn der vorhandene Index eine andere Dimension hat', async () => {
    state.searchIndexes = [{
      name: VECTOR_SEARCH_INDEX_NAME,
      latestDefinition: { mappings: { dynamic: true, fields: { embedding: { type: 'knnVector', dimensions: 2048 } } } },
    } as unknown as { name: string }]
    vi.spyOn(console, 'error').mockImplementation(() => undefined)

    await expect(getVectorCollection('doc_meta__lib-cpr', 1024, library))
      .rejects.toThrow(/hat 2048 Dimensionen, die Library-Konfiguration verlangt 1024/)
    // Nichts neu angelegt, nichts still ersetzt.
    expect(col.db.command.mock.calls.filter(([c]) => 'createSearchIndexes' in (c as object))).toHaveLength(0)
  })

  it('prueft neu, wenn sich die Dimension im laufenden Prozess aendert', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    state.searchIndexes = [{
      name: VECTOR_SEARCH_INDEX_NAME,
      latestDefinition: { mappings: { dynamic: true, fields: { embedding: { type: 'knnVector', dimensions: 1024 } } } },
    } as unknown as { name: string }]
    await getVectorCollection('doc_meta__lib-wechsel', 1024, library)
    const listenVorher = col.listSearchIndexes.mock.calls.length

    await expect(getVectorCollection('doc_meta__lib-wechsel', 2048, library)).rejects.toThrow(/hat 1024 Dimensionen/)
    expect(col.listSearchIndexes.mock.calls.length).toBeGreaterThan(listenVorher)
  })
})
