/**
 * Alt-Reste neben der Quelle (ADR 0015, Befund 05.12.2026): melden, nur
 * entbehrliche Reste und nur auf ausdruecklichen Schalter loeschen.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ listeTwinFamilien: vi.fn() }))
vi.mock('@/lib/repositories/twin-familien-seite', () => ({ listeTwinFamilien: stub.listeTwinFamilien }))

import { gleicheAltResteAb } from '@/lib/library/alt-reste'
import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import type { StorageItem } from '@/lib/storage/types'

const ALT = new Date('2026-12-01T00:00:00Z')
const NEU = new Date('2026-12-05T00:00:00Z')
const SEITE = '---\ntitle: Seite\n---\nNeuer Text'

function datei(id: string, name: string, modifiedAt: Date, parentId = 'eltern'): StorageItem {
  return { id, parentId, type: 'file', metadata: { name, size: 1, modifiedAt, mimeType: 'text/markdown' } }
}

function familie(markdown = SEITE): ShadowTwinDocument {
  const record = { markdown, createdAt: 'x', updatedAt: 'x' }
  return {
    libraryId: 'lib-1', sourceId: 'quelle', sourceName: 'start.md', parentId: 'eltern', userEmail: 'o@x',
    artifacts: { transformation: { 'website-page': { de: record } } }, createdAt: 'x', updatedAt: 'x',
  }
}

function speicher(dateien: Record<string, string>, rest: StorageItem, kopie: StorageItem) {
  const ordner: StorageItem = { id: 'ordner', parentId: 'eltern', type: 'folder', metadata: { name: '_start.md', size: 0, modifiedAt: ALT, mimeType: '' } }
  return {
    listItemsById: vi.fn(async (id: string) => id === 'eltern'
      ? [datei('quelle', 'start.md', ALT), rest, ordner]
      : [kopie]),
    getBinary: vi.fn(async (id: string) => ({ blob: new Blob([dateien[id]]), mimeType: 'text/markdown' })),
    deleteItem: vi.fn(async () => undefined),
  }
}

const NAME = 'start.website-page.de.md'

describe('gleicheAltResteAb', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    stub.listeTwinFamilien.mockResolvedValue({ familien: [familie()], weiterAb: null })
  })

  it('meldet einen aelteren Rest als entbehrlich und loescht im Prueflauf nichts', async () => {
    const provider = speicher({ rest: '---\ntitle: Seite\n---\nAlter Text', kopie: SEITE }, datei('rest', NAME, ALT), datei('kopie', NAME, NEU, 'ordner'))
    const lauf = await gleicheAltResteAb({ libraryId: 'lib-1', provider, aufraeumen: false, anzahl: 25 })
    expect(lauf.zeilen).toEqual([expect.objectContaining({ datei: NAME, restId: 'rest', kopieId: 'kopie', inhalt: 'abweichend', entscheid: 'entbehrlich' })])
    expect(provider.deleteItem).not.toHaveBeenCalled()
    expect(lauf).toMatchObject({ familien: 1, entbehrlich: 1, geloescht: 0, weiterAb: null })
  })

  it('loescht mit aufraeumen nur den Rest, nie die Kopie', async () => {
    const provider = speicher({ rest: SEITE, kopie: SEITE }, datei('rest', NAME, NEU), datei('kopie', NAME, ALT, 'ordner'))
    const lauf = await gleicheAltResteAb({ libraryId: 'lib-1', provider, aufraeumen: true, anzahl: 25 })
    expect(lauf.zeilen[0]).toMatchObject({ inhalt: 'gleich', entscheid: 'entbehrlich', geloescht: true })
    expect(provider.deleteItem).toHaveBeenCalledTimes(1)
    expect(provider.deleteItem).toHaveBeenCalledWith('rest')
  })

  it('laesst einen juengeren, abweichenden Rest stehen (Handkorrektur?)', async () => {
    const provider = speicher({ rest: '---\ntitle: Seite\n---\nVon Hand', kopie: SEITE }, datei('rest', NAME, NEU), datei('kopie', NAME, ALT, 'ordner'))
    const lauf = await gleicheAltResteAb({ libraryId: 'lib-1', provider, aufraeumen: true, anzahl: 25 })
    expect(lauf.zeilen[0]).toMatchObject({ entscheid: 'bleibt', grund: expect.stringMatching(/juenger/) })
    expect(provider.deleteItem).not.toHaveBeenCalled()
  })

  it('laesst den Rest stehen, wenn die Kopie nicht der Datenbank entspricht', async () => {
    const provider = speicher({ rest: SEITE, kopie: SEITE }, datei('rest', NAME, ALT), datei('kopie', NAME, NEU, 'ordner'))
    stub.listeTwinFamilien.mockResolvedValue({ familien: [familie('---\ntitle: Seite\n---\nAnders')], weiterAb: null })
    const lauf = await gleicheAltResteAb({ libraryId: 'lib-1', provider, aufraeumen: true, anzahl: 25 })
    expect(lauf.zeilen[0]).toMatchObject({ entscheid: 'bleibt', grund: expect.stringMatching(/Datenbank/) })
    expect(provider.deleteItem).not.toHaveBeenCalled()
  })

  it('ohne gleichnamige Kopie im Twin-Ordner ist eine Datei neben der Quelle kein Rest (Alt-Form)', async () => {
    const provider = speicher({ rest: SEITE }, datei('rest', NAME, ALT), datei('anders', 'start.md', NEU, 'ordner'))
    const lauf = await gleicheAltResteAb({ libraryId: 'lib-1', provider, aufraeumen: true, anzahl: 25 })
    expect(lauf.zeilen).toEqual([])
  })
})
