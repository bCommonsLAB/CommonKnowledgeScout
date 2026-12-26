/**
 * Der Owner bietet jemandem, der schon mitarbeitet, eine andere Rolle an (26.12.2026):
 * Die alte Rolle gilt bis zur Annahme weiter, auch nach Ablehnen oder Zurueckziehen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', async () => (await import('./einladung.fixtures')).authAttrappe())
vi.mock('@/lib/services/mail-dispatch', async () => ({ dispatchMail: (await import('./einladung.fixtures')).h.mail }))

import { DELETE as zurueckRoute } from '@/app/api/libraries/[id]/invites/[einladungId]/route'
import { POST as einwandRoute } from '@/app/api/libraries/[id]/invites/[einladungId]/einwand/route'
import { GET as vorschauRoute, POST as einladenRoute } from '@/app/api/libraries/[id]/invites/route'
import { GET as dabeiRoute } from '@/app/api/libraries/[id]/members/dabei/route'
import { GET as mitgliederRoute, PUT as erneutSenden } from '@/app/api/libraries/[id]/members/route'
import { POST as linkRoute } from '@/app/api/member-invites/[token]/accept/route'
import { GET as popupLaden, POST as popupAntwort } from '@/app/api/user/accept-pending-invites/route'
import { datenZeile } from '@/lib/library/instanzdaten-format'
import { canReadLibrary, isCoCreatorOrOwner, isModeratorOrOwner } from '@/lib/repositories/library-members-repo'
import type { Dabei } from '@/types/library-dabei'
import type { EinladeRolle } from '@/types/library-einladung'
import type { Rollenwechsel } from '@/types/library-members'
import { attrappe } from '../db/mongo-attrappe'
import { als, anfrage, einrichten, empfaenger, ersteAntwort, FREMD, h, idParams, nachEinerStunde, personenEreignisse } from './einladung.fixtures'
import { BEGLEITUNG, CO, LIB, MODERATION, OWNER } from './rollen-routen.fixtures'

const mitglied = (email: string) => attrappe.sammlung('library_members').docs.find((d) => d.userEmail === email)!
const angebot = (email = BEGLEITUNG) => mitglied(email).rollenwechsel as Rollenwechsel | undefined
async function biete(rolle: EinladeRolle = 'moderator', email = BEGLEITUNG) {
  als(OWNER)
  const { stand } = await (await vorschauRoute(anfrage(), idParams)).json()
  return einladenRoute(anfrage({ personen: [{ email }], rolle, stand, nachricht: 'Bitte moderiere' }), idParams)
}
const link = (token: string, wer = BEGLEITUNG) => { als(wer); return linkRoute(anfrage({}), { params: Promise.resolve({ token }) }) }
const popup = (action: 'accept' | 'decline') => { als(BEGLEITUNG); return popupAntwort(anfrage({ libraryId: LIB, type: 'member', action })) }
const dabei = async (wer: string) => { als(wer); return (await (await dabeiRoute(anfrage(), idParams)).json()) as Dabei }

async function giltAlteRolle(): Promise<void> {
  expect(await canReadLibrary(LIB, BEGLEITUNG)).toBe(true)
  expect(await isCoCreatorOrOwner(LIB, BEGLEITUNG)).toBe(true)
  expect(await isModeratorOrOwner(LIB, BEGLEITUNG)).toBe(false)
  expect(mitglied(BEGLEITUNG)).toMatchObject({ role: 'co-creator', status: 'active', prozessbegleitung: true })
}

beforeEach(() => einrichten())
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('Neue Rolle für jemanden, der schon mitarbeitet', () => {
  it('solange das Angebot offen ist, gilt die alte Rolle; beides ist sichtbar', async () => {
    expect(await ersteAntwort(await biete())).toMatchObject({ ergebnis: 'eingeladen' })
    await giltAlteRolle()
    const d = await dabei(OWNER)
    expect(d.personen.find((p) => p.name === 'Bea Gleitung')).toMatchObject({ rolle: 'co-creator', begleitet: true })
    expect(d.offen).toEqual([expect.objectContaining({ name: 'Bea Gleitung', rolle: 'moderator' })])
    expect(await ersteAntwort(await biete('contributor'))).toMatchObject({ ergebnis: 'schonEingeladen' })
  })

  it.each(['link', 'popup'] as const)('Annahme über %s tauscht die Rolle; der Link geht danach noch einmal', async (weg) => {
    await biete()
    const token = angebot()!.inviteToken
    als(BEGLEITUNG)
    expect((await (await popupLaden()).json()).invites).toEqual([expect.objectContaining({ role: 'moderator', nachricht: 'Bitte moderiere' })])
    expect((await (weg === 'link' ? link(token) : popup('accept'))).status).toBe(200)
    expect(await isModeratorOrOwner(LIB, BEGLEITUNG)).toBe(true)
    expect(await isCoCreatorOrOwner(LIB, BEGLEITUNG)).toBe(false)
    expect(mitglied(BEGLEITUNG)).not.toHaveProperty('rollenwechsel')
    expect(mitglied(BEGLEITUNG)).not.toHaveProperty('prozessbegleitung')
    expect((await link(token)).status).toBe(200)
    expect(personenEreignisse().filter((e) => (e as { aktion: string }).aktion === 'beigetreten')).toHaveLength(1)
  })

  it('Ablehnen: alte Rolle bleibt, zweites Ablehnen ist kein Fehler, kein neues Angebot am selben Tag', async () => {
    await biete()
    const token = angebot()!.inviteToken
    expect((await popup('decline')).status).toBe(200)
    expect((await popup('decline')).status).toBe(200)
    expect((await link(token)).status).toBe(404)
    await giltAlteRolle()
    expect(await ersteAntwort(await biete())).toMatchObject({ ergebnis: 'nichtMoeglich', grund: expect.stringContaining('gerade abgelehnt') })
  })

  it('Zurückziehen nimmt nur das Angebot weg', async () => {
    await biete()
    const { id, inviteToken } = angebot()!
    als(OWNER)
    expect((await zurueckRoute(anfrage(undefined, 'DELETE'), { params: Promise.resolve({ id: LIB, einladungId: id }) })).status).toBe(200)
    expect((await link(inviteToken)).status).toBe(404)
    await giltAlteRolle()
  })

  it('fremde Person und alter Link nehmen das Angebot nicht an', async () => {
    mitglied(BEGLEITUNG).inviteToken = 'alt'
    await biete()
    expect((await link(angebot()!.inviteToken, FREMD)).status).toBe(403)
    expect((await link('alt')).status).toBe(200)
    await giltAlteRolle()
    expect(angebot()).toBeDefined()
  })

  it('der Kreis wird gesammelt informiert, die Person selbst nicht; Einwände wandern bei der Annahme mit', async () => {
    const res = await biete()
    expect((await res.json()).werdenInformiert).toBe(2)
    const einladungId = angebot()!.id
    const wendeEin = (wer: string) => { als(wer); return einwandRoute(anfrage({ grund: 'Erst reden' }), { params: Promise.resolve({ id: LIB, einladungId }) }) }
    expect((await wendeEin(CO)).status).toBe(200)
    expect((await wendeEin(CO)).status).toBe(409)
    expect((await wendeEin(BEGLEITUNG)).status).toBe(403)
    await nachEinerStunde()
    expect(empfaenger('library-einladung-info')).toEqual([CO, MODERATION].sort())
    expect((await popup('accept')).status).toBe(200)
    expect(mitglied(BEGLEITUNG)).toMatchObject({ einladungId, einwaende: [{ von: CO }], informiert: expect.arrayContaining([{ email: MODERATION, versendet: true }]) })
  })

  it('erneut senden trifft das Angebot; der Token verlässt den Server nicht', async () => {
    await biete()
    const alt = angebot()!.inviteToken
    const nochmal = () => { als(OWNER); return erneutSenden(anfrage({ email: BEGLEITUNG }, 'PUT'), idParams) }
    expect((await nochmal()).status).toBe(429)
    angebot()!.zuletztGesendet = new Date(Date.now() - 11 * 60_000)
    h.mail.mockClear()
    expect((await nochmal()).status).toBe(200)
    expect(empfaenger()).toEqual([BEGLEITUNG])
    const neu = angebot()!.inviteToken
    expect(neu).not.toBe(alt)
    als(OWNER)
    expect(await (await mitgliederRoute(anfrage(), idParams)).text()).not.toContain(neu)
    expect(datenZeile('mitglied', mitglied(BEGLEITUNG))).not.toContain(neu)
    await giltAlteRolle()
  })
})
