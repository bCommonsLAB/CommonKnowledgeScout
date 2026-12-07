/**
 * Erzeugte Webseiten (`detailViewType: website`) sind keine Quelle einer
 * Antwort — sie fallen schon bei der Suche heraus.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const repo = vi.hoisted(() => ({ findWebsiteFileIds: vi.fn(async (): Promise<string[]> => []) }))
vi.mock('@/lib/repositories/website-file-ids', () => ({ findWebsiteFileIds: repo.findWebsiteFileIds }))

import { applyWebsiteExclusionToChunkFilter, filterOhneWebseiten } from '@/lib/chat/website-ausschluss'
import { f, type IndexFilter } from '@/lib/repositories/index-filter'
import { inMongoFilter } from '@/lib/repositories/index-filter-mongo'

const ORT = { libraryId: 'lib', sammlung: 'vectors__x' }
/** fileId-Teil des MongoDB-Filters (Welle P6: dasselbe Objekt wie vorher). */
const fileIdNach = (filter: IndexFilter, webseiten: string[]) => inMongoFilter(filterOhneWebseiten(filter, webseiten)).fileId

beforeEach(() => vi.clearAllMocks())

describe('filterOhneWebseiten', () => {
  it('ohne Webseiten bleibt der Filter, wie er ist', () => {
    const ohne: IndexFilter = []
    expect(filterOhneWebseiten(ohne, [])).toBe(ohne)
    expect(fileIdNach([f.einer('fileId', ['a'])], [])).toEqual({ $in: ['a'] })
  })

  it('ohne fileId-Filter: Ausschluss der Webseiten', () => {
    expect(fileIdNach([f.gleich('libraryId', 'lib')], ['w1', 'w2'])).toEqual({ $nin: ['w1', 'w2'] })
  })

  it('Einschluss wird um die Webseiten gekuerzt', () => {
    expect(fileIdNach([f.einer('fileId', ['a', 'w1', 'b'])], ['w1'])).toEqual({ $in: ['a', 'b'] })
    expect(fileIdNach([f.gleich('fileId', 'a')], ['w1'])).toBe('a')
    expect(fileIdNach([f.gleich('fileId', 'w1')], ['w1'])).toEqual({ $in: [] })
  })

  it('Ausschluss wird erweitert, ohne Doppelte', () => {
    expect(fileIdNach([f.keiner('fileId', ['x', 'w1'])], ['w1', 'w2'])).toEqual({ $nin: ['x', 'w1', 'w2'] })
  })

  it('unbekannte Form wirft (kein stilles Ueberschreiben)', () => {
    expect(() => filterOhneWebseiten([f.ungleich('fileId', 'a')], ['w1'])).toThrow(/unbekannte Form/)
    expect(() => filterOhneWebseiten([f.einer('fileId', [1])], ['w1'])).toThrow(/keine Liste von Texten/)
    expect(() => filterOhneWebseiten([f.gleich('fileId', 'a'), f.einer('fileId', ['b'])], ['w1'])).toThrow(/mehrere fileId/)
  })

  it('liefert einen neuen Filter und laesst den alten stehen', () => {
    const alt: IndexFilter = [f.einer('fileId', ['a', 'w1'])]
    const neu = filterOhneWebseiten(alt, ['w1'])
    expect(neu).not.toBe(alt)
    expect(inMongoFilter(alt)).toEqual({ fileId: { $in: ['a', 'w1'] } })
  })
})

describe('applyWebsiteExclusionToChunkFilter', () => {
  it('schliesst die Webseiten der Library aus, in-place', async () => {
    repo.findWebsiteFileIds.mockResolvedValueOnce(['w1'])
    const filter: IndexFilter = [f.gleich('libraryId', 'lib'), f.ungleich('publicationStatus', 'draft')]
    const r = await applyWebsiteExclusionToChunkFilter(filter, ORT)
    expect(r).toBe(filter)
    expect(inMongoFilter(filter)).toEqual({ libraryId: 'lib', publicationStatus: { $ne: 'draft' }, fileId: { $nin: ['w1'] } })
    expect(repo.findWebsiteFileIds).toHaveBeenCalledWith(ORT)
  })

  it('Library ohne Webseiten: kein fileId-Feld im Filter', async () => {
    const filter: IndexFilter = [f.gleich('libraryId', 'lib')]
    await applyWebsiteExclusionToChunkFilter(filter, ORT)
    expect(inMongoFilter(filter)).toEqual({ libraryId: 'lib' })
  })
})
