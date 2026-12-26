/**
 * Schreibende Routen zu Dateien, Twins, Index und Agentensicht: nur Owner und
 * Co-Creators. Die Rechte-Funktionen laufen echt gegen die Mongo-Attrappe; die
 * Arbeit dahinter ist durch `h.arbeit` ersetzt, die jeden Aufruf festhaelt und
 * dann abbricht. Darum zaehlt bei Erlaubten nur, dass die Arbeit erreicht wird.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({
  email: null as string | null,
  arbeit: vi.fn(async (..._args: unknown[]): Promise<never> => { throw new Error('Attrappe: hier beginnt die Arbeit') }),
}))
vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', () => {
  const sitzung = () => ({ userId: h.email ? 'user-1' : null })
  return {
    auth: async () => sitzung(),
    getAuth: sitzung,
    currentUser: async () => (h.email
      ? { emailAddresses: [{ emailAddress: h.email }], primaryEmailAddress: { emailAddress: h.email } }
      : null),
  }
})
vi.mock('@/lib/storage/server-provider', () => ({ getServerProvider: h.arbeit }))
vi.mock('@/lib/shadow-twin/store/shadow-twin-service', () => ({ ShadowTwinService: { create: h.arbeit } }))
vi.mock('@/lib/shadow-twin/curation-patch', () => ({ applyCurationPatch: h.arbeit }))
vi.mock('@/lib/shadow-twin/sync-engine', () => ({ runLibrarySync: h.arbeit }))
vi.mock('@/lib/library-verification/verify-engine', () => ({ runLibraryVerification: h.arbeit }))
vi.mock('@/lib/library-verification/document-source', () => ({ createMongoDocumentSource: () => { void h.arbeit().catch(() => {}); throw new Error('Attrappe') } }))
vi.mock('@/lib/repositories/shadow-twin-repo', async (original) => ({ ...(await original<object>()), updateShadowTwinArtifactMarkdown: h.arbeit, getShadowTwinsBySourceIds: h.arbeit }))
vi.mock('@/lib/creation/composite-transcript', () => ({ buildCompositeReference: h.arbeit }))
vi.mock('@/lib/creation/composite-transformations-pool', () => ({ findCommonTemplatesForSources: h.arbeit }))
vi.mock('@/lib/transkript-korrektur/laden', () => ({ ladeTranskript: h.arbeit, transkriptZustand: vi.fn() }))
vi.mock('@/lib/repositories/transcript-segments-repo', () => ({ getTranscriptSegments: h.arbeit }))
vi.mock('@/lib/agent-view/scan-speichern', () => ({ scanneUndSpeichere: h.arbeit }))
vi.mock('@/lib/agent-view/sitzungen-register/register-dienst', () => ({ setzeSitzung: h.arbeit, SitzungNichtGefundenError: class extends Error {} }))
vi.mock('@/lib/repositories/archive-item-properties-repo', () => ({ mergeArchiveItemProperties: h.arbeit, getArchiveItemProperties: vi.fn() }))
vi.mock('@/lib/diva-texture/group-classify-runner', () => ({ runGroupClassification: h.arbeit }))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: () => { void h.arbeit().catch(() => {}); throw new Error('Attrappe') } }))

import { CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const FREMD = 'fremd@example.org'
const ABGELEHNT = [[null, 401], [FREMD, 404], [LESERIN, 403], [MODERATION, 403], [MITWIRKEND, 403]] as const
const ctx = { params: Promise.resolve({ libraryId: LIB, registerId: 'S1' }) }
type Handler = (req: NextRequest, c: typeof ctx) => Promise<Response>
type Methode = 'GET' | 'POST' | 'PATCH'

function formular(felder: Record<string, string>): () => FormData {
  return () => {
    const f = new FormData()
    f.append('file', new File(['x'], 'bild.png', { type: 'image/png' }))
    for (const [k, v] of Object.entries(felder)) f.append(k, v)
    return f
  }
}
const quellen = ['a.png', 'b.png'].map((name) => ({ id: name, name, parentId: 'p' }))
const twin = { sourceId: 's1' }

/** Aufruf, Handler-Modul, Koerper (Objekt oder Formular), Methode, Query. */
const ROUTEN: Array<[string, () => Promise<unknown>, unknown, Methode?, string?]> = [
  ['composite-transcript', () => import('@/app/api/library/[libraryId]/composite-transcript/route'), { sourceItems: quellen }],
  ['composite-multi', () => import('@/app/api/library/[libraryId]/composite-multi/route'), { sourceItems: quellen, filename: 'x.md' }],
  ['composite-transformations', () => import('@/app/api/library/[libraryId]/composite-transformations/route'), { sourceItems: quellen, filename: 'x.md', templateName: 'v' }],
  ['events/finalize', () => import('@/app/api/library/[libraryId]/events/finalize/route'), { eventFileId: 'e' }],
  ['events/publish-final', () => import('@/app/api/library/[libraryId]/events/publish-final/route'), { finalFileId: 'e' }],
  ['markdown/split-pages', () => import('@/app/api/library/[libraryId]/markdown/split-pages/route'), { sourceFileId: 'f' }],
  ['pdf/split-pages-to-images', () => import('@/app/api/library/[libraryId]/pdf/split-pages-to-images/route'), { sourceFileId: 'f' }],
  ['web-source', () => import('@/app/api/library/[libraryId]/web-source/route'), { url: 'https://example.org/a', folderId: 'root', dateiname: 'a.md' }],
  ['agent-view/stand', () => import('@/app/api/library/[libraryId]/agent-view/stand/route'), { folderId: 'o', stand: 'erschlossen', erwarteterStand: null, reportGeneratedAt: '2026-12-01' }],
  ['agent-view/themen', () => import('@/app/api/library/[libraryId]/agent-view/themen/route'), { folderId: 'o', themen: [] }],
  ['agent-view/scan', () => import('@/app/api/library/[libraryId]/agent-view/scan/route'), {}],
  ['agent-view/sitzungen', () => import('@/app/api/library/[libraryId]/agent-view/sitzungen/[registerId]/route'), { bemerkung: 'Neu' }, 'PATCH'],
  ['shadow-twins/content', () => import('@/app/api/library/[libraryId]/shadow-twins/content/route'), { ...twin, kind: 'transcript', markdown: 'x' }],
  ['shadow-twins/upsert', () => import('@/app/api/library/[libraryId]/shadow-twins/upsert/route'), { ...twin, artifactKey: { kind: 'transcript', targetLanguage: 'de' }, markdown: 'x' }],
  ['shadow-twins/curation', () => import('@/app/api/library/[libraryId]/shadow-twins/curation/route'), { ...twin, artifact: { kind: 'transcript', targetLanguage: 'de' }, verify: true }],
  ['shadow-twins/move-family', () => import('@/app/api/library/[libraryId]/shadow-twins/move-family/route'), { ...twin, newName: 'neu.pdf' }],
  ['shadow-twins/reconcile', () => import('@/app/api/library/[libraryId]/shadow-twins/reconcile/route'), { mode: 'repair' }],
  ['shadow-twins/reconstruct', () => import('@/app/api/library/[libraryId]/shadow-twins/reconstruct/route'), twin],
  ['shadow-twins/upload-media', () => import('@/app/api/library/[libraryId]/shadow-twins/upload-media/route'), formular({ ...twin, fieldKey: 'cover' })],
  ['shadow-twins/upload-cover-image', () => import('@/app/api/library/[libraryId]/shadow-twins/upload-cover-image/route'), formular(twin)],
  ['shadow-twins/upload-binary', () => import('@/app/api/library/[libraryId]/shadow-twins/upload-binary/route'), formular(twin)],
  ['transcript-correction', () => import('@/app/api/library/[libraryId]/transcript-correction/route'), { ...twin, begruendung: 'x', ifUpdatedAt: 'x', ersetzungen: [{ alt: 'a', neu: 'b' }] }],
  ['transcript-correction/suggest', () => import('@/app/api/library/[libraryId]/transcript-correction/suggest/route'), { ...twin, auftrag: 'x' }],
  ['verify?mode=repair', () => import('@/app/api/library/[libraryId]/verify/route'), {}, 'POST', '?mode=repair'],
  ['archive-item-properties', () => import('@/app/api/library/[libraryId]/archive-item-properties/route'), { itemKey: 'k', properties: {} }, 'PATCH'],
  ['ingest-markdown', () => import('@/app/api/chat/[libraryId]/ingest-markdown/route'), { fileId: 'f' }],
  ['index-status-extended', () => import('@/app/api/chat/[libraryId]/index-status-extended/route'), null, 'GET'],
  ['material-classification', () => import('@/app/api/diva-texture/material-classification/route'), { libraryId: LIB, fileId: 'f', patch: {} }, 'PATCH'],
  ['group-classify', () => import('@/app/api/diva-texture/group-classify/route'), { libraryId: LIB, groupName: 'g' }],
]

