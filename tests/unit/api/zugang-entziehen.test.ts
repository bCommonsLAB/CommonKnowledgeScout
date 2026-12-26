/**
 * Entfernen beendet jeden Lesezugang (26.12.2026): Mitgliedschaft, genehmigte
 * Anfrage, offene Einladung und Zwischenspeicher. Rechte echt gegen die
 * Mongo-Attrappe. Der Vorgang bleibt nachvollziehbar, neu anfragen geht sofort.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/services/mail-dispatch', () => ({ dispatchMail: vi.fn(async () => true) }))

import { DELETE as anfrageLoeschen } from '@/app/api/libraries/[id]/access-requests/[requestId]/route'
import { DELETE as mitgliedEntfernen } from '@/app/api/libraries/[id]/members/route'
import { POST as einladungAnnehmen } from '@/app/api/libraries/invites/[token]/accept/route'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { getCachedResult, setCachedResult } from '@/lib/library-access/access-check-cache'
import { stelleZugriffsanfrage } from '@/lib/repositories/library-access-repo'
import { canReadLibrary } from '@/lib/repositories/library-members-repo'
import { attrappe } from '../db/mongo-attrappe'
import { CO, LESERIN, LIB, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const als = (email: string) => {
  h.auth.mockResolvedValue({ userId: 'u' })
  h.currentUser.mockResolvedValue({ emailAddresses: [{ emailAddress: email }], primaryEmailAddress: { emailAddress: email } })
}
const entferne = (email: string) =>
  mitgliedEntfernen(new NextRequest(`http://localhost/api/libraries/${LIB}/members?email=${encodeURIComponent(email)}`, { method: 'DELETE' }), { params: Promise.resolve({ id: LIB }) })
const anfragen = () => attrappe.sammlung('library_access_requests')
const mitglieder = () => attrappe.sammlung('library_members')

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => undefined)
  await rollenAnlegen({}, { publicPublishing: { slugName: 'raum', isPublic: false } })
  await anfragen().insertOne({ id: 'a-1', libraryId: LIB, userEmail: CO, userName: 'Co', status: 'approved', source: 'self', requestedAt: new Date() })
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('Mitglied entfernen', () => {
  it('beendet Mitgliedschaft UND genehmigte Anfrage, auch in anderer Schreibweise', async () => {
    await mitglieder().insertOne({ libraryId: LIB, userEmail: CO.toUpperCase(), role: 'co-creator', status: 'active' })
    expect(await canReadLibrary(LIB, CO)).toBe(true)
    als(OWNER)
    expect((await entferne(CO)).status).toBe(200)
    expect(await canReadLibrary(LIB, CO)).toBe(false)
    expect(mitglieder().docs.some((d) => String(d.userEmail).toLowerCase() === CO)).toBe(false)
  })

  it('leert die Zwischenspeicher sofort', async () => {
    expect(await loadLibraryChatContext(CO, LIB)).not.toBeNull()
    setCachedResult(LIB, 'Co@Example.org', { hasAccess: true })
    als(OWNER)
    await entferne(CO)
    expect(await loadLibraryChatContext(CO, LIB)).toBeNull()
    expect(getCachedResult(LIB, 'Co@Example.org')).toBeNull()
  })

  it('laesst alle anderen unberuehrt', async () => {
    als(OWNER)
    await entferne(CO)
    expect(await canReadLibrary(LIB, LESERIN)).toBe(true)
    expect(await canReadLibrary(LIB, MODERATION)).toBe(true)
  })

  it('bleibt nachvollziehbar: wer, wann, wessen Zugang', async () => {
    als(OWNER)
    await entferne(CO)
    expect(anfragen().docs.find((d) => d.id === 'a-1')).toMatchObject({ status: 'rejected', withdrawn: true, reviewedBy: OWNER, reviewedAt: expect.any(Date) })
    expect(attrappe.sammlung('aktions_protokoll').docs).toEqual([
      expect.objectContaining({ libraryId: LIB, akteur: OWNER, ergebnis: { zugangEntzogen: CO, rolle: 'co-creator', anfragen: 1 } }),
    ])
  })

  it('die Person darf sofort neu anfragen, bekommt damit aber noch keinen Zugang', async () => {
    als(OWNER)
    await entferne(CO)
    expect((await stelleZugriffsanfrage({ libraryId: LIB, userEmail: CO, userName: 'Co' })).art).toBe('neu')
    expect(await canReadLibrary(LIB, CO)).toBe(false)
  })

  it('ein alter Einladungslink oeffnet den Zugang nicht wieder', async () => {
    await anfragen().insertOne({ id: 'a-2', libraryId: LIB, userEmail: CO, status: 'pending', source: 'moderatorInvite', inviteToken: 'link', requestedAt: new Date() })
    als(OWNER)
    await entferne(CO)
    als(CO)
    const antwort = await einladungAnnehmen(new NextRequest('http://localhost/x', { method: 'POST' }), { params: Promise.resolve({ token: 'link' }) })
    expect(antwort.status).toBe(404)
    expect(await canReadLibrary(LIB, CO)).toBe(false)
  })

  it('nur der Owner entfernt', async () => {
    als(MODERATION)
    expect((await entferne(CO)).status).toBe(403)
    expect(await canReadLibrary(LIB, CO)).toBe(true)
  })
})

describe('Einladungslink', () => {
  const annehmen = () => einladungAnnehmen(new NextRequest('http://localhost/x', { method: 'POST' }), { params: Promise.resolve({ token: 'link' }) })
  const einladung = (status: string) => anfragen().insertOne({ id: 'e-1', libraryId: LIB, userEmail: 'gast@example.org', userName: 'Gast', status, source: 'moderatorInvite', inviteToken: 'link', requestedAt: new Date() })

  it('gilt nach einer Ablehnung nicht mehr', async () => {
    await einladung('rejected')
    als('gast@example.org')
    expect((await annehmen()).status).toBe(404)
    expect(await canReadLibrary(LIB, 'gast@example.org')).toBe(false)
  })

  it('eine offene Einladung laesst sich weiter annehmen', async () => {
    await einladung('pending')
    als('gast@example.org')
    expect((await annehmen()).status).toBe(200)
    expect(await canReadLibrary(LIB, 'gast@example.org')).toBe(true)
  })
})

describe('Lesezugang ueber die Anfrage entfernen', () => {
  it('beendet auch doppelte Genehmigungen und haelt fest, wer es war', async () => {
    for (const id of ['l-1', 'l-2']) await anfragen().insertOne({ id, libraryId: LIB, userEmail: 'gast@example.org', status: 'approved', requestedAt: new Date() })
    als(MODERATION)
    const antwort = await anfrageLoeschen(new NextRequest('http://localhost/x', { method: 'DELETE' }), { params: Promise.resolve({ id: LIB, requestId: 'l-1' }) })
    expect(antwort.status).toBe(200)
    expect(await canReadLibrary(LIB, 'gast@example.org')).toBe(false)
    expect(anfragen().docs.find((d) => d.id === 'l-1')).toMatchObject({ withdrawn: true, reviewedBy: MODERATION })
  })
})
