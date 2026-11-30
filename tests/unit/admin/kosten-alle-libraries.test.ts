/** Welle K7: alle Libraries der Plattform für den Admin — Aggregation ohne Datenbank geprüft. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ getCollection: vi.fn(), aggregate: vi.fn(), toArray: vi.fn() }))
vi.mock('@/lib/mongodb-service', () => ({ getCollection: h.getCollection }))

import { alleLibrariesPipeline, findeLibraryKurz, listeAlleLibraries, listeLibraryKennungen } from '@/lib/admin/alle-libraries'

beforeEach(() => {
  vi.clearAllMocks()
  h.aggregate.mockReturnValue({ toArray: h.toArray })
  h.getCollection.mockResolvedValue({ aggregate: h.aggregate })
})

describe('alleLibrariesPipeline', () => {
  it('entpackt die Libraries, gruppiert je Kennung und filtert nicht auf öffentlich', () => {
    const pipeline = alleLibrariesPipeline()
    expect(pipeline[0]).toEqual({ $unwind: '$libraries' })
    expect(pipeline[1]).toEqual({ $match: { 'libraries.id': { $type: 'string', $ne: '' } } })
    // Vor dem Gruppieren sortiert: ohne feste Reihenfolge der Kopien waere „die erste" zufaellig (K6-Nachbesserung).
    expect(pipeline[2]).toEqual({ $sort: { _id: 1 } })
    expect(pipeline[3]).toEqual({ $group: { _id: '$libraries.id', labels: { $push: '$libraries.label' }, vektorSammlungen: { $push: '$libraries.config.chat.vectorStore.collectionName' } } })
    expect(JSON.stringify(pipeline)).not.toContain('$first')
    expect(JSON.stringify(pipeline)).not.toContain('publicPublishing')
  })
  it('schränkt mit Kennung auf genau diese Library ein', () => {
    expect(alleLibrariesPipeline('lib-a')[1]).toEqual({ $match: { 'libraries.id': 'lib-a' } })
  })
})

describe('listeAlleLibraries', () => {
  it('liefert Kennung und Namen; ein fehlender Name bleibt null', async () => {
    h.toArray.mockResolvedValue([{ _id: 'lib-a', labels: [' Beispiel A '] }, { _id: 'lib-b', labels: [''] }, { _id: 'lib-c' }])
    // Libraries ohne Namen zuerst, dann nach Name.
    await expect(listeAlleLibraries()).resolves.toEqual([
      { libraryId: 'lib-b', label: null },
      { libraryId: 'lib-c', label: null },
      { libraryId: 'lib-a', label: 'Beispiel A' },
    ])
    expect(h.aggregate).toHaveBeenCalledWith(alleLibrariesPipeline())
  })
  it('bei Kopien derselben Kennung gilt je Feld die erste Kopie, die es traegt — nie eine leere', async () => {
    h.toArray.mockResolvedValue([
      { _id: 'lib-a', labels: ['', '  ', 'Beispiel A', 'Anderer Name'], vektorSammlungen: [null, 'doc_meta__lib-a', 'doc_meta__alt'] },
      { _id: 'lib-b', labels: ['Beispiel B'], vektorSammlungen: [] },
    ])
    await expect(listeLibraryKennungen()).resolves.toEqual([
      { libraryId: 'lib-a', label: 'Beispiel A', vektorSammlung: 'doc_meta__lib-a' },
      { libraryId: 'lib-b', label: 'Beispiel B', vektorSammlung: null },
    ])
  })
})

describe('findeLibraryKurz', () => {
  it('liefert null für eine unbekannte oder leere Kennung', async () => {
    h.toArray.mockResolvedValue([])
    await expect(findeLibraryKurz('lib-x')).resolves.toBeNull()
    await expect(findeLibraryKurz(' ')).resolves.toBeNull()
    expect(h.aggregate).toHaveBeenCalledTimes(1)
  })
  it('liefert die Library zur Kennung', async () => {
    h.toArray.mockResolvedValue([{ _id: 'lib-a', labels: ['Beispiel A'] }])
    await expect(findeLibraryKurz('lib-a')).resolves.toEqual({ libraryId: 'lib-a', label: 'Beispiel A' })
  })
})
