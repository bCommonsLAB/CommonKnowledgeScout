/**
 * Kennungen im Aufruf gelten nur fuer die Library aus der Adresse: Twin-Kennung
 * beim Seiten-Aufteilen, Kommentar beim Bearbeiten und Loeschen.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({
  email: 'anna@example.org',
  moderiert: vi.fn(async () => false),
  artefakt: vi.fn(async () => ({ markdown: '--- Seite 1 ---\nEins\n--- Seite 2 ---\nZwei' })),
  hochladen: vi.fn(async () => ({})),
}))
// Das Recht prueft gaeste-rechte-schreib-routen.test.ts.
vi.mock('@/lib/library-access/mitgestalten-recht', () => ({ mitgestaltenRechtAntwort: async () => null }))
vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', () => {
  const person = async () => ({ primaryEmailAddress: { emailAddress: h.email }, emailAddresses: [{ emailAddress: h.email }] })
  return { getAuth: () => ({ userId: 'u1' }), auth: async () => ({ userId: 'u1' }), currentUser: person }
})
vi.mock('@/lib/repositories/library-members-repo', () => ({ isCoCreatorOrOwner: h.moderiert }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({ getShadowTwinArtifact: h.artefakt }))
vi.mock('@/lib/storage/server-provider', () => ({
  getServerProvider: async () => ({
    getItemById: async (id: string) => ({ id, type: 'file', parentId: 'root', metadata: { name: 'bericht.pdf' } }),
    listItemsById: async () => [],
    createFolder: async () => ({ id: 'ordner', metadata: { name: 'bericht' } }),
    uploadFile: h.hochladen,
  }),
}))

import '../db/mongo-attrappe-p3'
import { POST } from '@/app/api/library/[libraryId]/markdown/split-pages/route'
import { DELETE, PATCH } from '@/app/api/library/[libraryId]/source-comments/[commentId]/route'
import { createComment, getCommentById } from '@/lib/repositories/source-comments-repo'
import { buildMongoShadowTwinId } from '@/lib/shadow-twin/mongo-shadow-twin-id'

const anfrage = (method: string, body?: unknown) =>
  new NextRequest('http://localhost/x', { method, ...(body ? { body: JSON.stringify(body) } : {}) })

beforeEach(() => { vi.clearAllMocks(); h.email = 'anna@example.org'; h.moderiert.mockResolvedValue(false) })

describe('POST markdown/split-pages mit Twin-Kennung', () => {
  const teile = (libraryDerKennung: string) =>
    POST(
      anfrage('POST', {
        sourceFileId: buildMongoShadowTwinId({ libraryId: libraryDerKennung, sourceId: 'q1', kind: 'transcript', targetLanguage: 'de' }),
        originalFileId: 'q1',
      }),
      { params: Promise.resolve({ libraryId: 'lib-1' }) },
    )

  it('eigene Library: liest den Twin dieser Library und legt die Seiten an', async () => {
    expect((await teile('lib-1')).status).toBe(200)
    expect(h.artefakt).toHaveBeenCalledWith(expect.objectContaining({ libraryId: 'lib-1', sourceId: 'q1' }))
    expect(h.hochladen).toHaveBeenCalledTimes(2)
  })

  it('andere Library: abgelehnt, nichts gelesen, nichts angelegt', async () => {
    expect((await teile('lib-2')).status).toBe(400)
    expect(h.artefakt).not.toHaveBeenCalled()
    expect(h.hochladen).not.toHaveBeenCalled()
  })
})

describe('source-comments/[commentId]', () => {
  const ctx = (libraryId: string, commentId: string) => ({ params: Promise.resolve({ libraryId, commentId }) })

  it('Kommentar einer anderen Library: 404 fuer Bearbeiten und Loeschen, er bleibt', async () => {
    const k = await createComment('lib-1', 'f1', 'anna@example.org', 'bleibt')
    expect((await PATCH(anfrage('PATCH', { body: 'neu' }), ctx('lib-2', k.id))).status).toBe(404)
    h.email = 'bernd@example.org'
    h.moderiert.mockResolvedValue(true)
    expect((await DELETE(anfrage('DELETE'), ctx('lib-2', k.id))).status).toBe(404)
    expect(await getCommentById(k.id)).toEqual(k)
  })

  it('eigene Kommentare bleiben bearbeitbar und loeschbar', async () => {
    const k = await createComment('lib-1', 'f1', 'anna@example.org', 'alt')
    expect((await PATCH(anfrage('PATCH', { body: 'neu' }), ctx('lib-1', k.id))).status).toBe(200)
    expect((await DELETE(anfrage('DELETE'), ctx('lib-1', k.id))).status).toBe(200)
    expect(await getCommentById(k.id)).toMatchObject({ body: 'neu', deletedBy: 'anna@example.org' })
  })
})
