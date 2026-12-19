/**
 * Loader der verfuegbaren Medien: drei Orte (Ordner der Quelle, Twin-Ordner,
 * Fragmente), ohne doppelte Namen. Befund 19.12.2026: Bilder neben einem
 * Markdown-Artikel fehlten, sobald es einen Twin-Ordner gab.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'

const fragmente = vi.hoisted(() => ({ liste: [] as Array<Record<string, unknown>> }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({
  getShadowTwinBinaryFragments: vi.fn(async () => fragmente.liste),
}))

import { loadAvailableMediaForSource } from '@/lib/templates/available-media-loader'

function datei(id: string, name: string, parentId: string, mimeType: string): StorageItem {
  return { id, parentId, type: 'file', metadata: { name, size: 1, modifiedAt: new Date(), mimeType } } as StorageItem
}
function ordner(id: string, name: string, parentId: string): StorageItem {
  return { id, parentId, type: 'folder', metadata: { name, size: 0, modifiedAt: new Date(), mimeType: 'application/folder' } } as StorageItem
}

const QUELL_ORDNER = 'artikel-ordner'
const TWIN_ORDNER = 'twin-ordner'
const ORDNER: Record<string, StorageItem[]> = {
  [QUELL_ORDNER]: [
    datei('quelle', 'artikel.md', QUELL_ORDNER, 'text/markdown'),
    datei('b1', 'bild-01.webp', QUELL_ORDNER, 'image/webp'),
    datei('b2', 'bild-02.webp', QUELL_ORDNER, 'image/webp'),
    ordner(TWIN_ORDNER, '_artikel.md', QUELL_ORDNER),
  ],
  [TWIN_ORDNER]: [
    datei('t1', 'page_001.png', TWIN_ORDNER, 'image/png'),
    datei('t2', 'artikel.artikel-de.de.md', TWIN_ORDNER, 'text/markdown'),
    datei('t3', 'bild-01.webp', TWIN_ORDNER, 'image/webp'),
  ],
}

function provider(): StorageProvider & { listItemsById: ReturnType<typeof vi.fn> } {
  return {
    listItemsById: vi.fn(async (id: string) => ORDNER[id] ?? []),
    getItemById: vi.fn(async (id: string) => (id === 'quelle' ? ORDNER[QUELL_ORDNER][0] : null)),
  } as unknown as StorageProvider & { listItemsById: ReturnType<typeof vi.fn> }
}

describe('loadAvailableMediaForSource', () => {
  beforeEach(() => { fragmente.liste = [] })

  it('nimmt die Bilder neben der Quelle, auch wenn es einen Twin-Ordner gibt', async () => {
    const r = await loadAvailableMediaForSource({ provider: provider(), sourceItemId: 'quelle', parentId: QUELL_ORDNER, twinFolderId: TWIN_ORDNER })
    const namen = r.entries.map((e) => e.name)
    expect(namen).toContain('bild-01.webp')
    expect(namen).toContain('bild-02.webp')
  })

  it('nimmt Bilder aus dem Twin-Ordner dazu (z. B. Seitenbilder einer PDF), ohne Markdown und ohne Doppel', async () => {
    const r = await loadAvailableMediaForSource({ provider: provider(), sourceItemId: 'quelle', parentId: QUELL_ORDNER, twinFolderId: TWIN_ORDNER })
    expect(r.entries.find((e) => e.name === 'page_001.png')?.source).toBe('twin_folder')
    expect(r.entries.filter((e) => e.name === 'bild-01.webp')).toHaveLength(1)
    expect(r.entries.find((e) => e.name === 'bild-01.webp')?.source).toBe('sibling')
    expect(r.entries.map((e) => e.name)).not.toContain('artikel.artikel-de.de.md')
    expect(r.entries.map((e) => e.name)).not.toContain('_artikel.md')
  })

  it('listet den Ordner nur einmal, wenn Twin-Ordner und Ordner der Quelle gleich sind', async () => {
    const p = provider()
    await loadAvailableMediaForSource({ provider: p, sourceItemId: 'quelle', parentId: QUELL_ORDNER, twinFolderId: QUELL_ORDNER })
    expect(p.listItemsById).toHaveBeenCalledTimes(1)
  })

  it('liest den Ordner der Quelle selbst, wenn parentId fehlt', async () => {
    const r = await loadAvailableMediaForSource({ provider: provider(), sourceItemId: 'quelle' })
    expect(r.entries.map((e) => e.name)).toEqual(['bild-01.webp', 'bild-02.webp'])
  })

  it('haengt Fragmente an, ohne Vorschaubilder und ohne Namen, die schon da sind', async () => {
    fragmente.liste = [
      { name: 'img-0.jpeg', kind: 'image', mimeType: 'image/jpeg' },
      { name: 'img-0.thumb.webp', kind: 'image', variant: 'thumbnail' },
      { name: 'bild-02.webp', kind: 'image', mimeType: 'image/webp' },
      { name: 'anhang.pdf', kind: 'pdf', mimeType: 'application/pdf' },
    ]
    const r = await loadAvailableMediaForSource({ provider: provider(), libraryId: 'lib', sourceItemId: 'quelle', parentId: QUELL_ORDNER })
    const fragmentNamen = r.entries.filter((e) => e.source === 'fragment').map((e) => e.name)
    expect(fragmentNamen).toEqual(['img-0.jpeg', 'anhang.pdf'])
  })
})
