/**
 * Index- und Reparatur-Routen aendern nur Owner und Co-Creators, auch bei einer
 * oeffentlichen Library; den Twin-Modus nur der Owner. Die Rechte-Funktionen
 * laufen echt gegen die Mongo-Attrappe, die Arbeit dahinter ist gemockt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({ email: null as string | null, arbeit: vi.fn(async (..._args: unknown[]) => ({}) as unknown) }))
vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', () => ({
  auth: async () => ({ userId: h.email ? 'user-1' : null }),
  currentUser: async () => (h.email
    ? { emailAddresses: [{ emailAddress: h.email }], primaryEmailAddress: { emailAddress: h.email } }
    : null),
}))
vi.mock('@/lib/chat/ingestion-service', () => ({
  IngestionService: {
    runMinimalTest: (...a: unknown[]) => h.arbeit('test', ...a),
    enqueueLibraryIngestion: (...a: unknown[]) => h.arbeit('enqueue', ...a),
  },
}))
vi.mock('@/lib/repositories/index-abschnitte-repo', () => ({ deleteAllIndexDocsOfLibrary: (...a: unknown[]) => h.arbeit('reset', ...a) }))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: () => ({ art: 'attrappe' }) }))
vi.mock('@/lib/repositories/vector-repo', () => ({
  getCollectionNameForLibrary: () => 'vectors__lib-a',
  getMetaByFileId: async () => null,
  deleteVectorsByFileId: (...a: unknown[]) => h.arbeit('loeschen', ...a),
  upsertVectors: (...a: unknown[]) => h.arbeit('vektoren', ...a),
  upsertVectorMeta: (...a: unknown[]) => h.arbeit('meta', ...a),
}))
vi.mock('@/lib/chat/rag-embeddings', () => ({
  embedDocumentWithSecretary: async (...a: unknown[]) => { await h.arbeit('einbetten', ...a); return { chunks: [], dimensions: 3 } },
  embedQuestionWithSecretary: vi.fn(),
}))
vi.mock('@/lib/image/thumbnail-repair-service', () => ({
  countMissingThumbnails: vi.fn(),
  countMissingVariants: vi.fn(),
  repairBinaryFragmentVariants: (...a: unknown[]) => h.arbeit('varianten', ...a),
  repairThumbnailsForLibrary: async function* (...a: unknown[]) { await h.arbeit('thumbnails', ...a); yield { status: 'completed' } },
  regenerateAllThumbnails: async function* (...a: unknown[]) { await h.arbeit('neu', ...a); yield { status: 'completed' } },
}))
vi.mock('@/lib/library/library-datei-nachziehen', () => ({ libraryDateiNachSpeichern: (...a: unknown[]) => h.arbeit('datei', ...a) }))

import { POST as ingest } from '@/app/api/chat/[libraryId]/ingest/route'
import { POST as upsertDatei } from '@/app/api/chat/[libraryId]/upsert-file/route'
import { POST as upsertMeta } from '@/app/api/chat/[libraryId]/upsert-doc-meta/route'
import { POST as reparieren } from '@/app/api/library/[libraryId]/repair-thumbnails/route'
import { POST as twinModus } from '@/app/api/library/[libraryId]/shadow-twin-mode/route'
import { LibraryService } from '@/lib/services/library-service'
import { invalidateLibraryContextCache } from '@/lib/chat/loader'
import { BEGLEITUNG, CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const FREMD = 'fremd@example.org'
const ctx = { params: Promise.resolve({ libraryId: LIB }) }
type Route = (req: NextRequest, c: typeof ctx) => Promise<Response>
const ruf = async (route: Route, query: string, body: unknown): Promise<Response> => {
  const res = await route(new NextRequest(`http://localhost/x${query}`, { method: 'POST', body: JSON.stringify(body) }), ctx)
  await res.clone().text() // SSE zu Ende lesen
  return res
}

const ROUTEN: Array<[string, Route, string, unknown]> = [
  ['ingest', ingest, '', {}],
  ['ingest?mode=test', ingest, '?mode=test', {}],
  ['upsert-file', upsertDatei, '', { fileId: 'f1', content: 'Text' }],
  ['upsert-doc-meta', upsertMeta, '', { fileId: 'f1' }],
  ['repair-thumbnails', reparieren, '', {}],
  ['repair-thumbnails?regenerate', reparieren, '?regenerate=true', {}],
  ['repair-thumbnails?type=variants', reparieren, '?type=variants', {}],
]
const ABGELEHNT = [[null, 401], [FREMD, 404], [LESERIN, 403], [MODERATION, 403], [MITWIRKEND, 403]] as const

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.clearAllMocks()
  invalidateLibraryContextCache(LIB)
  // Oeffentlich: Lesen darf hier jede Person, aendern trotzdem nicht.
  await rollenAnlegen({}, { publicPublishing: { isPublic: true, slugName: 'lib-a', publicName: 'Lib A' } })
})

describe.each(ROUTEN)('POST %s', (_name, route, query, body) => {
  it.each(ABGELEHNT)('%s: %i, nichts geschrieben', async (email, status) => {
    h.email = email
    expect((await ruf(route, query, body)).status).toBe(status)
    expect(h.arbeit).not.toHaveBeenCalled()
  })
  it.each([OWNER, CO])('%s darf', async (email) => {
    h.email = email
    expect((await ruf(route, query, body)).status).toBe(200)
    expect(h.arbeit).toHaveBeenCalled()
  })
})

describe('POST ingest?mode=reset (Stufe einrichten)', () => {
  it.each([...ABGELEHNT, [CO, 403]] as const)('%s: %i, nichts geloescht', async (email, status) => {
    h.email = email
    expect((await ruf(ingest, '?mode=reset', {})).status).toBe(status)
    expect(h.arbeit).not.toHaveBeenCalled()
  })
  it.each([OWNER, BEGLEITUNG])('%s darf', async (email) => {
    h.email = email
    expect((await ruf(ingest, '?mode=reset', {})).status).toBe(200)
    expect(h.arbeit.mock.calls.filter(([art]) => art === 'reset')).toHaveLength(1)
  })
})

describe('POST shadow-twin-mode', () => {
  it.each([[null, 401], [FREMD, 404], [LESERIN, 403], [MODERATION, 403], [MITWIRKEND, 403], [CO, 403]] as const)('%s: %i, Konto unveraendert', async (email, status) => {
    h.email = email
    expect((await ruf(twinModus, '', { mode: 'v2' })).status).toBe(status)
    expect(h.arbeit).not.toHaveBeenCalled()
    if (email) expect(await LibraryService.getInstance().isOwner(email, LIB)).toBe(false)
  })
  it('Owner setzt den Modus', async () => {
    h.email = OWNER
    expect((await ruf(twinModus, '', { mode: 'v2' })).status).toBe(200)
    expect((await LibraryService.getInstance().getLibrary(OWNER, LIB))?.config?.shadowTwin?.mode).toBe('v2')
  })
})
