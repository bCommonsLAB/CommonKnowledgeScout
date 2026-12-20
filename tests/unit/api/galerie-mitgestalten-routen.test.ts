/**
 * Sicherheitswelle `isModeratorOrOwner` (20.12.2026), Gruppe A Galerie:
 * Publizieren (einzeln, mehrere) und Entfernen aus der Galerie sind
 * Mitgestalten. Owner und Co-Creator duerfen; Leserin, Moderation und
 * Mitwirkende bekommen 403 und es wird nichts geschrieben. Die Rechte-
 * Pruefung laeuft echt gegen die Mongo-Attrappe; die Arbeit danach ist gemockt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  currentUser: vi.fn(),
  getMetaByFileId: vi.fn(),
  setDocPublication: vi.fn(),
  deleteVectorsByFileId: vi.fn(),
}))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/chat/loader', () => ({
  loadLibraryChatContext: async (_email: string, libraryId: string) => ({ library: { id: libraryId, config: {} } }),
}))
vi.mock('@/lib/repositories/vector-repo', () => ({
  getMetaByFileId: h.getMetaByFileId,
  setDocPublication: h.setDocPublication,
  deleteVectorsByFileId: h.deleteVectorsByFileId,
}))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: () => ({ art: 'attrappe' }) }))
vi.mock('@/lib/external-jobs/enqueue-translations', () => ({ enqueueTranslationJobsForLocales: vi.fn(async () => 0) }))
vi.mock('@/lib/external-jobs/teppich-auffrischung', () => ({ fordereTeppichAuffrischungNachArbeit: vi.fn(async () => undefined) }))
vi.mock('@/lib/library/verzeichnis-nachziehen', () => ({ zieheVerzeichnisNach: vi.fn(async () => undefined) }))

import { POST as publizieren } from '@/app/api/chat/[libraryId]/docs/publish/route'
import { POST as mehrerePublizieren } from '@/app/api/chat/[libraryId]/docs/publish-bulk/route'
import { DELETE as entfernen } from '@/app/api/chat/[libraryId]/docs/delete/route'
import { CO, LIB, NICHT_MITGESTALTEN, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const params = { params: Promise.resolve({ libraryId: LIB }) }

function anmelden(email: string): void {
  h.auth.mockResolvedValue({ userId: 'user-1' })
  h.currentUser.mockResolvedValue({ emailAddresses: [{ emailAddress: email }] })
}
function post(pfad: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost/api/chat/${LIB}/docs/${pfad}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}
const loeschAnfrage = () =>
  new NextRequest(`http://localhost/api/chat/${LIB}/docs/delete?fileId=datei-1`, { method: 'DELETE' })

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.clearAllMocks()
  h.getMetaByFileId.mockResolvedValue(null)
  h.deleteVectorsByFileId.mockResolvedValue(undefined)
  await rollenAnlegen()
})

describe('POST docs/publish', () => {
  it.each(NICHT_MITGESTALTEN)('%s bekommt 403', async (email) => {
    anmelden(email)
    expect((await publizieren(post('publish', { fileId: 'datei-1', status: 'published' }), params)).status).toBe(403)
    expect(h.getMetaByFileId).not.toHaveBeenCalled()
  })

  it.each([OWNER, CO])('%s kommt an der Pruefung vorbei', async (email) => {
    anmelden(email)
    // Dokument gibt es in der Attrappe nicht: 404 hinter der Rechtepruefung.
    expect((await publizieren(post('publish', { fileId: 'datei-1', status: 'published' }), params)).status).toBe(404)
    expect(h.getMetaByFileId).toHaveBeenCalled()
  })
})

describe('POST docs/publish-bulk', () => {
  it.each(NICHT_MITGESTALTEN)('%s bekommt 403', async (email) => {
    anmelden(email)
    expect((await mehrerePublizieren(post('publish-bulk', { fileIds: ['datei-1'], status: 'published' }), params)).status).toBe(403)
    expect(h.getMetaByFileId).not.toHaveBeenCalled()
  })

  it.each([OWNER, CO])('%s kommt an der Pruefung vorbei', async (email) => {
    anmelden(email)
    const antwort = await mehrerePublizieren(post('publish-bulk', { fileIds: ['datei-1'], status: 'published' }), params)
    expect(antwort.status).not.toBe(403)
    expect(h.getMetaByFileId).toHaveBeenCalled()
  })
})

describe('DELETE docs/delete', () => {
  it.each(NICHT_MITGESTALTEN)('%s bekommt 403 und loescht nichts', async (email) => {
    anmelden(email)
    expect((await entfernen(loeschAnfrage(), params)).status).toBe(403)
    expect(h.deleteVectorsByFileId).not.toHaveBeenCalled()
  })

  it.each([OWNER, CO])('%s entfernt das Dokument', async (email) => {
    anmelden(email)
    const antwort = await entfernen(loeschAnfrage(), params)
    expect(antwort.status).toBe(200)
    expect(h.deleteVectorsByFileId).toHaveBeenCalledWith({ art: 'attrappe' }, 'datei-1')
  })
})
