/**
 * Alte Einladungslinks (26.12.2026): Was abgelehnt, zurueckgezogen oder entzogen ist,
 * genehmigt kein Link mehr, und ein Zurueckziehen laesst keinen zweiten Eintrag gueltig.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', async () => (await import('./einladung.fixtures')).authAttrappe())
vi.mock('@/lib/services/mail-dispatch', async () => ({ dispatchMail: (await import('./einladung.fixtures')).h.mail }))

import { DELETE as anfrageBeenden } from '@/app/api/libraries/[id]/access-requests/[requestId]/route'
import { DELETE as zurueckRoute } from '@/app/api/libraries/[id]/invites/[einladungId]/route'
import { GET as vorschauRoute, POST as einladenRoute } from '@/app/api/libraries/[id]/invites/route'
import { DELETE as mitgliedEntfernen } from '@/app/api/libraries/[id]/members/route'
import { POST as gastLink } from '@/app/api/libraries/invites/[token]/accept/route'
import { POST as mitgliedLink } from '@/app/api/member-invites/[token]/accept/route'
import { POST as popupAntwort } from '@/app/api/user/accept-pending-invites/route'
import { canReadLibrary } from '@/lib/repositories/library-members-repo'
import { NextRequest } from 'next/server'
import { attrappe } from '../db/mongo-attrappe'
import { als, anfrage, einrichten, ersteAntwort, h, idParams, NEU } from './einladung.fixtures'
import { CO, LIB, MODERATION, OWNER } from './rollen-routen.fixtures'

const gaeste = attrappe.sammlung('library_access_requests')
const mitglieder = attrappe.sammlung('library_members')
const gast = (id: string, mehr: object = {}) => gaeste.insertOne({
  id, libraryId: LIB, userEmail: NEU, status: 'pending', source: 'moderatorInvite', invitedBy: CO, inviteToken: `t-${id}`, requestedAt: new Date(), ...mehr,
})
const stand = (id: string) => gaeste.docs.find((d) => d.id === id)
const oeffne = (route: typeof gastLink, token: string) => { als(NEU); return route(anfrage({}), { params: Promise.resolve({ token }) }) }
const zieheZurueck = (wer: string, einladungId: string) => { als(wer); return zurueckRoute(anfrage(undefined, 'DELETE'), { params: Promise.resolve({ id: LIB, einladungId }) }) }
const popup = (type: 'member' | 'access-request') => { als(NEU); return popupAntwort(anfrage({ libraryId: LIB, type, action: 'decline' })) }
const lade = async (rolle: 'reader' | 'co-creator') => {
  als(CO)
  const { stand: kreis } = await (await vorschauRoute(anfrage(), idParams)).json()
  return ersteAntwort(await einladenRoute(anfrage({ personen: [{ email: NEU }], rolle, stand: kreis }), idParams))
}
const entferne = () => { als(OWNER); return mitgliedEntfernen(new NextRequest(`http://localhost/x?email=${NEU}`, { method: 'DELETE' }), idParams) }

beforeEach(() => einrichten())
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('Ein alter Link genehmigt nichts mehr', () => {
  const ENDE: Array<[string, () => Promise<Response>]> = [
    ['abgelehnt', () => popup('access-request')],
    ['zurückgezogen', () => zieheZurueck(CO, 'g1')],
    ['in den Einstellungen zurückgezogen', () => { als(MODERATION); return anfrageBeenden(anfrage(undefined, 'DELETE'), { params: Promise.resolve({ id: LIB, requestId: 'g1' }) }) }],
    ['entzogen', async () => { await oeffne(gastLink, 't-g1'); return zieheZurueck(OWNER, 'g1') }],
  ]
  it.each(ENDE)('Gast, %s', async (_name, beende) => {
    await gast('g1')
    expect((await beende()).status).toBe(200)
    expect((await oeffne(gastLink, 't-g1')).status).toBe(404)
    expect(stand('g1')?.status).toBe('rejected')
    expect(await canReadLibrary(LIB, NEU)).toBe(false)
  })

  it.each([['abgelehnt', {}], ['entzogen', { withdrawn: true }]])('Altbestand: %s, aber der Token steht noch da; auch eine andere offene Einladung nimmt er nicht an', async (_name, mehr) => {
    await gast('alt', { status: 'rejected', reviewedAt: new Date(0), ...mehr })
    await gast('neu')
    expect((await oeffne(gastLink, 't-alt')).status).toBe(409)
    expect([stand('alt')?.status, stand('neu')?.status]).toEqual(['rejected', 'pending'])
    expect(await canReadLibrary(LIB, NEU)).toBe(false)
  })

  it.each([
    ['abgelehnt', () => popup('member')],
    ['zurückgezogen', () => zieheZurueck(CO, String(mitglieder.docs.find((d) => d.userEmail === NEU)!.einladungId))],
    ['entfernt', entferne],
  ])('Co-Creator, %s', async (_name, beende) => {
    expect((await lade('co-creator')).ergebnis).toBe('eingeladen')
    const token = String(mitglieder.docs.find((d) => d.userEmail === NEU)!.inviteToken)
    expect((await beende()).status).toBe(200)
    expect((await oeffne(mitgliedLink, token)).status).toBe(404)
    expect(await canReadLibrary(LIB, NEU)).toBe(false)
  })
})

describe('Zurückziehen lässt keinen zweiten Eintrag gültig', () => {
  it('Owner: alle Einträge der Person enden, auch andere Schreibweisen', async () => {
    await gast('g1')
    await gast('g2', { userEmail: NEU.toUpperCase(), status: 'approved', invitedBy: OWNER })
    expect((await zieheZurueck(OWNER, 'g1')).status).toBe(200)
    for (const id of ['g1', 'g2']) expect(stand(id)).toMatchObject({ status: 'rejected', withdrawn: true, reviewedBy: OWNER })
    expect(await canReadLibrary(LIB, NEU)).toBe(false)
  })

  it('Co-Creator: nur die eigenen offenen; einen bestehenden Zugang nimmt das Zurückziehen nicht weg', async () => {
    await gast('g1')
    await gast('g2')
    await gast('fremd', { invitedBy: OWNER })
    await gast('dabei', { status: 'approved', invitedBy: OWNER })
    expect((await zieheZurueck(CO, 'g1')).status).toBe(200)
    expect(['g1', 'g2', 'fremd', 'dabei'].map((id) => stand(id)?.status)).toEqual(['rejected', 'rejected', 'pending', 'approved'])
    expect((await zieheZurueck(CO, 'g1')).status).toBe(404)
  })

  it('zurückgezogen ist keine Ablehnung: Neu einladen geht, sobald die Mailbremse abgelaufen ist', async () => {
    await gast('g1')
    await zieheZurueck(CO, 'g1')
    expect((await lade('reader')).ergebnis).toBe('eingeladen')
    expect(h.mail).toHaveBeenCalled()
  })

  it('Owner entfernt ein Mitglied unter „Wer ist dabei?“: auch der Gastzugang endet', async () => {
    await gast('g1', { status: 'approved' })
    await mitglieder.insertOne({ libraryId: LIB, userEmail: NEU, role: 'co-creator', status: 'active', addedBy: OWNER, addedAt: new Date(), einladungId: 'm1' })
    expect((await zieheZurueck(OWNER, 'm1')).status).toBe(200)
    expect(await canReadLibrary(LIB, NEU)).toBe(false)
  })
})
