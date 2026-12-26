/**
 * Sicherheitswelle `isModeratorOrOwner` (20.12.2026), Gruppe B: Zugriffs-
 * verwaltung (Anfragen, Einladungen) und Event-Moderation (Testimonials
 * loeschen, Rolle fuer QR-Code/Finalisieren) bleiben bei Owner und aktiver
 * Moderation. Leserin, Co-Creator und Mitwirkende bekommen 403 bzw. `false`.
 * Rechte echt gegen die Mongo-Attrappe; Arbeit hinter der Pruefung gemockt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  currentUser: vi.fn(),
  listAccessRequestsForLibrary: vi.fn(),
  createAccessRequest: vi.fn(),
  resolveOwnerForTestimonials: vi.fn(),
}))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/repositories/library-access-repo', async (importActual) => ({
  ...(await importActual<object>()),
  listAccessRequestsForLibrary: h.listAccessRequestsForLibrary,
  createAccessRequest: h.createAccessRequest,
}))
vi.mock('@/lib/public/public-library-owner', () => ({ resolveOwnerForTestimonials: h.resolveOwnerForTestimonials }))
vi.mock('@/lib/storage/server-provider', () => ({ getServerProvider: vi.fn() }))

import { GET as anfragenListen } from '@/app/api/libraries/[id]/access-requests/route'
import { POST as einladen } from '@/app/api/libraries/[id]/invites/route'
import { GET as meineRolle } from '@/app/api/libraries/[id]/me/role/route'
import { DELETE as testimonialLoeschen } from '@/app/api/library/[libraryId]/events/testimonials/[testimonialId]/route'
import { CO, LIB, MODERATION, NICHT_MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const idParams = { params: Promise.resolve({ id: LIB }) }

function anmelden(email: string): void {
  h.auth.mockResolvedValue({ userId: 'user-1' })
  h.currentUser.mockResolvedValue({ emailAddresses: [{ emailAddress: email }], primaryEmailAddress: { emailAddress: email } })
}
const einladung = () =>
  new NextRequest(`http://localhost/api/libraries/${LIB}/invites`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'neu@example.org' }),
  })
const testimonial = () =>
  new NextRequest(`http://localhost/api/library/${LIB}/events/testimonials/t-1?eventFileId=e-1`, { method: 'DELETE' })

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.clearAllMocks()
  h.listAccessRequestsForLibrary.mockResolvedValue([])
  h.resolveOwnerForTestimonials.mockRejectedValue(new Error('hinter der Pruefung'))
  await rollenAnlegen()
})

describe('Zugriffsverwaltung', () => {
  it.each(NICHT_MODERATION)('%s laedt niemanden ein (403); Anfragen sehen davon nur Co-Creators (25.12.2026)', async (email) => {
    anmelden(email)
    expect((await anfragenListen(new NextRequest(`http://localhost/api/libraries/${LIB}/access-requests`), idParams)).status).toBe(email === CO ? 200 : 403)
    expect((await einladen(einladung(), idParams)).status).toBe(403)
    expect(h.createAccessRequest).not.toHaveBeenCalled()
  })

  it.each([OWNER, MODERATION])('%s sieht die Anfragen', async (email) => {
    anmelden(email)
    expect((await anfragenListen(new NextRequest(`http://localhost/api/libraries/${LIB}/access-requests`), idParams)).status).toBe(200)
  })
})

describe('Event-Moderation', () => {
  it.each(NICHT_MODERATION)('%s: me/role false, Testimonial loeschen 403', async (email) => {
    anmelden(email)
    expect(await (await meineRolle(new Request('http://localhost'), idParams)).json()).toEqual({ isOwnerOrModerator: false })
    expect((await testimonialLoeschen(testimonial(), { params: Promise.resolve({ libraryId: LIB, testimonialId: 't-1' }) })).status).toBe(403)
    expect(h.resolveOwnerForTestimonials).not.toHaveBeenCalled()
  })

  it.each([OWNER, MODERATION])('%s: me/role true, kommt an der Loesch-Pruefung vorbei', async (email) => {
    anmelden(email)
    expect(await (await meineRolle(new Request('http://localhost'), idParams)).json()).toEqual({ isOwnerOrModerator: true })
    await testimonialLoeschen(testimonial(), { params: Promise.resolve({ libraryId: LIB, testimonialId: 't-1' }) })
    expect(h.resolveOwnerForTestimonials).toHaveBeenCalled()
  })
})
