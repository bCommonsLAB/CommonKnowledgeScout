/**
 * `lesersichtFolgtWechsel` (E16, Welle F4): Die Lesersicht folgt dem Wechsel.
 * Bei „intern" verlassen Adressen sofort `docMetaJson`, die Chunks werden
 * Entwurf; danach baut ein Ingest-Auftrag die Lesersicht neu. Ohne
 * Meta-Dokument geschieht nichts, ohne Transformation steht der naechste
 * Schritt im Ergebnis.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ meta: vi.fn(), patch: vi.fn(), chunks: vi.fn(), ingest: vi.fn() }))
vi.mock('@/lib/repositories/vector-repo', () => ({ getMetaByFileId: stub.meta }))
vi.mock('@/lib/repositories/doc-translation-overrides-repo', () => ({ patchDocMetaJson: stub.patch }))
vi.mock('@/lib/repositories/chunk-publication-status', async (original) => ({
  ...(await original<typeof import('@/lib/repositories/chunk-publication-status')>()),
  setChunkPublicationStatus: stub.chunks,
}))
vi.mock('@/lib/external-jobs/enqueue-ingest-job', () => ({ enqueueIngestOnlyJob: stub.ingest }))

import { juengsteTransformation, lesersichtFolgtWechsel } from '@/lib/freigabe/freigabe-wechsel-lesersicht'

const library = { id: 'lib', config: { chat: { vectorStore: { collectionName: 'sammlung' } } } }
function doc(transformation?: Record<string, Record<string, { markdown: string; updatedAt: string }>>) {
  return {
    libraryId: 'lib', sourceId: 'q1', sourceName: 'a.pdf', parentId: 'p', userEmail: 'o@x',
    artifacts: { transformation },
  }
}
const zweiVorlagen = {
  alt: { de: { markdown: 'A', updatedAt: '2026-01-01' } },
  neu: { en: { markdown: 'B', updatedAt: '2026-06-01' }, de: { markdown: ' ', updatedAt: '2026-12-01' } },
}

beforeEach(() => {
  for (const f of Object.values(stub)) f.mockReset()
  stub.ingest.mockResolvedValue({ jobId: 'job-1' })
})

describe('lesersichtFolgtWechsel', () => {
  it('ohne Meta-Dokument: keine Lesersicht, kein Auftrag', async () => {
    stub.meta.mockResolvedValue(null)
    const r = await lesersichtFolgtWechsel({ library: library as never, userEmail: 'o@x', doc: doc(zweiVorlagen) as never, neu: 'intern' })
    expect(r.stand).toBe('keine')
    expect(stub.patch).not.toHaveBeenCalled()
    expect(stub.ingest).not.toHaveBeenCalled()
  })

  it('intern: Adressen sofort heraus, Entwurf, dann Ingest aus der juengsten Transformation', async () => {
    stub.meta.mockResolvedValue({ docMetaJson: {
      coverImageUrl: 'https://ablage/x.jpeg', url: 'https://ablage/a.pdf', title: 'T',
      slides: [{ title: 's', image_url: 'https://ablage/s.jpeg' }],
    } })
    const r = await lesersichtFolgtWechsel({ library: library as never, userEmail: 'o@x', doc: doc(zweiVorlagen) as never, neu: 'intern' })
    const [, fileId, patch] = stub.patch.mock.calls[0]
    expect(fileId).toBe('q1')
    expect(patch.set).toEqual({ freigabe: 'intern', slides: [{ title: 's' }] })
    expect([...patch.unset].sort()).toEqual(['coverImageUrl', 'url'])
    expect(stub.chunks.mock.calls[0][2]).toBe('draft')
    expect(stub.ingest.mock.calls[0][0]).toMatchObject({ template: 'neu', targetLanguage: 'en', source: { itemId: 'q1', name: 'a.pdf' } })
    expect(r).toMatchObject({ stand: 'aktualisiert', ingestJobId: 'job-1' })
  })

  it('oeffentlich: Lesersicht bleibt bis zum Ingest unangetastet, Ingest laedt nach', async () => {
    stub.meta.mockResolvedValue({ docMetaJson: { freigabe: 'intern', title: 'T' } })
    const r = await lesersichtFolgtWechsel({ library: library as never, userEmail: 'o@x', doc: doc(zweiVorlagen) as never, neu: 'oeffentlich' })
    expect(stub.patch).not.toHaveBeenCalled()
    expect(stub.chunks).not.toHaveBeenCalled()
    expect(r).toMatchObject({ stand: 'aktualisiert', entfernteAdressen: [], ingestJobId: 'job-1' })
  })

  it('ohne Transformation: naechster Schritt statt Auftrag', async () => {
    stub.meta.mockResolvedValue({ docMetaJson: {} })
    const r = await lesersichtFolgtWechsel({ library: library as never, userEmail: 'o@x', doc: doc() as never, neu: 'oeffentlich' })
    expect(stub.ingest).not.toHaveBeenCalled()
    expect(r).toMatchObject({ stand: 'aktualisiert', naechsterSchritt: expect.stringMatching(/neu transformiert/) })
  })
})

describe('juengsteTransformation', () => {
  it('nimmt die juengste mit Inhalt', () => {
    expect(juengsteTransformation(doc(zweiVorlagen) as never)).toEqual({ template: 'neu', sprache: 'en' })
    expect(juengsteTransformation(doc() as never)).toBeNull()
  })
})
