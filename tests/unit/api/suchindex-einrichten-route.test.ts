/**
 * Vorhaben 5, Welle BR6: Suchindex anlegen und loeschen ist Begleiten (Stufe
 * `einrichten`). Vorher reichte Lesezugang — eine Leserin konnte den Index
 * einer Library loeschen. Rechte echt gegen die Mongo-Attrappe; Index-Aufrufe gemockt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), drop: vi.fn(), ensure: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/chat/loader', () => ({ loadLibraryChatContext: vi.fn(async () => ({ library: { id: 'lib-a', config: {} } })) }))
vi.mock('@/lib/repositories/vector-repo', () => ({
  getVectorSearchIndexDefinition: vi.fn(), getVectorCollectionName: () => 'coll', VECTOR_SEARCH_INDEX_NAME: 'idx', clearVectorSearchIndexCache: vi.fn(),
}))
vi.mock('@/lib/repositories/vector-index-verwaltung', () => ({
  dropVectorIndex: h.drop, ensureVectorIndex: h.ensure, HINWEIS_EXAKTE_SUCHE: '', vektorSuchArt: async () => 'atlas',
}))
vi.mock('@/lib/chat/config', () => ({ getEmbeddingDimensionForModel: () => 1024 }))

import { DELETE } from '@/app/api/chat/[libraryId]/index/route'
import { BEGLEITUNG, CO, LESERIN, LIB, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

function anmelden(email: string): void {
  h.auth.mockResolvedValue({ userId: 'user-1' })
  h.currentUser.mockResolvedValue({ emailAddresses: [{ emailAddress: email }] })
}
const loeschen = () => DELETE(new NextRequest(`http://localhost/api/chat/${LIB}/index`, { method: 'DELETE' }), { params: Promise.resolve({ libraryId: LIB }) })

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.clearAllMocks()
  await rollenAnlegen()
})

describe('DELETE /api/chat/[libraryId]/index', () => {
  it.each([OWNER, BEGLEITUNG])('%s darf', async (email) => {
    anmelden(email)
    expect((await loeschen()).status).toBe(200)
    expect(h.drop).toHaveBeenCalled()
  })

  it.each([CO, LESERIN])('%s: 403 stufe_einrichten, nichts geloescht', async (email) => {
    anmelden(email)
    const antwort = await loeschen()
    expect(antwort.status).toBe(403)
    expect(await antwort.json()).toMatchObject({ code: 'stufe_einrichten' })
    expect(h.drop).not.toHaveBeenCalled()
  })
})