async function ruf(laden: () => Promise<unknown>, body: unknown, methode: Methode = 'POST', query = ''): Promise<Response> {
  const handler = ((await laden()) as Record<Methode, Handler>)[methode]
  const koerper = methode === 'GET' ? undefined : typeof body === 'function' ? (body as () => FormData)() : JSON.stringify(body)
  const res = await handler(new NextRequest(`http://localhost/x${query}`, { method: methode, body: koerper }), ctx)
  await res.clone().text() // SSE zu Ende lesen
  return res
}

beforeEach(async () => {
  for (const art of ['log', 'warn', 'error'] as const) vi.spyOn(console, art).mockImplementation(() => {})
  vi.clearAllMocks()
  await rollenAnlegen({}, { agentView: { enabled: true } })
})

describe.each(ROUTEN)('%s', (_name, laden, body, methode, query) => {
  it.each(ABGELEHNT)('%s: %i, nichts begonnen', async (email, status) => {
    h.email = email
    expect((await ruf(laden, body, methode, query)).status).toBe(status)
    expect(h.arbeit).not.toHaveBeenCalled()
  }, 30_000)
  it.each([OWNER, CO])('%s darf', async (email) => {
    h.email = email
    const res = await ruf(laden, body, methode, query)
    expect(h.arbeit, `${res.status}: ${await res.clone().text()}`).toHaveBeenCalled()
  }, 30_000)
})

