/** Welle K7: alle Libraries der Plattform für den Admin — Aggregation ohne Datenbank geprüft. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ getCollection: vi.fn(), aggregate: vi.fn(), toArray: vi.fn() }))
vi.mock('@/lib/mongodb-service', () => ({ getCollection: h.getCollection }))

import { alleLibrariesPipeline, findeLibraryKurz, listeAlleLibraries } from '@/lib/admin/alle-libraries'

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
    expect(pipeline[2]).toEqual({ $group: { _id: '$libraries.id', label: { $first: '$libraries.label' } } })
    expect(JSON.stringify(pipeline)).not.toContain('publicPublishing')
  })
  it('schränkt mit Kennung auf genau diese Library ein', () => {
    expect(alleLibrariesPipeline('lib-a')[1]).toEqual({ $match: { 'libraries.id': 'lib-a' } })
  })
})

describe('listeAlleLibraries', () => {
  it('liefert Kennung und Namen; ein fehlender Name bleibt null', async () => {
    h.toArray.mockResolvedValue([{ _id: 'lib-a', label: ' Beispiel A ' }, { _id: 'lib-b', label: '' }, { _id: 'lib-c' }])
    await expect(listeAlleLibraries()).resolves.toEqual([
      { libraryId: 'lib-a', label: 'Beispiel A' },
      { libraryId: 'lib-b', label: null },
      { libraryId: 'lib-c', label: null },
    ])
    expect(h.aggregate).toHaveBeenCalledWith(alleLibrariesPipeline())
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
    h.toArray.mockResolvedValue([{ _id: 'lib-a', label: 'Beispiel A' }])
    await expect(findeLibraryKurz('lib-a')).resolves.toEqual({ libraryId: 'lib-a', label: 'Beispiel A' })
  })
})
