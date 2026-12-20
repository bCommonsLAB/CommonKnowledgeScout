/**
 * Material der Transformation fuer eine Datei mit `original_url`: Body der Datei,
 * dahinter der Volltext des Originals aus dem Transkript am Twin (Welle Q1).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/debug/logger', () => ({ FileLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

const twins = new Map<string, { artifacts: { transcript: { markdown: string } } }>()
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({
  getShadowTwinsBySourceIds: vi.fn(async (args: { sourceIds: string[] }) => {
    const map = new Map<string, unknown>()
    for (const id of args.sourceIds) if (twins.has(id)) map.set(id, twins.get(id))
    return map
  }),
  readTranscriptRecord: (doc: { artifacts?: { transcript?: { markdown: string } } } | undefined) => doc?.artifacts?.transcript ?? null,
}))

import { haengeVolltextAn, materialMitVolltext, VOLLTEXT_UEBERSCHRIFT } from '@/lib/volltext/volltext-material'

const DATEI = '---\ntitle: Gesetz\noriginal_url: https://example.org/g.pdf\n---\nKurzer Eintrag.\n'
const META = { title: 'Gesetz', original_url: 'https://example.org/g.pdf' }

beforeEach(() => twins.clear())

describe('haengeVolltextAn', () => {
  it('haengt den Text ohne Frontmatter mit Ueberschrift und Adresse an', () => {
    const md = haengeVolltextAn(DATEI, '---\nkind: transcript\n---\nArtikel 1.\n', 'https://example.org/g.pdf')
    expect(md.startsWith(DATEI.trimEnd())).toBe(true)
    expect(md).toContain(`${VOLLTEXT_UEBERSCHRIFT}\n\nOriginal: https://example.org/g.pdf\n\nArtikel 1.`)
    expect(md).not.toContain('kind: transcript')
  })

  it('laesst die Datei unveraendert, wenn das Transkript leer ist', () => {
    expect(haengeVolltextAn(DATEI, '---\nkind: transcript\n---\n  \n', 'https://example.org/g.pdf')).toBe(DATEI)
  })
})

describe('materialMitVolltext', () => {
  it('liefert die Datei mit Volltext, wenn ein Transkript am Twin liegt', async () => {
    twins.set('d1', { artifacts: { transcript: { markdown: 'Artikel 1.' } } })
    const r = await materialMitVolltext({ libraryId: 'lib', sourceId: 'd1', markdown: DATEI, meta: META })
    expect(r.volltext).toBe(true)
    expect(r.markdown).toContain('Artikel 1.')
  })

  it('liefert die Datei allein ohne Transkript oder ohne Adresse', async () => {
    expect(await materialMitVolltext({ libraryId: 'lib', sourceId: 'd1', markdown: DATEI, meta: META })).toEqual({ markdown: DATEI, volltext: false })
    twins.set('d1', { artifacts: { transcript: { markdown: 'Artikel 1.' } } })
    expect(await materialMitVolltext({ libraryId: 'lib', sourceId: 'd1', markdown: DATEI, meta: { title: 'x' } })).toEqual({ markdown: DATEI, volltext: false })
  })
})
