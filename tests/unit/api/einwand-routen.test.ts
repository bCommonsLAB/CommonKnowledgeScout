/**
 * Einwand, Zurueckziehen und Annehmen (Owner 26.12.2026). Der letzte Block belegt
 * den Befund „Popup zeigt Fehler“: Der Link hatte die Einladung schon angenommen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', async () => (await import('./einladung.fixtures')).authAttrappe())
vi.mock('@/lib/services/mail-dispatch', async () => ({ dispatchMail: (await import('./einladung.fixtures')).h.mail }))

import { DELETE as zurueckRoute } from '@/app/api/libraries/[id]/invites/[einladungId]/route'
import { GET as einwandAnsehen, POST as einwandRoute } from '@/app/api/libraries/[id]/invites/[einladungId]/einwand/route'
import { GET as dabeiRoute } from '@/app/api/libraries/[id]/members/dabei/route'
import { GET as vorschauRoute, POST as einladenRoute } from '@/app/api/libraries/[id]/invites/route'
import { POST as gastLink } from '@/app/api/libraries/invites/[token]/accept/route'
import { POST as mitgliedLink } from '@/app/api/member-invites/[token]/accept/route'
import { GET as popupLaden, POST as popupAntwort } from '@/app/api/user/accept-pending-invites/route'
import { canReadLibrary, isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import type { Dabei } from '@/types/library-dabei'
import type { EinladeRolle } from '@/types/library-einladung'
import { attrappe } from '../db/mongo-attrappe'
import { als, anfrage, einrichten, empfaenger, ersteAntwort, FREMD, h, idParams, mails, nachEinerStunde, NEU, personenEreignisse } from './einladung.fixtures'
import { BEGLEITUNG, CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER } from './rollen-routen.fixtures'

async function eingeladen(wer = CO, rolle: EinladeRolle = 'co-creator', mitMail = true): Promise<string> {
  als(wer)
  const { stand } = await (await vorschauRoute(anfrage(), idParams)).json()
  const res = await einladenRoute(anfrage({ personen: [{ email: NEU, name: 'Ben Neu' }], rolle, stand, nachricht: 'Passt gut' }), idParams)
  expect(await ersteAntwort(res)).toMatchObject({ status: 200, ergebnis: 'eingeladen' })
  if (mitMail) await nachEinerStunde()
  h.mail.mockClear()
  const e = einladung()!
  return String(e.einladungId ?? e.id)
}
const p = (einladungId: string) => ({ params: Promise.resolve({ id: LIB, einladungId }) })
const wendeEin = (wer: string | null, id: string, grund: unknown = 'Bitte erst reden') => { als(wer); return einwandRoute(anfrage({ grund }), p(id)) }
const nimmZurueck = (wer: string | null, id: string) => { als(wer); return zurueckRoute(anfrage(undefined, 'DELETE'), p(id)) }
const einladung = () => [...attrappe.sammlung('library_members').docs, ...attrappe.sammlung('library_access_requests').docs].find((d) => d.userEmail === NEU)
const popup = (action: 'accept' | 'decline', type: 'member' | 'access-request') => { als(NEU); return popupAntwort(anfrage({ libraryId: LIB, type, action })) }
const link = (rolle: EinladeRolle) => {
  als(NEU)
  return (rolle === 'reader' ? gastLink : mitgliedLink)(anfrage({}), { params: Promise.resolve({ token: String(einladung()!.inviteToken) }) })
}

beforeEach(() => einrichten())
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('Einwand', () => {
  it.each(['co-creator', 'reader'] as const)('%s: geht an einladende Person und Owner, bleibt festgehalten, sperrt nichts', async (rolle) => {
    const id = await eingeladen(CO, rolle)
    expect((await wendeEin(BEGLEITUNG, id)).status).toBe(200)
    expect(empfaenger()).toEqual([CO, OWNER].sort())
    for (const m of mails()) expect(m.TextPart).toContain('Bitte erst reden')
    // Die einladende Person sieht den Namen, nicht die Adresse der Person mit dem Einwand.
    expect(JSON.stringify(mails().find((m) => m.To[0].Email === CO))).not.toContain(BEGLEITUNG)
    expect(einladung()).toMatchObject({ status: 'pending', einwaende: [{ von: BEGLEITUNG, grund: 'Bitte erst reden' }] })
    expect((await link(rolle)).status).toBe(200)
    expect(einladung()!.einwaende).toHaveLength(1)
  })

  it.each([[null, 401], [FREMD, 404], [LESERIN, 403], [MITWIRKEND, 403], [CO, 403], [NEU, 404]])('%s darf nicht: %s', async (wer, status) => {
    const id = await eingeladen()
    expect((await wendeEin(wer, id)).status).toBe(status)
    als(wer)
    expect((await einwandAnsehen(anfrage(), p(id))).status).toBe(status)
    expect(mails()).toEqual([])
    expect(einladung()!.einwaende).toBeUndefined()
  })

  it('wer nicht mehr dabei ist, kann nicht mehr einwenden', async () => {
    const id = await eingeladen()
    attrappe.sammlung('library_members').docs.find((d) => d.userEmail === BEGLEITUNG)!.status = 'declined'
    expect((await wendeEin(BEGLEITUNG, id)).status).toBe(404)
  })

  it('der Link in der Mail zeigt nur an; erst das Absenden zählt, und nur einmal', async () => {
    const id = await eingeladen()
    als(MODERATION)
    const text = await (await einwandAnsehen(anfrage(), p(id))).text()
    expect(JSON.parse(text)).toMatchObject({ libraryName: 'Mein Raum', eingeladenVon: 'Coco Creator', eingeladen: 'Ben Neu', schonGeaeussert: false })
    expect(text).not.toContain('@')
    expect(einladung()!.einwaende).toBeUndefined()
    const status = (await Promise.all([wendeEin(MODERATION, id), wendeEin(MODERATION, id)])).map((r) => r.status).sort()
    expect(status).toEqual([200, 409])
    expect(mails()).toHaveLength(2)
    expect((await wendeEin(OWNER, id, '  ')).status).toBe(400)
    expect((await wendeEin(OWNER, id, 'x'.repeat(1001))).status).toBe(400)
  })
})

describe('Einwand schon vor der Mail', () => {
  it('unter „Wer ist dabei?“ angeboten und möglich, bevor die gesammelte Mail hinausgeht; nicht für die einladende Person', async () => {
    const id = await eingeladen(CO, 'co-creator', false)
    const angebot = async (wer: string) => { als(wer); return ((await (await dabeiRoute(anfrage(), idParams)).json()) as Dabei).offen![0].einwandId }
    expect(await angebot(CO)).toBeUndefined()
    expect(await angebot(MODERATION)).toBe(id)
    expect((await wendeEin(MODERATION, id)).status).toBe(200)
    expect(await angebot(MODERATION)).toBeUndefined()
    expect((await wendeEin(CO, id)).status).toBe(403)
    // Die Mail kommt trotzdem; der Einwand bleibt.
    await nachEinerStunde()
    expect(empfaenger('library-einladung-info')).toContain(MODERATION)
    expect(einladung()!.einwaende).toHaveLength(1)
  })
})

describe('Zurückziehen und Entfernen', () => {
  const FAELLE: Array<[string | null, EinladeRolle, number, number]> = [
    // wer, Rolle der Einladung (von CO), offen, angenommen
    [OWNER, 'co-creator', 200, 200], [OWNER, 'reader', 200, 200],
    [CO, 'co-creator', 200, 403], [CO, 'reader', 200, 403],
    [BEGLEITUNG, 'co-creator', 403, 403], [BEGLEITUNG, 'reader', 403, 403],
    [MODERATION, 'co-creator', 403, 403], [MODERATION, 'reader', 200, 200],
    [MITWIRKEND, 'reader', 403, 403], [LESERIN, 'reader', 403, 403], [FREMD, 'reader', 404, 404], [null, 'reader', 401, 401],
  ]
  it.each(FAELLE)('%s bei %s: offen %s, angenommen %s', async (wer, rolle, offen, angenommen) => {
    expect((await nimmZurueck(wer, await eingeladen(CO, rolle))).status).toBe(offen)
    // Gast-Eintraege bleiben als entzogen stehen, Mitglieds-Einladungen verschwinden.
    expect(einladung()?.status === 'pending').toBe(offen !== 200)
    if (offen === 200 && rolle === 'reader') expect(einladung()).toMatchObject({ status: 'rejected', withdrawn: true, reviewedBy: wer })
    await einrichten()
    const id = await eingeladen(CO, rolle)
    expect((await link(rolle)).status).toBe(200)
    expect((await nimmZurueck(wer, id)).status).toBe(angenommen)
    expect(await canReadLibrary(LIB, NEU)).toBe(angenommen !== 200)
  })

  it('nach dem Zurückziehen geht der Link nicht mehr', async () => {
    const id = await eingeladen()
    const token = String(einladung()!.inviteToken)
    await nimmZurueck(CO, id)
    als(NEU)
    expect((await mitgliedLink(anfrage({}), { params: Promise.resolve({ token }) })).status).toBe(404)
    expect(await canReadLibrary(LIB, NEU)).toBe(false)
  })
})

describe('Annehmen: Link und Popup (Befund „Fehler“)', () => {
  it.each([['co-creator', 'member'], ['reader', 'access-request']] as const)('%s: erst Link, dann Popup, dann Link noch einmal: alles gelingt, ein Ereignis', async (rolle, art) => {
    await eingeladen(CO, rolle)
    als(NEU)
    const { invites } = await (await popupLaden()).json()
    expect(invites).toEqual([expect.objectContaining({ type: art, invitedBy: 'Coco Creator', nachricht: 'Passt gut' })])
    expect((await link(rolle)).status).toBe(200)
    // Vorher 404, im Popup nur „Fehler“.
    expect((await popup('accept', art)).status).toBe(200)
    expect((await link(rolle)).status).toBe(200)
    expect(await canReadLibrary(LIB, NEU)).toBe(true)
    expect(await isCoCreatorOrOwner(LIB, NEU)).toBe(rolle === 'co-creator')
    expect(personenEreignisse().filter((e) => (e as { aktion: string }).aktion === 'beigetreten')).toHaveLength(1)
    const spaet = await popup('decline', art)
    expect(spaet.status).toBe(409)
    expect((await spaet.json()).error).toContain('schon angenommen')
  })

  it.each([['co-creator', 'member'], ['reader', 'access-request']] as const)('%s ablehnen: kein Zugang, und am selben Tag keine neue Einladung', async (rolle, art) => {
    await eingeladen(CO, rolle)
    expect((await popup('decline', art)).status).toBe(200)
    expect(await canReadLibrary(LIB, NEU)).toBe(false)
    als(CO)
    const { stand } = await (await vorschauRoute(anfrage(), idParams)).json()
    expect(await ersteAntwort(await einladenRoute(anfrage({ personen: [{ email: NEU }], rolle, stand }), idParams))).toMatchObject({ ergebnis: 'nichtMoeglich', grund: expect.stringContaining('gerade abgelehnt') })
    expect(empfaenger('library-einladung-info')).toEqual([])
  })
})
