/** Diagnose-Routen: nur der Betreiber (`KS_ADMIN_EMAIL`), sonst kein Datenbank-Zugriff. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => {
  const collection = {
    find: () => ({ limit: () => ({ toArray: async () => [] }) }),
    countDocuments: async () => 0,
    findOne: async () => null,
  }
  const db = { databaseName: 'test', listCollections: () => ({ toArray: async () => [] }), collection: () => collection }
  return { email: null as string | null, verbinden: vi.fn(async () => db) }
})
vi.mock('@/lib/auth/server', () => ({
  auth: async () => ({ userId: h.email ? 'user-1' : null }),
  currentUser: async () => (h.email ? { emailAddresses: [{ emailAddress: h.email }] } : null),
}))
vi.mock('@/lib/mongodb-service', () => ({ connectToDatabase: h.verbinden }))

import { GET as debugLibraries } from '@/app/api/debug-libraries/route'
import { GET as dbTest } from '@/app/api/db-test/route'
import { GET as testGet, POST as testPost } from '@/app/api/test-route/route'

const anfrage = (method: string) => new NextRequest('http://localhost/x', { method, ...(method === 'POST' ? { body: '{}' } : {}) })
const ROUTEN: Array<[string, () => Promise<Response>]> = [
  ['debug-libraries GET', () => debugLibraries()],
  ['db-test GET', () => dbTest()],
  ['test-route GET', () => testGet(anfrage('GET'))],
  ['test-route POST', () => testPost(anfrage('POST'))],
]

beforeEach(() => { vi.clearAllMocks(); vi.stubEnv('KS_ADMIN_EMAIL', 'betrieb@example.org') })
afterEach(() => { vi.unstubAllEnvs() })

describe.each(ROUTEN)('%s', (_name, ruf) => {
  it.each([[null, 401], ['person@example.org', 403]] as const)('%s: %i, keine Daten gelesen', async (email, status) => {
    h.email = email
    expect((await ruf()).status).toBe(status)
    expect(h.verbinden).not.toHaveBeenCalled()
  })
  it('Betreiber: 200', async () => {
    h.email = 'betrieb@example.org'
    expect((await ruf()).status).toBe(200)
  })
})
