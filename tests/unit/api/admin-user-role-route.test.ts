/** Kontorollen setzt nur der Betreiber (`KS_ADMIN_EMAIL`), auch die eigene. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({ email: null as string | null, setzen: vi.fn(async (..._args: unknown[]) => ({})) }))
vi.mock('@/lib/auth/server', () => ({
  auth: async () => ({ userId: h.email ? 'user-1' : null }),
  currentUser: async () => (h.email ? { emailAddresses: [{ emailAddress: h.email }] } : null),
  clerkClient: async () => ({ users: { updateUserMetadata: h.setzen } }),
}))
import { PUT } from '@/app/api/admin/user-role/route'

const ruf = (body: unknown) => PUT(new NextRequest('http://localhost/x', { method: 'PUT', body: JSON.stringify(body) }))

beforeEach(() => { vi.clearAllMocks(); vi.stubEnv('KS_ADMIN_EMAIL', 'betrieb@example.org') })
afterEach(() => { vi.unstubAllEnvs() })

describe('PUT /api/admin/user-role', () => {
  it.each([[null, 401], ['person@example.org', 403]] as const)('%s: %i, nichts gesetzt', async (email, status) => {
    h.email = email
    expect((await ruf({ userId: 'user-2', role: 'creator' })).status).toBe(status)
    expect((await ruf({ role: 'creator' })).status).toBe(status)
    expect(h.setzen).not.toHaveBeenCalled()
  })
  it('der Betreiber setzt die Rolle einer anderen Person', async () => {
    h.email = 'betrieb@example.org'
    expect((await ruf({ userId: 'user-2', role: 'creator' })).status).toBe(200)
    expect(h.setzen).toHaveBeenCalledWith('user-2', { publicMetadata: { userRole: 'creator' } })
  })
})
