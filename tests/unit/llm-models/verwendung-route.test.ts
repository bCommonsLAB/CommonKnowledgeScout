/**
 * Route `GET /api/admin/llm-models/verwendung`: nur der Admin, Antwortform
 * `{ verwendungen }` mit Stand je Einstellung. Clerk und Datenbank sind gemockt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  auth: vi.fn(), currentUser: vi.fn(), getPreferredUserEmail: vi.fn(),
  listeLibraryModellWerte: vi.fn(), listeAlleModelle: vi.fn(),
}))

vi.mock('@clerk/nextjs/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/auth/user-email', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/auth/user-email')>()),
  getPreferredUserEmail: h.getPreferredUserEmail,
}))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/admin/alle-libraries', () => ({ listeLibraryModellWerte: h.listeLibraryModellWerte }))
vi.mock('@/lib/db/llm-models-admin-repo', () => ({ listeAlleModelle: h.listeAlleModelle }))

import { GET } from '@/app/api/admin/llm-models/verwendung/route'

const ADMIN = 'admin@example.org'

function login(email: string): void {
  h.auth.mockResolvedValue({ userId: 'user-1' })
  h.currentUser.mockResolvedValue({})
  h.getPreferredUserEmail.mockReturnValue(email)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('KS_ADMIN_EMAIL', ADMIN)
  h.listeLibraryModellWerte.mockResolvedValue([
    { libraryId: 'lib-a', label: 'Library A', ownerEmail: 'owner@example.org', werte: { transformation: 'anbieter/alt', chat: 'anbieter/neu' } },
  ])
  h.listeAlleModelle.mockResolvedValue([{ modelId: 'anbieter/neu', isActive: true }])
})
afterEach(() => vi.unstubAllEnvs())

describe('GET /api/admin/llm-models/verwendung', () => {
  it('lehnt Nicht-Angemeldete und Nicht-Admins ab, ohne die Datenbank zu lesen', async () => {
    h.auth.mockResolvedValue({ userId: null })
    expect((await GET()).status).toBe(401)
    login('jemand@example.org')
    expect((await GET()).status).toBe(403)
    expect(h.listeLibraryModellWerte).not.toHaveBeenCalled()
  })

  it('liefert jede Einstellung mit Feld, Owner und Stand', async () => {
    login(ADMIN)
    const antwort = await GET()
    expect(antwort.status).toBe(200)
    const body = (await antwort.json()) as { verwendungen: Array<Record<string, unknown>> }
    expect(body.verwendungen).toEqual([
      expect.objectContaining({ libraryId: 'lib-a', label: 'Library A', ownerEmail: 'owner@example.org', feld: 'transformation', wert: 'anbieter/alt', status: 'fehlt' }),
      expect.objectContaining({ feld: 'chat', wert: 'anbieter/neu', status: 'aktiv' }),
    ])
  })

  it('meldet einen Datenbankfehler laut (500)', async () => {
    login(ADMIN)
    h.listeAlleModelle.mockRejectedValue(new Error('DB weg'))
    const antwort = await GET()
    expect(antwort.status).toBe(500)
    expect(await antwort.json()).toEqual({ error: 'DB weg' })
  })
})
