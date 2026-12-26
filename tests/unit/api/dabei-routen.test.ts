/**
 * „Wer ist dabei?“ (Owner 26.12.2026): Rechte-Tabelle ueber alle Rollen, auch bei
 * oeffentlicher Library; nie Adressen; Einwaende und offene Einladungen nur an
 * die Richtigen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', async () => (await import('./einladung.fixtures')).authAttrappe())
vi.mock('@/lib/services/mail-dispatch', async () => ({ dispatchMail: (await import('./einladung.fixtures')).h.mail }))

import { GET } from '@/app/api/libraries/[id]/members/dabei/route'
import type { Dabei } from '@/types/library-dabei'
import { attrappe } from '../db/mongo-attrappe'
import { als, anfrage, einrichten, FREMD, h, idParams, NEU } from './einladung.fixtures'
import { BEGLEITUNG, CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER } from './rollen-routen.fixtures'

const frage = async (wer: string | null) => { als(wer); return GET(anfrage(), idParams) }
const dabei = async (wer: string) => (await (await frage(wer)).json()) as Dabei
const einwaende = [{ von: BEGLEITUNG, grund: 'Bitte erst reden', zeit: new Date() }]

async function bestand(isPublic: boolean): Promise<void> {
  await einrichten({ publicPublishing: { isPublic, siteEnabled: true, slugName: 'raum' } })
  await attrappe.sammlung('library_members').insertOne({
    libraryId: LIB, userEmail: NEU, role: 'co-creator', status: 'pending', addedBy: CO, addedAt: new Date(), einladungId: 'e-1', eingeladenAls: 'Ben Neu', einwaende,
  })
  await attrappe.sammlung('library_members').insertOne({ libraryId: LIB, userEmail: 'nein@example.org', role: 'co-creator', status: 'declined', addedBy: CO, addedAt: new Date() })
  await attrappe.sammlung('library_access_requests').insertOne({ id: 'a-1', libraryId: LIB, userEmail: FREMD, status: 'pending', source: 'self', requestedAt: new Date() })
  // Auch als Gast eingetragen: zaehlt nur einmal.
  await attrappe.sammlung('library_access_requests').insertOne({ id: 'a-2', libraryId: LIB, userEmail: CO, status: 'approved', source: 'self', requestedAt: new Date() })
}
beforeEach(() => bestand(false))
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe.each([['nicht öffentlich', false], ['öffentlich mit Website', true]])('Library %s', (_name, isPublic) => {
  beforeEach(() => bestand(isPublic))

  it.each([[null, 401], [FREMD, 404], [NEU, 404], ['nein@example.org', 404]])('%s erfährt nichts: %s', async (wer, status) => {
    const res = await frage(wer)
    expect(res.status).toBe(status)
    expect(Object.keys(await res.json())).toEqual(['error'])
  })

  it.each([
    [OWNER, true], [CO, true], [BEGLEITUNG, true], [MODERATION, true], [MITWIRKEND, false], [LESERIN, false],
  ])('%s sieht alle sechs; offene Einladungen: %s', async (wer, darfEinladen) => {
    const res = await frage(wer)
    expect(res.headers.get('cache-control')).toContain('no-store')
    const d = (await res.json()) as Dabei
    expect(d.personen.map((p) => [p.name, p.rolle])).toEqual([
      ['Ona Owner', 'owner'], ['Bea Gleitung', 'co-creator'], ['Coco Creator', 'co-creator'], ['Mo Deration', 'moderator'], ['Mit Wirkend', 'contributor'], [null, 'reader'],
    ])
    expect(d.personen.filter((p) => p.ich)).toHaveLength(1)
    expect(d.personen[1]).toMatchObject({ begleitet: true, eingeladenVon: { name: 'Ona Owner' } })
    expect(d.darfEinladen).toBe(darfEinladen)
    if (darfEinladen) expect(d.offen).toHaveLength(1)
    else expect(d.offen).toBeNull()
  })
})

describe('Was in der Antwort steht', () => {
  it('nie eine Adresse; nur die einladende Person sieht die selbst eingegebene', async () => {
    for (const wer of [OWNER, BEGLEITUNG, MODERATION, MITWIRKEND, LESERIN]) expect(JSON.stringify(await dabei(wer))).not.toContain('@')
    const eigene = await dabei(CO)
    expect(eigene.offen).toEqual([expect.objectContaining({ name: 'Ben Neu', adresse: NEU, eingeladenVon: { name: 'Coco Creator' } })])
    expect(JSON.stringify(eigene).match(/@/g)).toHaveLength(1)
  })

  it('Einwände und Zurückziehen nur für Owner und einladende Person', async () => {
    for (const wer of [OWNER, CO]) expect((await dabei(wer)).offen![0]).toMatchObject({ einladungId: 'e-1', einwaende: [{ von: 'Bea Gleitung', grund: 'Bitte erst reden' }] })
    for (const wer of [BEGLEITUNG, MODERATION]) {
      const [offen] = (await dabei(wer)).offen!
      expect(offen).not.toHaveProperty('einwaende')
      expect(offen).not.toHaveProperty('einladungId')
    }
  })

  it('nach der Annahme bleibt der Einwand für beide sichtbar, entfernen kann nur der Owner', async () => {
    attrappe.sammlung('library_members').docs.find((d) => d.userEmail === NEU)!.status = 'active'
    const ben = async (wer: string) => (await dabei(wer)).personen.find((p) => p.name === 'Ben Neu')!
    expect(await ben(OWNER)).toMatchObject({ einladungId: 'e-1', einwaende: [{ von: 'Bea Gleitung' }] })
    expect(await ben(CO)).toMatchObject({ einwaende: [{ von: 'Bea Gleitung' }] })
    expect(await ben(CO)).not.toHaveProperty('einladungId')
    expect(await ben(LESERIN)).not.toHaveProperty('einwaende')
  })

  it('Namen nicht ladbar: Fehler statt einer Liste ohne Namen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    h.getUserList.mockRejectedValue(new Error('weg'))
    expect((await frage(CO)).status).toBe(500)
  })
})