describe('Pruefen bleibt fuer Lesende offen', () => {
  it.each([
    ['reconcile', () => import('@/app/api/library/[libraryId]/shadow-twins/reconcile/route'), { mode: 'check' }, ''],
    ['verify', () => import('@/app/api/library/[libraryId]/verify/route'), {}, '?mode=check'],
  ] as const)('%s im Modus check', async (_name, laden, body, query) => {
    h.email = LESERIN
    await ruf(laden, body, 'POST', query)
    expect(h.arbeit).toHaveBeenCalled()
  })
})

describe('creation/write-bundle', () => {
  const laden = () => import('@/app/api/library/[libraryId]/creation/write-bundle/route')
  const body = { sourceFileId: 'f', sourceFileName: 'f.md', sourceParentId: 'p', sources: [], transcriptContent: 'x', templateName: 'v' }
  // Ohne Zugang antwortet die Route wie bisher mit 200 „skipped“, ohne zu schreiben.
  it.each([[null, 401], [FREMD, 200], [LESERIN, 403], [MODERATION, 403], [MITWIRKEND, 403]] as const)('%s: %i, nichts begonnen', async (email, status) => {
    h.email = email
    expect((await ruf(laden, body)).status).toBe(status)
    expect(h.arbeit).not.toHaveBeenCalled()
  })
  it.each([OWNER, CO])('%s darf', async (email) => {
    h.email = email
    await ruf(laden, body)
    expect(h.arbeit).toHaveBeenCalled()
  })
})
