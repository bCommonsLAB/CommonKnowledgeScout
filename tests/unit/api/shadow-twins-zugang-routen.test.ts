/**
 * Twin-Routen: Lesen verlangt Zugang zur Library, Loeschen Owner oder
 * Co-Creator. Die Rechte-Funktionen laufen echt gegen die Mongo-Attrappe.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({
  email: null as string | null,
  lesen: vi.fn(async () => [{ kind: 'transcript' }]),
  loeschen: vi.fn(async () => undefined),
  eines: vi.fn(async () => true),
  sprache: vi.fn(async () => ({ totalArtifacts: 0, affectedFiles: [] })),
}))
vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/sitzungs-email', () => ({ sitzungsPerson: async () => ({ email: h.email, isAuthenticated: h.email !== null }) }))
vi.mock('@/lib/storage/server-provider', () => ({ getServerProvider: vi.fn() }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({
  getAllArtifacts: h.lesen,
  deleteShadowTwinBySourceId: h.loeschen,
  deleteShadowTwinArtifact: h.eines,
  deleteArtifactsByLanguage: h.sprache,
  getShadowTwinsBySourceIds: async () => new Map(),
}))

import { DELETE, GET } from '@/app/api/library/[libraryId]/shadow-twins/[sourceId]/route'
import { POST } from '@/app/api/library/[libraryId]/shadow-twins/delete-by-language/route'
import { CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const FREMD = 'fremd@example.org'
const ctx = { params: Promise.resolve({ libraryId: LIB, sourceId: 'q1' }) }
const lies = () => GET(new NextRequest('http://localhost/x'), ctx)
const loesche = (query = '') => DELETE(new NextRequest(`http://localhost/x${query}`, { method: 'DELETE' }), ctx)
const nachSprache = (dryRun: boolean) =>
  POST(new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify({ targetLanguage: 'en', dryRun }) }), ctx)

beforeEach(async () => { vi.clearAllMocks(); await rollenAnlegen() })

describe('GET shadow-twins/[sourceId]', () => {
  it.each([OWNER, CO, MODERATION, MITWIRKEND, LESERIN])('%s mit Zugang liest', async (email) => {
    h.email = email
    const res = await lies()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ artifacts: [{ kind: 'transcript' }] })
  })
  it.each([[null, 401], [FREMD, 404]] as const)('%s: %i, nichts gelesen', async (email, status) => {
    h.email = email
    expect((await lies()).status).toBe(status)
    expect(h.lesen).not.toHaveBeenCalled()
  })
})

describe('Loeschen von Artefakten', () => {
  it.each([OWNER, CO])('%s darf loeschen', async (email) => {
    h.email = email
    expect((await loesche()).status).toBe(200)
    expect(h.loeschen).toHaveBeenCalledWith(LIB, 'q1')
    expect((await loesche('?kind=transcript&lang=de')).status).toBe(200)
    expect(h.eines).toHaveBeenCalledTimes(1)
    expect((await nachSprache(false)).status).toBe(200)
    expect(h.sprache).toHaveBeenCalledTimes(1)
  })
  it.each([[null, 401], [FREMD, 404], [LESERIN, 403], [MODERATION, 403], [MITWIRKEND, 403]] as const)('%s: %i, nichts geloescht', async (email, status) => {
    h.email = email
    const antworten = [await loesche(), await loesche('?kind=transcript&lang=de'), await nachSprache(true), await nachSprache(false)]
    expect(antworten.map((a) => a.status)).toEqual([status, status, status, status])
    for (const f of [h.loeschen, h.eines, h.sprache]) expect(f).not.toHaveBeenCalled()
  })
})
