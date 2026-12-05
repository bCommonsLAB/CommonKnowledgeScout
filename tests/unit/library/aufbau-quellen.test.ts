/**
 * Stufe 2 (ADR 0015): Quellen einer Sammeldatei aus `_source_files` der Twin-Datei
 * vermerken. Befund der Probe 05.12.2026: Ohne `compositeSources` rechnete der
 * Ingest keine Anhaenge — 31 von 36 Dokumenten ohne Untertitel-Anhang.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ merke: vi.fn() }))
vi.mock('@/lib/shadow-twin/sammeldatei-abhaengigkeit', () => ({ merkeSammeldateiQuellen: stub.merke }))

import { medienAusSammeldatei, vermerkeQuellenAusTwin } from '@/lib/library/aufbau-quellen'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'

function datei(id: string, name: string, parentId: string): StorageItem {
  return { id, parentId, type: 'file', metadata: { name, size: 1, modifiedAt: new Date(), mimeType: 'text/plain' } } as StorageItem
}

const ordner: Record<string, StorageItem[]> = {
  ordner1: [datei('s1', 'Webcast.md', 'ordner1'), datei('u1', 'Webcast - Untertitel.txt', 'ordner1')],
}
const provider = { listItemsById: vi.fn(async (id: string) => ordner[id] ?? []) } as unknown as StorageProvider

function twin(frontmatter: string): string {
  return `---\ntitle: "T"\n${frontmatter}---\nText\n`
}

const auftrag = { libraryId: 'lib', userEmail: 'owner@example.com', provider, sourceId: 's1', sourceName: 'Webcast.md', parentId: 'ordner1' }

describe('vermerkeQuellenAusTwin', () => {
  beforeEach(() => stub.merke.mockReset())

  it('vermerkt die Quellen aus _source_files in ihrer Reihenfolge', async () => {
    const md = twin('_source_files: ["Webcast.md","Webcast - Untertitel.txt"]\n')
    expect(await vermerkeQuellenAusTwin({ ...auftrag, twinMarkdown: md })).toBe(2)
    expect(stub.merke).toHaveBeenCalledWith(expect.objectContaining({ sourceId: 's1', parentId: 'ordner1', quellenIds: ['s1', 'u1'] }))
  })

  it('tut ohne _source_files nichts', async () => {
    expect(await vermerkeQuellenAusTwin({ ...auftrag, twinMarkdown: twin('') })).toBe(0)
    expect(stub.merke).not.toHaveBeenCalled()
  })

  it('wirft, wenn eine Quelle im Ordner fehlt', async () => {
    const md = twin('_source_files: ["Webcast.md","Fehlt.pdf"]\n')
    await expect(vermerkeQuellenAusTwin({ ...auftrag, twinMarkdown: md })).rejects.toThrow(/nicht im Ordner: Fehlt\.pdf/)
    expect(stub.merke).not.toHaveBeenCalled()
  })
})

describe('medienAusSammeldatei', () => {
  const sammeldatei = '---\nkind: "composite-transcript"\n_media_files: ["Webcast - Cover.jpg"]\n---\nText\n'
  const lesend = (text: string) => ({ getBinary: vi.fn(async () => ({ blob: new Blob([text]) })) }) as unknown as StorageProvider
  const basis = { sourceId: 's1', sourceName: 'Webcast.md' }

  it('liest _media_files aus der Sammeldatei, wenn die Twin-Datei sie nicht traegt', async () => {
    expect(await medienAusSammeldatei({ ...basis, provider: lesend(sammeldatei), twinMarkdown: twin('') })).toEqual(['Webcast - Cover.jpg'])
  })

  it('laesst eine Twin-Datei mit eigener Liste unberuehrt und liest nicht', async () => {
    const p = lesend(sammeldatei)
    expect(await medienAusSammeldatei({ ...basis, provider: p, twinMarkdown: twin('_media_files: ["cover.jpg"]\n') })).toBeNull()
    expect(p.getBinary).not.toHaveBeenCalled()
  })

  it('liest keine Quelle, die keine Markdown-Datei ist', async () => {
    const p = lesend(sammeldatei)
    expect(await medienAusSammeldatei({ ...basis, sourceName: 'Vortrag.pdf', provider: p, twinMarkdown: twin('') })).toBeNull()
    expect(p.getBinary).not.toHaveBeenCalled()
  })

  it('gibt null, wenn die Sammeldatei keine Medien nennt', async () => {
    expect(await medienAusSammeldatei({ ...basis, provider: lesend('---\ntitle: "x"\n---\nText\n'), twinMarkdown: twin('') })).toBeNull()
  })
})
