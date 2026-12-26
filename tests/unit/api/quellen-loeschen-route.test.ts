/** Loesch-Route der Dateiliste: Identitaet aus der Sitzung, Owner und Co-Creators, sonst nichts. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({ email: null as string | null, loesche: vi.fn(async () => ({ uebrig: [], hinweise: [] })), provider: vi.fn(async () => ({})) }))
vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/sitzungs-email', () => ({ sitzungsPerson: async () => ({ email: h.email, isAuthenticated: h.email !== null }) }))
vi.mock('@/lib/quelle-loeschen/quelle-loeschen', () => ({ loescheQuelle: h.loesche }))
vi.mock('@/lib/storage/server-provider', () => ({ getServerProvider: h.provider }))

import { POST } from '@/app/api/library/[libraryId]/quellen/loeschen/route'
import { CO, LESERIN, LIB, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const ruf = (body: unknown = { itemId: 'q1' }) =>
  POST(new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ libraryId: LIB }) })

beforeEach(async () => { vi.clearAllMocks(); await rollenAnlegen() })

describe('POST quellen/loeschen', () => {
  it.each([OWNER, CO])('%s darf loeschen', async (email) => {
    h.email = email
    expect((await ruf()).status).toBe(200)
    expect(h.loesche).toHaveBeenCalledWith(expect.objectContaining({ userEmail: email, itemId: 'q1' }))
  })
  it.each([[null, 401], [LESERIN, 403], [MODERATION, 403], ['fremd@example.org', 404]] as const)('%s: %i, nichts geloescht', async (email, status) => {
    h.email = email
    expect((await ruf()).status).toBe(status)
    expect(h.loesche).not.toHaveBeenCalled()
  })
  it('Hauptordner und fehlende Kennung: 400', async () => {
    h.email = OWNER
    for (const body of [{}, { itemId: 'root' }]) expect((await ruf(body)).status).toBe(400)
    expect(h.loesche).not.toHaveBeenCalled()
  })
})
