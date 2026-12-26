/**
 * Teil C (Owner 25.12.2026): Zugang anfragen und entscheiden. Mails gehen an
 * Owner, Moderation und aktive Co-Creators, je Person einzeln; jeder Co-Creator
 * entscheidet allein; der Owner erfaehrt es; nichts loest eine Mailflut aus.
 * Rechte echt gegen die Mongo-Attrappe, Mailversand ersetzt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), mail: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/services/mail-dispatch', () => ({ dispatchMail: h.mail }))

import { GET as pruefen } from '@/app/api/libraries/[id]/access-check/route'
import { POST as anfragen } from '@/app/api/libraries/[id]/access-request/route'
import { GET as listen } from '@/app/api/libraries/[id]/access-requests/route'
import { DELETE as entfernen, PUT as entscheiden } from '@/app/api/libraries/[id]/access-requests/[requestId]/route'
import { canReadLibrary, isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { NEU_ANFRAGEN_NACH_MS, stelleZugriffsanfrage } from '@/lib/repositories/library-access-repo'
import { attrappe } from '../db/mongo-attrappe'
import { BEGLEITUNG, CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const FREMD = 'fremd@example.org'
const url = (pfad = '') => `http://localhost/api/libraries/${LIB}/x${pfad}`
const idParams = { params: Promise.resolve({ id: LIB }) }
const als = (email: string | null) => {
  h.auth.mockResolvedValue({ userId: email ? 'u' : null })
  h.currentUser.mockResolvedValue(email ? { emailAddresses: [{ emailAddress: email }], firstName: 'Gast' } : null)
}
const stelle = async (email = FREMD) => { als(email); return anfragen(new NextRequest(url(), { method: 'POST', headers: { host: 'localhost' } }), idParams) }
const entscheide = async (wer: string, requestId: string, status = 'approved') => {
  als(wer)
  return entscheiden(new NextRequest(url(), { method: 'PUT', body: JSON.stringify({ status }) }), { params: Promise.resolve({ id: LIB, requestId }) })
}
const mails = (art?: string) => h.mail.mock.calls.filter(([a]) => !art || a === art)
const anMich = (art: string) => mails(art).map(([, m]) => m.To.map((t: { Email: string }) => t.Email))
const raum = (pub: Record<string, unknown> = {}) => rollenAnlegen({}, {
  publicPublishing: { isPublic: false, siteEnabled: true, siteLinkVisible: true, slugName: 'raum', publicName: 'Mein Raum', ...pub },
})
const neueAnfrage = async () => { const id = (await (await stelle()).json()).requestId as string; h.mail.mockClear(); return id }

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.example.org')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.clearAllMocks()
  h.mail.mockResolvedValue(true)
  await raum()
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('Zugang anfragen', () => {
  it('schreibt Owner, Moderation und aktiven Co-Creators je eine eigene Mail', async () => {
    await attrappe.sammlung('library_members').insertOne({ libraryId: LIB, userEmail: 'eingeladen@example.org', role: 'co-creator', status: 'pending' })
    expect((await stelle()).status).toBe(200)
    expect(anMich('access-request-admin-notification').sort()).toEqual([[BEGLEITUNG], [CO], [MODERATION], [OWNER]].sort())
    expect(anMich('access-request-confirmation')).toEqual([[FREMD]])
    for (const [, m] of mails('access-request-admin-notification')) {
      expect(m.TextPart).toContain(`/settings/public/access-requests?library=${LIB}`)
      const andere = [OWNER, CO, BEGLEITUNG, MODERATION].filter((e) => e !== m.To[0].Email)
      expect(andere.filter((e) => JSON.stringify(m).includes(e))).toEqual([])
    }
  })

  it('gleichzeitige und wiederholte Klicks ergeben EINE Anfrage und einen Satz Mails', async () => {
    const antworten = await Promise.all([stelle(), stelle(), stelle()])
    expect(antworten.map((a) => a.status).sort()).toEqual([200, 400, 400])
    expect((await stelle()).status).toBe(400)
    expect(attrappe.sammlung('library_access_requests').docs.filter((d) => d.userEmail === FREMD)).toHaveLength(1)
    expect(mails()).toHaveLength(5)
  })

  it('nach einer Ablehnung erst einen Tag später neu, dann wieder nur einmal', async () => {
    await entscheide(CO, await neueAnfrage(), 'rejected')
    h.mail.mockClear()
    expect((await stelle()).status).toBe(429)
    expect(mails()).toEqual([])
    const wer = { libraryId: LIB, userEmail: FREMD, userName: 'Gast' }
    const morgen = new Date(Date.now() + NEU_ANFRAGEN_NACH_MS + 1000)
    expect((await stelleZugriffsanfrage(wer, morgen)).art).toBe('neu')
    expect((await stelleZugriffsanfrage(wer, morgen)).art).toBe('pending')
  })

  it('öffentliche Library mit Website: Türschild fragt nach dem Lesezugang, der Explorer nicht', async () => {
    await raum({ isPublic: true })
    als(FREMD)
    const check = async (q: string) => (await pruefen(new NextRequest(url(q), { headers: { host: 'localhost' } }), idParams)).json()
    expect(await check('')).toEqual({ hasAccess: true })
    expect(await check('?fuer=tuerschild')).toMatchObject({ hasAccess: false })
    expect((await stelle()).status).toBe(200)
    expect(await check('?fuer=tuerschild')).toMatchObject({ hasAccess: false, status: 'pending' })
    await raum({ isPublic: true, siteEnabled: false })
    expect((await stelle()).status).toBe(400)
  })
})

describe('Über Anfragen entscheiden', () => {
  it.each([CO, BEGLEITUNG, MODERATION])('%s sagt allein zu: Lesen, nie mehr; der Owner erfährt wer wen', async (wer) => {
    const id = await neueAnfrage()
    expect((await entscheide(wer, id)).status).toBe(200)
    expect(await canReadLibrary(LIB, FREMD)).toBe(true)
    expect(await isCoCreatorOrOwner(LIB, FREMD)).toBe(false)
    expect(attrappe.sammlung('library_access_requests').docs.find((d) => d.id === id)).toMatchObject({ status: 'approved', reviewedBy: wer })
    expect(anMich('access-decision-owner')).toEqual([[OWNER]])
    const [, mail] = mails('access-decision-owner')[0]
    for (const teil of [wer, FREMD, 'Mein Raum', 'entziehen']) expect(mail.TextPart).toContain(teil)
    // Auch im Wir-Raum: richtiger Name und Link (vorher „Library“ und /explore/)
    expect(mails('access-approved')[0][1].TextPart).toContain('/explore/raum')
  })

  it('entscheidet der Owner selbst, bekommt er keine Mail', async () => {
    await entscheide(OWNER, await neueAnfrage(), 'rejected')
    expect(mails().map(([art]) => art)).toEqual(['access-rejected'])
  })

  it('zwei Entscheidungen zugleich: die erste gilt, die zweite löst keine Mail aus', async () => {
    const id = await neueAnfrage()
    const antworten = await Promise.all([entscheide(CO, id, 'approved'), entscheide(CO, id, 'rejected')])
    expect(antworten.map((a) => a.status).sort()).toEqual([200, 409])
    expect(mails()).toHaveLength(2)
  })

  it.each([LESERIN, MITWIRKEND, FREMD])('%s darf weder sehen noch entscheiden', async (wer) => {
    const id = await neueAnfrage()
    expect((await entscheide(wer, id)).status).toBe(403)
    expect((await listen(new NextRequest(url()), idParams)).status).toBe(403)
    expect(mails()).toEqual([])
  })

  it('Co-Creators sehen nur Anfragen, keine Einladungen, und entziehen nichts; Tokens bleiben auf dem Server', async () => {
    const id = await neueAnfrage()
    await attrappe.sammlung('library_access_requests').insertOne({ id: 'einladung', libraryId: LIB, userEmail: 'neu@example.org', status: 'pending', source: 'moderatorInvite', inviteToken: 'GEHEIM' })
    als(CO)
    const co = await (await listen(new NextRequest(url()), idParams)).json()
    expect(co.requests.map((r: { id: string }) => r.id)).toEqual([id])
    expect(co.darfVerwalten).toBe(false)
    expect((await entscheide(CO, 'einladung')).status).toBe(403)
    const loeschen = async (wer: string) => { als(wer); return (await entfernen(new NextRequest(url(), { method: 'DELETE' }), { params: Promise.resolve({ id: LIB, requestId: id }) })).status }
    expect(await loeschen(CO)).toBe(403)
    als(OWNER)
    const owner = await (await listen(new NextRequest(url()), idParams)).text()
    expect(owner).toContain('einladung')
    expect(owner).not.toContain('GEHEIM')
    await entscheide(CO, id)
    expect(await loeschen(OWNER)).toBe(200)
    expect(await canReadLibrary(LIB, FREMD)).toBe(false)
  })
})
