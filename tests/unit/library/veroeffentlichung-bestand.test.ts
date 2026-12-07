/**
 * Veroeffentlichungsstand im Frontmatter der Twins (ADR 0015, Stufe 1):
 * Soll-Felder aus dem Index, Abgleich pruefend und schreibend.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({
  listeIndexDokumente: vi.fn(), findeIndexVermerke: vi.fn(), getShadowTwinsBySourceIds: vi.fn(),
  checkMirrorAndResolveTarget: vi.fn(), patch: vi.fn(), resolveArtifact: vi.fn(), dateiText: { wert: '' },
}))
vi.mock('@/lib/shadow-twin/artifact-resolver', () => ({ resolveArtifact: stub.resolveArtifact }))
vi.mock('@/lib/repositories/index-dokumente-repo', () => ({ listeIndexDokumente: stub.listeIndexDokumente }))
vi.mock('@/lib/repositories/shadow-twin-index-vermerk', () => ({ findeIndexVermerke: stub.findeIndexVermerke }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({ getShadowTwinsBySourceIds: stub.getShadowTwinsBySourceIds }))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: (lib: { id: string }) => ({ libraryId: lib.id, sammlung: 'vektoren' }) }))
vi.mock('@/lib/shadow-twin/curation-patch', () => ({ checkMirrorAndResolveTarget: stub.checkMirrorAndResolveTarget }))
vi.mock('@/lib/shadow-twin/store/shadow-twin-service', () => ({
  ShadowTwinService: class { patchArtifactFrontmatter = stub.patch },
}))

import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { patchFrontmatter } from '@/lib/markdown/frontmatter-patch'
import { gleicheVeroeffentlichungAb } from '@/lib/library/veroeffentlichung-bestand'
import { abweichendeFelder, sollFelderImIndex, sollFelderNichtImIndex } from '@/lib/library/veroeffentlichung-felder'
import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'

const INGEST = '2026-03-01T00:00:00.000Z'
const PUBLIZIERT = { status: 'published', publishedAt: '2026-03-02T08:00:00.000Z', publishedBy: 'owner@example.org' }

function twinDoc(sourceId: string, markdown: string): ShadowTwinDocument {
  const record = { markdown, createdAt: INGEST, updatedAt: INGEST }
  return {
    libraryId: 'lib-1', sourceId, sourceName: `${sourceId}.pdf`, parentId: 'eltern', userEmail: 'owner@example.org',
    artifacts: { transformation: { 'session-de': { de: record } } }, createdAt: INGEST, updatedAt: INGEST,
  }
}
const dok = (fileId: string, publication: Record<string, unknown> | null) =>
  ({ fileId, fileName: `${fileId}.pdf`, upsertedAt: INGEST, vorlage: null, sprache: null, publication })
const auftrag = (schreiben: boolean) => ({
  library: { id: 'lib-1', config: {} } as unknown as Library, userEmail: 'owner@example.org',
  provider: { getBinary: async () => ({ blob: new Blob([stub.dateiText.wert]), mimeType: 'text/markdown' }) } as unknown as StorageProvider,
  schreiben, anzahl: 10,
})

describe('Soll-Felder', () => {
  it('bildet ab, was der Index fuehrt — ein fehlender Status wird nicht ergaenzt', () => {
    expect(sollFelderImIndex({ upsertedAt: INGEST, publication: null })).toEqual({
      indexed: true, indexed_at: INGEST, publication_status: null, published_at: null, published_by: null,
    })
    expect(sollFelderImIndex({ upsertedAt: INGEST, publication: PUBLIZIERT })).toMatchObject({
      publication_status: 'published', published_at: PUBLIZIERT.publishedAt, published_by: 'owner@example.org',
    })
    expect(sollFelderImIndex({ upsertedAt: null, publication: { status: 'draft', publishedAt: null } })).toMatchObject({
      indexed_at: null, publication_status: 'draft', published_at: null,
    })
  })

  it('weist einen unbekannten Status ab', () => {
    expect(() => sollFelderImIndex({ upsertedAt: INGEST, publication: { status: 'archiviert' } })).toThrow(/Unbekannter Veroeffentlichungs-Status/)
  })

  it('ueberlebt den Weg durch das Frontmatter und erkennt danach keinen Abstand', () => {
    const soll = sollFelderImIndex({ upsertedAt: INGEST, publication: PUBLIZIERT })
    const geschrieben = patchFrontmatter('---\ntitle: Vortrag\npublished_by: alt@example.org\n---\nText', soll)
    const meta = parseFrontmatter(geschrieben).meta
    expect(meta.title).toBe('Vortrag')
    expect(abweichendeFelder(meta, soll)).toEqual([])
    expect(abweichendeFelder({ title: 'Vortrag' }, soll)).toEqual(['indexed', 'indexed_at', 'publication_status', 'published_at', 'published_by'])
    const entfernt = parseFrontmatter(patchFrontmatter(geschrieben, sollFelderNichtImIndex())).meta
    expect(entfernt).toEqual({ title: 'Vortrag', indexed: false })
  })
})

describe('gleicheVeroeffentlichungAb', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    stub.findeIndexVermerke.mockResolvedValue([])
    stub.checkMirrorAndResolveTarget.mockResolvedValue({ mirror: 'twin_folder', shadowTwinFolderId: 'ordner-1', mirrorFile: null })
    stub.listeIndexDokumente.mockResolvedValue({ dokumente: [dok('q1', PUBLIZIERT)], weiterAb: null })
    stub.getShadowTwinsBySourceIds.mockResolvedValue(new Map([['q1', twinDoc('q1', '---\ntitle: A\n---\nText')]]))
    stub.resolveArtifact.mockResolvedValue({ kind: 'transformation', fileId: 'datei-1', fileName: 'q1.session-de.de.md', location: 'dotFolder', shadowTwinFolderId: 'ordner-1' })
    stub.dateiText.wert = '---\ntitle: A\n---\nText'
  })

  it('nennt im Prueflauf die abweichenden Felder und schreibt nichts', async () => {
    const lauf = await gleicheVeroeffentlichungAb(auftrag(false))
    expect(lauf.zeilen[0]).toMatchObject({ stand: 'abweichend', imIndex: true })
    expect(lauf.zeilen[0].abweichend).toContain('publication_status')
    expect(stub.patch).not.toHaveBeenCalled()
  })

  it('schreibt die Felder ueber den Kurations-Weg in Datenbank und Twin-Ordner', async () => {
    const lauf = await gleicheVeroeffentlichungAb(auftrag(true))
    expect(lauf.zeilen[0]).toMatchObject({ stand: 'abweichend', geschrieben: 'twin_folder' })
    expect(stub.patch).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'transformation', templateName: 'session-de', targetLanguage: 'de', shadowTwinFolderId: 'ordner-1',
      patches: { indexed: true, indexed_at: INGEST, publication_status: 'published', published_at: PUBLIZIERT.publishedAt, published_by: 'owner@example.org' },
    }))
  })

  it('schreibt nichts, auch nicht in die Datenbank, wenn die Twin-Datei nicht im Twin-Ordner liegt', async () => {
    stub.resolveArtifact.mockResolvedValue({ kind: 'transformation', fileId: 'neben', fileName: 'q1.session-de.de.md', location: 'sibling' })
    const lauf = await gleicheVeroeffentlichungAb(auftrag(true))
    expect(stub.patch).not.toHaveBeenCalled()
    expect(lauf.zeilen[0]).toMatchObject({ stand: 'datei-fehlt', uebersprungen: 'skipped_legacy_sidecar' })
    expect(lauf.zeilen[0].geschrieben).toBeUndefined()
    expect(lauf.zeilen[0].grund).toMatch(/twins: "exportieren"/)
    expect(lauf).toMatchObject({ geschrieben: 0, uebersprungen: 1 })
  })

  it('laesst gleichen Stand liegen', async () => {
    const soll = sollFelderImIndex({ upsertedAt: INGEST, publication: PUBLIZIERT })
    stub.dateiText.wert = patchFrontmatter('---\ntitle: A\n---\nText', soll)
    const lauf = await gleicheVeroeffentlichungAb(auftrag(true))
    expect(lauf.zaehler.gleich).toBe(1)
    expect(stub.patch).not.toHaveBeenCalled()
  })

  it('vergleicht die Datei im Twin-Ordner, nicht die Datenbank', async () => {
    const soll = sollFelderImIndex({ upsertedAt: INGEST, publication: PUBLIZIERT })
    // Datenbank traegt den Stand, die Datei nicht: abweichend.
    stub.getShadowTwinsBySourceIds.mockResolvedValue(new Map([['q1', twinDoc('q1', patchFrontmatter('---\ntitle: A\n---\nText', soll))]]))
    expect((await gleicheVeroeffentlichungAb(auftrag(false))).zeilen[0]).toMatchObject({ stand: 'abweichend' })
    // Datei traegt den Stand, die Datenbank nicht: gleich.
    stub.getShadowTwinsBySourceIds.mockResolvedValue(new Map([['q1', twinDoc('q1', '---\ntitle: A\n---\nText')]]))
    stub.dateiText.wert = patchFrontmatter('---\ntitle: A\n---\nText', soll)
    expect((await gleicheVeroeffentlichungAb(auftrag(false))).zeilen[0]).toMatchObject({ stand: 'gleich' })
  })

  it('meldet datei-fehlt, wenn es keinen Twin-Ordner gibt', async () => {
    stub.resolveArtifact.mockResolvedValue(null)
    const lauf = await gleicheVeroeffentlichungAb(auftrag(false))
    expect(lauf.zeilen[0]).toMatchObject({ stand: 'datei-fehlt', uebersprungen: 'skipped_no_folder' })
    expect(lauf.zaehler['datei-fehlt']).toBe(1)
  })

  it('ueberschreibt keine Twin-Datei, die von der Datenbank abweicht', async () => {
    stub.checkMirrorAndResolveTarget.mockRejectedValue(new Error('Spiegel-Datei weicht vom MongoDB-Stand ab'))
    const lauf = await gleicheVeroeffentlichungAb(auftrag(true))
    expect(lauf.zeilen[0]).toMatchObject({ stand: 'fehler', grund: expect.stringMatching(/weicht/) })
    expect(stub.patch).not.toHaveBeenCalled()
  })

  it('nimmt den Vermerk zurueck, wenn das Dokument nicht mehr im Index steht', async () => {
    stub.listeIndexDokumente
      .mockResolvedValueOnce({ dokumente: [], weiterAb: null }) // Seite der Dokumente im Index
      .mockResolvedValueOnce({ dokumente: [], weiterAb: null }) // Gegenprobe der Vermerke
    stub.findeIndexVermerke.mockResolvedValue([{ sourceId: 'q9', sourceName: 'q9.pdf', vorlage: 'session-de', sprache: 'de' }])
    stub.getShadowTwinsBySourceIds.mockResolvedValue(new Map([['q9', twinDoc('q9', '---\nindexed: true\npublication_status: draft\n---\nText')]]))
    stub.dateiText.wert = '---\nindexed: true\npublication_status: draft\n---\nText'
    const lauf = await gleicheVeroeffentlichungAb(auftrag(true))
    expect(lauf.zeilen).toHaveLength(1)
    expect(lauf.zeilen[0]).toMatchObject({ fileId: 'q9', imIndex: false, stand: 'abweichend', abweichend: ['indexed', 'publication_status'] })
    expect(stub.patch).toHaveBeenCalledWith(expect.objectContaining({ patches: sollFelderNichtImIndex() }))
  })

  it('raet keinen Twin: ohne eindeutige Transformation bleibt die Zeile stehen', async () => {
    stub.getShadowTwinsBySourceIds.mockResolvedValue(new Map())
    const lauf = await gleicheVeroeffentlichungAb(auftrag(true))
    expect(lauf.zeilen[0]).toMatchObject({ stand: 'nicht-zuordenbar' })
    expect(lauf.zaehler['nicht-zuordenbar']).toBe(1)
  })
})
