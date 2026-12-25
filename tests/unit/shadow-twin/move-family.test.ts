/**
 * @fileoverview Unit-Tests: Familien-Umzug (Welle 0e)
 *
 * Die REIHENFOLGE ist der Vertrag: Import (nichts verlieren) → Siblings →
 * Quelle → Mongo → alter Spiegel weg → Export (Spiegel neu). Eine Quelle ohne
 * Twins wird einfach bewegt, ohne Engine-Laeufe.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { moveFamily } from '@/lib/shadow-twin/move-family'
import type { Library } from '@/types/library'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'

const calls: string[] = []

const engineMocks = vi.hoisted(() => ({ runLibrarySync: vi.fn() }))
vi.mock('@/lib/repositories/aktions-protokoll-repo', () => ({ protokolliereAktion: vi.fn(async () => undefined), letzteLoeschung: vi.fn(async () => null) }))
vi.mock('@/lib/shadow-twin/sync-engine/run-library-sync', () => engineMocks)

const repoMocks = vi.hoisted(() => ({ getShadowTwinsBySourceIds: vi.fn() }))
vi.mock('@/lib/repositories/shadow-twin-repo', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getShadowTwinsBySourceIds: repoMocks.getShadowTwinsBySourceIds,
}))

const locationMocks = vi.hoisted(() => ({ updateShadowTwinSourceLocation: vi.fn() }))
vi.mock('@/lib/repositories/shadow-twin-location', () => locationMocks)
vi.mock('@/lib/repositories/transcript-segments-repo', () => ({ rekeyTranscriptSegments: vi.fn(async () => 0) }))

const folderMocks = vi.hoisted(() => ({ findShadowTwinFolder: vi.fn() }))
vi.mock('@/lib/storage/shadow-twin', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  findShadowTwinFolder: folderMocks.findShadowTwinFolder,
}))

const item = (id: string, name: string, type: 'file' | 'folder' = 'file', parentId = 'alt'): StorageItem =>
  ({ id, type, parentId, metadata: { name } }) as unknown as StorageItem

function makeProvider(siblings: StorageItem[], byId: Record<string, StorageItem> = {}): StorageProvider {
  // Quelle als Datei, Ordner-Ids als normale Ordner — die Twin-Schutz-Guards
  // laden Quell-Parent und Ziel per getItemById.
  const items: Record<string, StorageItem> = {
    'src-1': item('src-1', 'Besprechung.m4a'),
    alt: item('alt', 'Altordner', 'folder', 'root'),
    neu: item('neu', 'Neuordner', 'folder', 'root'),
    ...byId,
  }
  // Stabile Ids (OneDrive-artig): Umbenennen/Verschieben aendern die Id nicht.
  // Nach dem Verschieben sucht moveFamily die Quelle im Zielordner ueber ihren Namen.
  const names: Record<string, string> = {}
  const moved: Record<string, string> = {}
  return {
    getItemById: vi.fn(async (id: string) => items[id] ?? item(id, `Ordner-${id}`, 'folder', 'root')),
    listItemsById: vi.fn(async (parentId: string) =>
      Object.entries(moved).filter(([, p]) => p === parentId).length > 0
        ? Object.entries(moved).filter(([, p]) => p === parentId).map(([id, p]) => item(id, names[id] ?? items[id]?.metadata.name ?? id, 'file', p))
        : siblings),
    renameItem: vi.fn(async (id: string, n: string) => { calls.push(`rename:${id}:${n}`); names[id] = n; return item(id, n) }),
    moveItem: vi.fn(async (id: string, p: string) => { calls.push(`move:${id}:${p}`); moved[id] = p }),
    deleteItem: vi.fn(async (id: string) => { calls.push(`delete:${id}`) }),
  } as unknown as StorageProvider
}

const BASE = {
  library: {} as Library, libraryId: 'lib-1', userEmail: 'u@example.org', sourceId: 'src-1',
}

beforeEach(() => {
  calls.length = 0
  vi.clearAllMocks()
  engineMocks.runLibrarySync.mockImplementation(async (args: { preset: string }) => {
    calls.push(`sync:${args.preset}`)
    return {}
  })
  locationMocks.updateShadowTwinSourceLocation.mockImplementation(async () => { calls.push('mongo-update') })
})

describe('moveFamily — mit Twin-Familie', () => {
  it('haelt die Reihenfolge: import → siblings → quelle → mongo → spiegel weg → export', async () => {
    repoMocks.getShadowTwinsBySourceIds.mockResolvedValue(new Map([['src-1', {}]]))
    folderMocks.findShadowTwinFolder.mockResolvedValue(item('twin-1', '_Besprechung.m4a', 'folder'))
    const provider = makeProvider([item('sib-1', 'Besprechung.de.md')])

    const result = await moveFamily({ ...BASE, provider, newName: 'Team-Besprechung.m4a', newParentId: 'neu' })

    expect(calls).toEqual([
      'sync:import',
      'rename:sib-1:Team-Besprechung.de.md',
      'move:sib-1:neu',
      'rename:src-1:Team-Besprechung.m4a',
      'move:src-1:neu',
      'mongo-update',
      'delete:twin-1',
      'sync:export',
    ])
    expect(result).toMatchObject({
      imported: true, renamedSource: true, movedSource: true,
      mongoUpdated: true, oldTwinFolderDeleted: true, exported: true,
      renamedSiblings: ['Team-Besprechung.de.md'],
      // Stabile Ids: nichts umzuschluesseln, Schaufenster unberuehrt.
      newSourceId: 'src-1', sourceIdChanged: false, vectorsRekeyed: 0,
    })
    expect(locationMocks.updateShadowTwinSourceLocation).toHaveBeenCalledWith({
      libraryId: 'lib-1', sourceId: 'src-1', sourceName: 'Team-Besprechung.m4a', parentId: 'neu',
    })
  })
})

describe('moveFamily — Twin-Schutz (Contract §2, Nachzug 2026-08-21)', () => {
  it('verweigert Quellen, die IN einem Twin-Ordner liegen (Artefakte ziehen nie einzeln um)', async () => {
    repoMocks.getShadowTwinsBySourceIds.mockResolvedValue(new Map())
    folderMocks.findShadowTwinFolder.mockResolvedValue(null)
    const provider = makeProvider([], {
      'src-1': item('src-1', 'Besprechung.md', 'file', 'twin-1'),
      'twin-1': item('twin-1', '_Besprechung.m4a', 'folder', 'alt'),
    })
    await expect(moveFamily({ ...BASE, provider, newName: 'Neu.md' })).rejects.toThrow(/Twin-Ordner/)
    expect(calls).toEqual([])
  })

  it('verweigert Twin-Ordner als Umzugsziel', async () => {
    repoMocks.getShadowTwinsBySourceIds.mockResolvedValue(new Map())
    folderMocks.findShadowTwinFolder.mockResolvedValue(null)
    const provider = makeProvider([], { neu: item('neu', '_Ziel.m4a', 'folder', 'root') })
    await expect(moveFamily({ ...BASE, provider, newParentId: 'neu' })).rejects.toThrow(/kein Umzugsziel/)
    expect(calls).toEqual([])
  })

  it('verweigert Ziele, die kein existierender Ordner sind', async () => {
    repoMocks.getShadowTwinsBySourceIds.mockResolvedValue(new Map())
    folderMocks.findShadowTwinFolder.mockResolvedValue(null)
    const provider = makeProvider([], { neu: item('neu', 'Datei.pdf', 'file', 'root') })
    await expect(moveFamily({ ...BASE, provider, newParentId: 'neu' })).rejects.toThrow(/kein existierender Ordner/)
  })
})

describe('moveFamily — ohne Twins (gewoehnliche Datei)', () => {
  it('bewegt nur die Quelle, keine Engine-Laeufe, kein Mongo-Update', async () => {
    repoMocks.getShadowTwinsBySourceIds.mockResolvedValue(new Map())
    folderMocks.findShadowTwinFolder.mockResolvedValue(null)
    const provider = makeProvider([])

    const result = await moveFamily({ ...BASE, provider, newParentId: 'neu' })

    expect(calls).toEqual(['move:src-1:neu'])
    expect(result).toMatchObject({ imported: false, mongoUpdated: false, exported: false })
  })
})

describe('moveFamily — Wachen', () => {
  it('wirft ohne Ziel und bei identischem Ziel', async () => {
    repoMocks.getShadowTwinsBySourceIds.mockResolvedValue(new Map())
    folderMocks.findShadowTwinFolder.mockResolvedValue(null)
    const provider = makeProvider([])
    await expect(moveFamily({ ...BASE, provider })).rejects.toThrow(/Pflicht/)
    await expect(moveFamily({ ...BASE, provider, newName: 'Besprechung.m4a', newParentId: 'alt' }))
      .rejects.toThrow(/identisch/)
  })

  it('wirft fuer Ordner', async () => {
    const provider = makeProvider([])
    ;(provider.getItemById as ReturnType<typeof vi.fn>).mockResolvedValue(item('dir-1', 'Ordner', 'folder'))
    await expect(moveFamily({ ...BASE, provider, sourceId: 'dir-1', newParentId: 'neu' }))
      .rejects.toThrow(/nur fuer Dateien/)
  })
})

describe('moveFamily — Dateityp bleibt (Befund 16.12.2026)', () => {
  it('verweigert eine andere oder fehlende Endung, bevor etwas bewegt wird', async () => {
    repoMocks.getShadowTwinsBySourceIds.mockResolvedValue(new Map())
    folderMocks.findShadowTwinFolder.mockResolvedValue(null)
    const provider = makeProvider([])
    await expect(moveFamily({ ...BASE, provider, newName: 'Besprechung.mp3' })).rejects.toThrow(/Dateityp/)
    await expect(moveFamily({ ...BASE, provider, newName: 'Besprechung' })).rejects.toThrow(/Dateityp/)
    expect(calls).toEqual([])
  })

  it('erlaubt anderen Namen und andere Schreibweise der Endung', async () => {
    repoMocks.getShadowTwinsBySourceIds.mockResolvedValue(new Map())
    folderMocks.findShadowTwinFolder.mockResolvedValue(null)
    const provider = makeProvider([])
    await moveFamily({ ...BASE, provider, newName: 'Team-Besprechung.M4A' })
    expect(calls).toEqual(['rename:src-1:Team-Besprechung.M4A'])
  })
})
