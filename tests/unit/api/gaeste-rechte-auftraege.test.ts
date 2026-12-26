/**
 * Auftraege, Speicher und Kommentare: Kostenpflichtige Verarbeitung und
 * Dateiaenderungen nur fuer Owner und Co-Creators; kommentieren darf, wer lesen
 * darf. Rechte-Funktionen echt, Arbeit ersetzt wie in
 * `gaeste-rechte-schreib-routen.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => {
  const arbeit = vi.fn(async (..._args: unknown[]): Promise<never> => { throw new Error('Attrappe: hier beginnt die Arbeit') })
  return { email: null as string | null, arbeit, ordner: [] as unknown[], kommentar: vi.fn(async (..._args: unknown[]) => ({ id: 'k1' })) }
})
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
vi.mock('@/lib/storage/server-provider', () => ({
  getServerProvider: async () => ({
    getItemById: async (id: string) => (id === 'event' ? { id, type: 'file', parentId: 'p', metadata: { name: 'e.md' } } : h.arbeit()),
    listItemsById: async () => h.ordner,
    createFolder: h.arbeit, uploadFile: h.arbeit, getBinary: h.arbeit, validateConfiguration: h.arbeit,
  }),
}))
vi.mock('@/lib/storage-connections/library-storage', async (original) => ({ ...(await original<object>()), loadLibraryConnection: h.arbeit }))
vi.mock('fs', async (original) => {
  const fs = await original<typeof import('fs')>()
  const promises = { ...fs.promises, mkdir: h.arbeit, stat: h.arbeit, lstat: h.arbeit, rm: h.arbeit, rename: h.arbeit, access: h.arbeit }
  return { ...fs, promises, default: { ...fs, promises } }
})
vi.mock('@/lib/external-jobs-repository', () => ({
  ExternalJobsRepository: class {
    hashSecret() { return 'hash' }
    create = h.arbeit
    acquireStartLock = h.arbeit
    async get() { return { jobId: 'j1', libraryId: 'lib-a', userEmail: h.email, status: 'queued' } }
    async traceAddEvent() {}
  },
}))
vi.mock('@/lib/event-job-repository', () => ({
  EventJobRepository: class {
    updateJobStatus = h.arbeit
    async addLogEntry() {}
    async getJob() { return { status: 'pending', parameters: { event: 'e', session: 's', url: 'u', filename: 'f', track: 't' } } }
  },
}))
vi.mock('@/lib/pipeline/pipeline-auftrag', () => ({ createJobForItem: h.arbeit }))
vi.mock('@/lib/integration-tests/orchestrator', () => ({ runIntegrationTests: h.arbeit }))
vi.mock('@/lib/repositories/source-comments-repo', () => ({ createComment: h.kommentar, getCommentCountsForLibrary: vi.fn(), listCommentsByFileId: vi.fn() }))

import { CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const FREMD = 'fremd@example.org'
const ABGELEHNT = [[null, 401], [FREMD, 404], [LESERIN, 403], [MODERATION, 403], [MITWIRKEND, 403]] as const
const ctx = { params: Promise.resolve({ libraryId: LIB, jobId: 'j1' }) }
type Methode = 'GET' | 'POST' | 'PATCH' | 'DELETE'
type Handler = (req: NextRequest, c: typeof ctx) => Promise<Response>
type Fall = [string, () => Promise<unknown>, unknown, Methode?, string?]

const quelle = { originalItemId: 'f', parentId: 'p', fileName: 'a.mp3' }
const datei = { itemId: 'f', parentId: 'p', name: 'a.mp3' }
const stapel = { libraryId: LIB, items: [{ ...datei, fileId: 'f' }] }
const AUFTRAEGE: Fall[] = [
  ['pipeline/process', () => import('@/app/api/pipeline/process/route'), { libraryId: LIB, config: {}, item: { fileId: 'f', parentId: 'p', name: 'a.pdf' } }],
  ['metadata/template/run', () => import('@/app/api/metadata/template/run/route'), { libraryId: LIB, fileId: 'f' }],
  ['process-text/job', () => import('@/app/api/secretary/process-text/job/route'), quelle],
  ['process-audio/job', () => import('@/app/api/secretary/process-audio/job/route'), quelle],
  ['process-video/job', () => import('@/app/api/secretary/process-video/job/route'), quelle],
  ['process-audio/batch', () => import('@/app/api/secretary/process-audio/batch/route'), stapel],
  ['process-video/batch', () => import('@/app/api/secretary/process-video/batch/route'), stapel],
  ['process-pdf/batch', () => import('@/app/api/secretary/process-pdf/batch/route'), stapel],
  ['process-pdf', () => import('@/app/api/secretary/process-pdf/route'), () => { const f = new FormData(); f.append('originalItemId', 'f'); return f }],
  ['external/jobs/start', () => import('@/app/api/external/jobs/[jobId]/start/route'), {}],
  ['event-job/process-direct', () => import('@/app/api/event-job/jobs/[jobId]/process-direct/route'), { uploadToLibrary: true, libraryId: LIB }],
  ['integration-tests/run', () => import('@/app/api/integration-tests/run/route'), { libraryId: LIB }],
  ['settings/storage-test', () => import('@/app/api/settings/storage-test/route'), { libraryId: LIB }],
]
const kennung = Buffer.from('a.md').toString('base64')
const speicher = (typ: 'filesystem' | 'nextcloud'): Fall[] => {
  const laden = typ === 'filesystem' ? () => import('@/app/api/storage/filesystem/route') : () => import('@/app/api/storage/nextcloud/route')
  const q = `?libraryId=${LIB}&fileId=`
  return [
    [`${typ} POST`, laden, { name: 'neu' }, 'POST', `${q}root&action=createFolder`],
    [`${typ} DELETE`, laden, {}, 'DELETE', `${q}${kennung}`],
    [`${typ} PATCH`, laden, { name: 'neu.md' }, 'PATCH', `${q}${kennung}&action=rename`],
  ]
}

async function ruf(laden: () => Promise<unknown>, body: unknown, methode: Methode = 'POST', query = ''): Promise<Response> {
  const handler = ((await laden()) as Record<Methode, Handler>)[methode]
  const koerper = methode === 'GET' ? undefined : typeof body === 'function' ? (body as () => FormData)() : JSON.stringify(body)
  const headers = { 'x-library-id': LIB, ...(typeof body === 'function' ? {} : { 'content-type': 'application/json' }) }
  return handler(new NextRequest(`http://localhost/x${query}`, { method: methode, body: koerper, headers }), ctx)
}

beforeEach(() => {
  for (const art of ['log', 'warn', 'error'] as const) vi.spyOn(console, art).mockImplementation(() => {})
  vi.clearAllMocks()
  h.ordner = []
})

function tabelle(faelle: Fall[], ueber: Parameters<typeof rollenAnlegen>[0] = {}): void {
  describe.each(faelle)('%s', (_name, laden, body, methode, query) => {
    beforeEach(async () => { await rollenAnlegen(ueber) })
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
}
tabelle(AUFTRAEGE)
tabelle(speicher('filesystem'))
tabelle(speicher('nextcloud'), { type: 'nextcloud' })

describe('events/storage-context', () => {
  const laden = () => import('@/app/api/library/[libraryId]/events/storage-context/route')
  beforeEach(async () => { await rollenAnlegen() })
  it('Lesende legen den fehlenden Ordner nicht an', async () => {
    h.email = MODERATION
    expect((await ruf(laden, null, 'GET', '?eventFileId=event')).status).toBe(403)
    expect(h.arbeit).not.toHaveBeenCalled()
  })
  it('ein vorhandener Ordner bleibt lesbar', async () => {
    h.email = MODERATION
    h.ordner = [{ id: 't1', type: 'folder', metadata: { name: 'testimonials' } }]
    const res = await ruf(laden, null, 'GET', '?eventFileId=event')
    expect(await res.json()).toEqual({ eventFolderId: 'p', testimonialsFolderId: 't1' })
  })
  it('Co-Creators legen ihn an', async () => {
    h.email = CO
    await ruf(laden, null, 'GET', '?eventFileId=event')
    expect(h.arbeit).toHaveBeenCalledWith('p', 'testimonials')
  })
})

describe('source-comments POST', () => {
  const laden = () => import('@/app/api/library/[libraryId]/source-comments/route')
  const body = { fileId: 'f', body: 'Hallo' }
  it.each([[null, 401], [FREMD, 404], [LESERIN, 201], [MODERATION, 201], [MITWIRKEND, 201], [CO, 201], [OWNER, 201]] as const)('nicht oeffentlich, %s: %i', async (email, status) => {
    await rollenAnlegen()
    h.email = email
    expect((await ruf(laden, body)).status).toBe(status)
    expect(h.kommentar).toHaveBeenCalledTimes(status === 201 ? 1 : 0)
  })
  it.each([['Zugangsfreigabe', { requiresAuth: true }], ['Besucher-Passwort', { passwordProtected: true, passwordHash: 'x' }]])('oeffentlich mit %s: nur mit Lesezugang', async (_name, schutz) => {
    await rollenAnlegen({}, { publicPublishing: { isPublic: true, slugName: 'lib-a', publicName: 'Lib A', ...schutz } })
    h.email = FREMD
    expect((await ruf(laden, body)).status).toBe(404)
    expect(h.kommentar).not.toHaveBeenCalled()
    h.email = LESERIN
    expect((await ruf(laden, body)).status).toBe(201)
  })
  it('oeffentlich: jede angemeldete Person', async () => {
    await rollenAnlegen({}, { publicPublishing: { isPublic: true, slugName: 'lib-a', publicName: 'Lib A' } })
    h.email = FREMD
    expect((await ruf(laden, body)).status).toBe(201)
  })
})
