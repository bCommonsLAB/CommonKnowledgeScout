/**
 * Transkript einer PDF an die Dokument-Datei mit `original_url` umhaengen:
 * erst pruefen, nie still ueberschreiben, Status vor dem Transkript (Welle Q1).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/repositories/shadow-twin-repo', () => ({
  readTranscriptRecord: (doc: { artifacts?: { transcript?: { markdown: string } } } | undefined) => doc?.artifacts?.transcript ?? null,
}))
const ablauf: string[] = []
vi.mock('@/lib/volltext/volltext-status', () => ({
  schreibeVolltextStatus: vi.fn(async (a: { status: string; grund?: string }) => { ablauf.push(`status:${a.status}${a.grund ? `:${a.grund}` : ''}`) }),
}))
const upsert = vi.fn(async (a: { markdown: string; targetLanguage: string }) => { ablauf.push(`mongo:${a.targetLanguage}`) })
vi.mock('@/lib/shadow-twin/store/shadow-twin-service', () => ({
  ShadowTwinService: class { upsertMarkdown(a: { markdown: string; targetLanguage: string }) { return upsert(a) } },
}))
vi.mock('@/lib/shadow-twin/artifact-writer', () => ({
  writeArtifact: vi.fn(async (_p: unknown, a: { key: { kind: string } }) => { ablauf.push(`datei:${a.key.kind}`) }),
}))
vi.mock('@/lib/shadow-twin/shadow-twin-config', () => ({ getShadowTwinConfig: () => ({ persistToFilesystem: true }) }))

import { haengeTranskriptUm } from '@/lib/volltext/transkript-umhaengen'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'

const dateien: Record<string, string> = {
  doc: '---\ntitle: Gesetz\noriginal_url: https://example.org/g.pdf\n---\nEintrag',
  liste: '---\noriginal_url: ["https://a.org/1.pdf", "https://a.org/2.pdf"]\n---\n',
  ohne: '---\ntitle: Ohne\n---\n',
}
const provider = { getBinary: vi.fn(async (id: string) => ({ blob: new Blob([dateien[id]]), mimeType: 'text/markdown' })) } as unknown as StorageProvider
const library = { id: 'lib' } as Library
const pdf = { itemId: 'pdf', parentId: 'ordner', name: 'g.pdf' }
const ziel = (id: string, name = `${id}.md`) => ({ itemId: id, parentId: 'ordner', name })
const twin = (markdown: string) => ({ artifacts: { transcript: { markdown } } }) as unknown as ShadowTwinDocument
const lauf = (zielDatei: ReturnType<typeof ziel>, twins: Map<string, ShadowTwinDocument>) =>
  haengeTranskriptUm({ library, userEmail: 'person@example.org', provider, quelle: pdf, ziel: zielDatei, twins, jetzt: () => '2026-12-20T10:00:00.000Z' })

beforeEach(() => { ablauf.length = 0; upsert.mockClear() })

describe('haengeTranskriptUm', () => {
  it('haengt um: Status done zuerst, dann MongoDB, dann Spiegel, Herkunft im Frontmatter', async () => {
    const r = await lauf(ziel('doc'), new Map([['pdf', twin('---\nkind: transcript\n---\nArtikel 1.')]]))
    expect(r).toEqual({ ergebnis: 'umgehaengt' })
    expect(ablauf).toEqual(['status:done', 'mongo:', 'datei:transcript'])
    const md = upsert.mock.calls[0][0].markdown
    expect(md).toContain('moved_from_source_id: "pdf"')
    expect(md).toContain('moved_from_source_name: "g.pdf"')
    expect(md).toContain('Artikel 1.')
  })

  it('meldet Befunde, ohne etwas zu schreiben', async () => {
    const mitQuelle = new Map([['pdf', twin('Artikel 1.')]])
    expect(await lauf(ziel('doc'), new Map())).toMatchObject({ ergebnis: 'befund', grund: 'quelle_ohne_transkript' })
    expect(await lauf(ziel('x', 'x.pdf'), mitQuelle)).toMatchObject({ grund: 'ziel_keine_markdown' })
    expect(await lauf(ziel('ohne'), mitQuelle)).toMatchObject({ grund: 'ziel_ohne_original_url' })
    expect(await lauf(ziel('liste'), mitQuelle)).toMatchObject({ grund: 'ziel_adresse_liste' })
    expect(ablauf).toEqual([])
  })

  it('ueberschreibt kein anderes Transkript und erkennt einen zweiten Lauf', async () => {
    const twins = new Map([['pdf', twin('Artikel 1.')], ['doc', twin('---\nmoved_at: x\n---\nArtikel 1.')]])
    expect(await lauf(ziel('doc'), twins)).toEqual({ ergebnis: 'schon_umgehaengt' })
    twins.set('doc', twin('Anderer Text.'))
    expect(await lauf(ziel('doc'), twins)).toMatchObject({ grund: 'ziel_hat_transkript' })
    expect(ablauf).toEqual([])
  })

  it('setzt failed mit Grund, wenn das Speichern scheitert', async () => {
    upsert.mockRejectedValueOnce(new Error('Mongo weg'))
    await expect(lauf(ziel('doc'), new Map([['pdf', twin('Artikel 1.')]]))).rejects.toThrow('Mongo weg')
    expect(ablauf).toEqual(['status:done', 'status:failed:umhaengen_gescheitert: Mongo weg'])
  })
})
