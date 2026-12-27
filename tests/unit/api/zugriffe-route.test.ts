/**
 * „Wer hat Zugriff?“: je Rolle an der Antwort der Route. Namen und Kennungen
 * nicht Eingeladener verlassen den Server nur fuer Owner und Co-Creators, ihre
 * Adressen nur fuer den Owner.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', async () => (await import('./einladung.fixtures')).authAttrappe())
vi.mock('@/lib/storage/storage-factory-server', async () => (await import('./zugriffe.fixtures')).fabrikAttrappe())
vi.mock('@/lib/storage-connections/library-storage', async (original) => ({ ...(await original<object>()), toFactoryLibrary: async (l: object) => l }))

import { GET, POST } from '@/app/api/libraries/[id]/zugriffe/route'
import type { ZugriffeEinfach, ZugriffeVoll } from '@/types/library-zugriffe'
import { attrappe } from '../db/mongo-attrappe'
import { als, anfrage, FREMD, h, idParams, NEU } from './einladung.fixtures'
import { BEGLEITUNG, CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER } from './rollen-routen.fixtures'
import { aendereLibrary, bereite, eintrag, ergebnis, staende, z } from './zugriffe.fixtures'

const hole = async (wer: string | null) => { als(wer); return GET(anfrage(), idParams) }
const pruefe = async (wer: string | null) => { als(wer); return POST(anfrage({}), idParams) }
const voll = async (res: Response) => { expect(res.status).toBe(200); return (await res.json()) as ZugriffeVoll }
const DORA = eintrag('person', 'Dora', 'dora@example.org')

beforeEach(() => bereite())
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe.each([['nicht öffentlich', false], ['öffentlich', true]])('Library %s', (_n, isPublic) => {
  beforeEach(() => bereite(isPublic))

  it.each([[null, 401], [FREMD, 404]])('%s erfährt nichts und prüft nichts: %s', async (wer, status) => {
    for (const res of [await hole(wer), await pruefe(wer)]) {
      expect(res.status).toBe(status)
      expect(Object.keys(await res.json())).toEqual(['error'])
    }
    expect(z.liesZugriffe).not.toHaveBeenCalled()
  })

  it.each([MODERATION, MITWIRKEND, LESERIN])('%s sieht nur Anzahlen und darf nicht prüfen', async (wer) => {
    z.liesZugriffe.mockResolvedValue(ergebnis([DORA, eintrag('person', 'Emil', null), eintrag('gruppe', 'Vorstand'), eintrag('link', null, null, 'lesen')], { luecken: ['unbekannte_art'] }))
    await pruefe(OWNER)
    expect((await pruefe(wer)).status).toBe(403)
    expect(z.liesZugriffe).toHaveBeenCalledTimes(1)
    const res = await hole(wer)
    expect(res.headers.get('cache-control')).toContain('no-store')
    const text = await res.text()
    expect(text).not.toMatch(/@|kennung|Dora|Emil|Vorstand|Ona Konto|cloud\.example/)
    const a = JSON.parse(text) as ZugriffeEinfach
    expect(a).toMatchObject({ sicht: 'einfach', raum: 'Garten', hinweis: { art: 'andere', personen: 2, gruppen: 1, unklar: true }, ordner: { besitz: 'owner' }, owner: { name: 'Ona Owner', ich: false } })
    expect(a.personen).toHaveLength(6)
    expect(a.personen.filter((p) => p.ich)).toHaveLength(1)
    expect(a.nichtSichtbar.map((n) => n.art)).toEqual(['gruppe', 'link', 'unbekannte_art', 'teile', 'technik'])
  })
})

describe('Owner und Co-Creators', () => {
  it('Owner: Name und Adresse nicht Eingeladener, nie Kennungen', async () => {
    z.liesZugriffe.mockResolvedValue(ergebnis([DORA, eintrag('person', 'Coco K.', CO.toUpperCase()), eintrag('gruppe', 'Vorstand', null, 'lesen')]))
    const res = await pruefe(OWNER)
    expect(await res.clone().text()).not.toContain('kennung')
    const a = await voll(res)
    expect(a.hinweis).toEqual({ art: 'fremde', kann: 'aendern', ungeklaert: 0, personen: [{ name: 'Dora', email: 'dora@example.org' }] })
    expect(a.zeilen.map((p) => [p.name, p.raum, p.ordner])).toEqual([
      ['Ona Owner', 'owner', 'gehoert'], ['Bea Gleitung', 'co-creator', 'nur_raum'], ['Coco Creator', 'co-creator', 'aendern'], ['Mo Deration', 'moderator', 'kein_zugriff'],
      ['Mit Wirkend', 'contributor', 'kein_zugriff'], [null, 'reader', 'kein_zugriff'], ['Dora', 'nicht_eingeladen', 'aendern'], ['Vorstand', 'nicht_eingeladen', 'lesen'],
    ])
    expect(a).toMatchObject({ freigabeAdresse: 'https://cloud.example.com/index.php/f/77', pruefungFaellig: false, speichern: { person: { name: 'Bea Gleitung', ich: false }, konto: 'Ona Konto' } })
  })

  it.each([CO, BEGLEITUNG])('%s: Namen ja, Adressen nein, auch nicht als Name', async (wer) => {
    z.liesZugriffe.mockResolvedValue(ergebnis([DORA, eintrag('extern', 'frida@example.org', 'frida@example.org')], { kontoName: OWNER, adresse: { url: 'https://1drv.example.com/x', nurOwner: true } }))
    const res = await pruefe(wer)
    const text = await res.clone().text()
    expect(text).not.toMatch(/@|1drv/)
    const a = await voll(res)
    expect(a.hinweis).toMatchObject({ art: 'fremde', personen: [{ name: 'Dora' }, { name: null }] })
    expect(a.speichern.person.ich).toBe(true)
    expect(a.freigabeAdresse).toBeNull()
  })

  it('gleicher Name ist keine Zuordnung; ohne Adresse bleibt es offen', async () => {
    z.liesZugriffe.mockResolvedValue(ergebnis([eintrag('person', 'Coco Creator')]))
    const a = await voll(await pruefe(OWNER))
    expect(a.hinweis).toMatchObject({ art: 'ungeklaert' })
    expect(a.zeilen.at(-1)).toMatchObject({ name: 'Coco Creator', raum: 'ungeklaert' })
    expect(a.zeilen.find((p) => p.raum === 'co-creator')!.ordner).toBe('unbekannt')
  })

  it('eine offene Einladung gilt als eingeladen, Lesende erfahren davon nichts', async () => {
    await attrappe.sammlung('library_members').insertOne({ libraryId: LIB, userEmail: NEU, role: 'co-creator', status: 'pending', addedBy: OWNER, addedAt: new Date(), eingeladenAls: 'Ben Neu' })
    z.liesZugriffe.mockResolvedValue(ergebnis([eintrag('person', 'Ben', NEU)]))
    const a = await voll(await pruefe(OWNER))
    expect(a.hinweis).toEqual({ art: 'passt' })
    expect(a.zeilen.at(-1)).toMatchObject({ name: 'Ben Neu', raum: 'offen', ordner: 'aendern', eingeladenVon: { name: 'Ona Owner' } })
    expect(await (await hole(LESERIN)).text()).not.toContain('Ben')
  })

  it('Namen nicht ladbar: Fehler statt einer Liste ohne Namen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    h.getUserList.mockRejectedValue(new Error('weg'))
    expect((await hole(CO)).status).toBe(500)
  })
})

describe('Gast-Library (ADR 0017)', () => {
  const GASTGEBER = 'paula@example.org'
  beforeEach(async () => {
    await attrappe.sammlung('gast_vermerke').insertOne({ _id: LIB, gastgeberKonto: GASTGEBER, gastgeberEmail: GASTGEBER, gast: OWNER, verbindungId: 'v-1', pfad: '/Ablage/Garten', angelegtAm: new Date() })
    h.getUserList.mockImplementation(async ({ emailAddress }: { emailAddress: string[] }) => ({ data: emailAddress.map((email) => ({ emailAddresses: [{ emailAddress: email }], firstName: email === GASTGEBER ? 'Paula' : null })) }))
  })

  it('der Ordner gehört dem Gastgeber, nicht der Person, der die Library gehört', async () => {
    const a = await voll(await pruefe(OWNER))
    expect(a).toMatchObject({ hinweis: { art: 'passt' }, zugangVon: { name: 'Paula', gast: true }, ordner: { besitz: 'andere', besitzerName: 'Paula' }, freigabeAdresse: null })
    expect(a.zeilen.find((p) => p.raum === 'owner')!.ordner).not.toBe('gehoert')
    expect(a.zeilen.filter((p) => p.name === 'Paula').map((p) => p.ordner)).toEqual(['gehoert'])
    expect(JSON.stringify(a)).not.toContain(GASTGEBER)
  })

  it('umgezogen: Der alte Vermerk zählt nicht mehr', async () => {
    await aendereLibrary({ storageConnectionId: 'v-eigen' })
    expect((await voll(await pruefe(OWNER))).zugangVon.gast).toBe(false)
  })
})

describe('Rechner', () => {
  it.each([['local'], ['helfer']] as const)('%s: nichts zu prüfen, der Speicher wird nicht einmal geöffnet', async (type) => {
    await aendereLibrary({ type, storageConnectionId: undefined })
    for (const res of [await hole(OWNER), await pruefe(OWNER)]) {
      expect(await voll(res)).toMatchObject({ speicher: 'rechner', hinweis: { art: 'nicht_moeglich', grund: 'rechner' }, pruefbar: false, pruefungFaellig: false, geprueftAm: null, nichtSichtbar: [{ art: 'technik' }] })
    }
    expect(z.getProvider).not.toHaveBeenCalled()
    expect(staende()).toEqual([])
  })
})
