/**
 * „Wer ist das?“: Zuordnung von Hand. Wer sie setzen darf, wie lange sie gilt,
 * und dass sie nie ein Recht vergibt, weder hier noch im Speicher.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', async () => (await import('./einladung.fixtures')).authAttrappe())
vi.mock('@/lib/storage/storage-factory-server', async () => (await import('./zugriffe.fixtures')).fabrikAttrappe())
vi.mock('@/lib/storage-connections/library-storage', async (original) => ({ ...(await original<object>()), toFactoryLibrary: async (l: object) => l }))

import { GET, POST } from '@/app/api/libraries/[id]/zugriffe/route'
import { POST as zuordnungPOST } from '@/app/api/libraries/[id]/zugriffe/zuordnung/route'
import { entzieheZugang } from '@/lib/library-access/zugang-entziehen'
import { ordnerZugriff } from '@/lib/library-access/zugriffe/ordner-zugriff'
import { canReadLibrary, isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import type { ZugriffeVoll } from '@/types/library-zugriffe'
import { attrappe } from '../db/mongo-attrappe'
import { als, anfrage, FREMD, idParams, NEU } from './einladung.fixtures'
import { BEGLEITUNG, CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER } from './rollen-routen.fixtures'
import { aendereLibrary, bereite, eintrag, ergebnis, staende, z } from './zugriffe.fixtures'

const DORA = eintrag('person', 'Dora')
const EMIL = eintrag('person', 'Emil', null, 'lesen')
const pruefe = async (wer = OWNER) => { als(wer); return (await (await POST(anfrage({}), idParams)).json()) as ZugriffeVoll }
const hole = async (wer = OWNER) => { als(wer); return (await (await GET(anfrage(), idParams)).json()) as ZugriffeVoll }
const sende = (wer: string | null, body: object) => { als(wer); return zuordnungPOST(anfrage(body), idParams) }
const konto = (a: ZugriffeVoll, name: string) => a.zeilen.flatMap((p) => p.klaeren).find((k) => k.name === name)!.konto
const wer = (a: ZugriffeVoll, name: string) => a.auswahl.find((p) => p.name === name)!.mitglied
const zeile = (a: ZugriffeVoll, name: string) => a.zeilen.find((p) => p.name === name)
const klaere = async (name: string, mitglied: string | null, als_ = OWNER) => {
  const a = await hole(als_)
  const res = await sende(als_, { person: konto(a, name), mitglied: mitglied && wer(a, mitglied) })
  expect(res.status).toBe(200)
  return (await res.json()) as ZugriffeVoll
}
const neuDabei = (addedAt: Date) => attrappe.sammlung('library_members').insertOne({ libraryId: LIB, userEmail: NEU, role: 'co-creator', status: 'pending', addedBy: OWNER, addedAt, eingeladenAls: 'Dora' })
const spaeter = () => new Date(Date.now() + 60_000)

beforeEach(async () => { await bereite(); z.liesZugriffe.mockResolvedValue(ergebnis([DORA])); await pruefe() })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('Anzeige', () => {
  it('offen, dann eine Zeile, dann „Niemand von hier“', async () => {
    const offen = await hole()
    expect(offen.hinweis).toEqual({ art: 'ungeklaert', personen: [{ name: 'Dora' }] })
    expect(zeile(offen, 'Dora')).toMatchObject({ raum: 'ungeklaert', ordner: 'aendern' })
    const eine = await klaere('Dora', 'Coco Creator')
    expect(eine.hinweis).toEqual({ art: 'passt' })
    expect(zeile(eine, 'Dora')).toBeUndefined()
    expect(zeile(eine, 'Coco Creator')).toMatchObject({ raum: 'co-creator', ordner: 'aendern', klaeren: [{ name: 'Dora', gewaehlt: wer(eine, 'Coco Creator') }] })
    const niemand = await klaere('Dora', null, CO)
    expect(niemand.hinweis).toMatchObject({ art: 'fremde', ungeklaert: 0, personen: [{ name: 'Dora' }] })
    expect(zeile(niemand, 'Dora')).toMatchObject({ raum: 'nicht_eingeladen', klaeren: [{ gewaehlt: null }] })
    expect(zeile(niemand, 'Coco Creator')!.ordner).toBe('nur_raum')
    expect(staende()[0].zuordnungen).toEqual([expect.objectContaining({ kennung: DORA.kennung, email: null, von: CO, am: expect.any(Date) })])
  })

  it('mehrere: ein Hinweis; wer sicher nicht eingeladen ist, geht vor', async () => {
    z.liesZugriffe.mockResolvedValue(ergebnis([DORA, EMIL]))
    expect((await pruefe()).hinweis).toEqual({ art: 'ungeklaert', personen: [{ name: 'Dora' }, { name: 'Emil' }] })
    expect((await klaere('Emil', null)).hinweis).toEqual({ art: 'fremde', kann: 'lesen', ungeklaert: 1, personen: [{ name: 'Emil' }] })
  })

  it('gleicher Name wird nicht vorgeschlagen und nicht zugeordnet', async () => {
    z.liesZugriffe.mockResolvedValue(ergebnis([eintrag('person', 'Coco Creator')]))
    const a = await pruefe()
    expect(a.hinweis.art).toBe('ungeklaert')
    expect(a.zeilen.at(-1)!.klaeren).toEqual([{ konto: expect.any(String), name: 'Coco Creator' }])
  })

  it('passt die Adresse genau, zählt sie vor der Zuordnung, und es gibt nichts zu klären', async () => {
    await klaere('Dora', 'Coco Creator')
    z.liesZugriffe.mockResolvedValue(ergebnis([{ ...DORA, email: MITWIRKEND }]))
    const a = await pruefe()
    expect(zeile(a, 'Mit Wirkend')!.ordner).toBe('aendern')
    expect(zeile(a, 'Coco Creator')!.ordner).toBe('nur_raum')
    expect(a.auswahl).toEqual([])
  })

  it('abweichende Adresse: „Das ist jemand von hier“, zwei Freigaben an dieselbe Adresse sind eine Person', async () => {
    const mail = { ...DORA, email: 'coco@privat.example.org' }
    z.liesZugriffe.mockResolvedValue(ergebnis([mail, { ...mail, art: 'extern', kennung: 'share:9', name: null, recht: 'lesen' }]))
    const vorher = await pruefe()
    expect(zeile(vorher, 'Dora')).toMatchObject({ raum: 'nicht_eingeladen', klaeren: [{ name: 'Dora' }] })
    const nachher = await klaere('Dora', 'Coco Creator', CO)
    expect(nachher.hinweis).toEqual({ art: 'passt' })
    expect(zeile(nachher, 'Coco Creator')).toMatchObject({ ordner: 'aendern', klaeren: [{ name: 'Dora' }] })
    expect(zeile(nachher, 'Coco Creator')!.klaeren).toHaveLength(1)
    expect(JSON.stringify(nachher)).not.toContain('@')
    expect((await klaere('Dora', null)).hinweis).toMatchObject({ art: 'fremde', personen: [{ name: 'Dora' }] })
  })

  it('fremder Ordnerbesitzer: eine Zeile, bleibt beim Prüfen, der Hinweis bleibt ruhig', async () => {
    const ordner = { name: 'Garten', besitz: 'andere' as const, besitzerName: 'Bruno', besitzerKennung: '0:bruno', verbindungDarf: 'aendern' as const }
    z.liesZugriffe.mockResolvedValue(ergebnis([], { ordner }))
    expect(zeile(await pruefe(), 'Bruno')).toMatchObject({ raum: 'ungeklaert', ordner: 'gehoert' })
    await klaere('Bruno', 'Mit Wirkend')
    const a = await pruefe()
    expect(zeile(a, 'Bruno')).toBeUndefined()
    expect(zeile(a, 'Mit Wirkend')).toMatchObject({ raum: 'contributor', ordner: 'gehoert' })
    expect(a).toMatchObject({ hinweis: { art: 'unvollstaendig', weil: 'fremder_ordner' }, ordner: { besitzerName: 'Mit Wirkend' } })
    expect(zeile(await klaere('Bruno', null), 'Bruno')).toMatchObject({ raum: 'nicht_eingeladen', ordner: 'gehoert' })
    expect(await isCoCreatorOrOwner(LIB, MITWIRKEND)).toBe(false)
    z.liesZugriffe.mockResolvedValue(ergebnis([], { ordner: { ...ordner, besitzerKennung: null } }))
    expect(zeile(await pruefe(), 'Bruno')!.klaeren).toEqual([])
    expect(staende()[0].zuordnungen).toEqual([])
  })

  it('Verweise verraten Co-Creators weder Kennung noch Adresse, Lesende bekommen keine', async () => {
    await klaere('Dora', 'Coco Creator')
    expect(JSON.stringify(await hole(CO))).not.toMatch(/kennung|@/)
    expect(JSON.stringify(await hole(LESERIN))).not.toMatch(/klaeren|auswahl|gewaehlt|Dora|kennung|@/)
  })
})

describe('Wer darf', () => {
  it.each([[null, 401], [FREMD, 404], [LESERIN, 403], [MITWIRKEND, 403], [MODERATION, 403], [CO, 200], [BEGLEITUNG, 200], [OWNER, 200]])('%s: %s', async (person, status) => {
    const a = await hole()
    const res = await sende(person, { person: konto(a, 'Dora'), mitglied: wer(a, 'Coco Creator') })
    expect(res.status).toBe(status)
    expect(staende()[0].zuordnungen).toHaveLength(status === 200 ? 1 : 0)
    if (status !== 200) expect(Object.keys(await res.json())).toEqual(['error'])
  })

  it('unbrauchbare Eingaben: 400, unbekannte Verweise: 409, nichts gespeichert', async () => {
    const a = await hole()
    const k = konto(a, 'Dora')
    for (const body of [{}, { person: k }, { person: k, mitglied: '' }, { person: k, mitglied: 1 }, { mitglied: null }]) expect((await sende(OWNER, body)).status).toBe(400)
    for (const body of [{ person: DORA.kennung, mitglied: null }, { person: k, mitglied: CO }, { person: k, mitglied: 'x' }]) expect((await sende(OWNER, body)).status).toBe(409)
    expect(staende()[0].zuordnungen).toEqual([])
  })
})

describe('Eine Zuordnung vergibt nie ein Recht', () => {
  it('ändert nur den Stand: keine Mitgliedschaft, keine Anfrage, kein Aufruf im Speicher', async () => {
    const sammlungen = ['library_members', 'library_access_requests', 'user_libraries', 'libraries', 'aktions_protokoll']
    const bild = () => JSON.stringify(sammlungen.map((s) => attrappe.sammlung(s).docs))
    const vorher = bild()
    z.liesZugriffe.mockClear(); z.getProvider.mockClear()
    await klaere('Dora', 'Mit Wirkend')
    expect(bild()).toBe(vorher)
    expect(z.getProvider).not.toHaveBeenCalled()
  })

  it('Lesende bleiben Lesende, Fremde bleiben Fremde', async () => {
    const a = await hole()
    // LESERIN hat keinen Namen; „kann ändern“ im Ordner macht sie hier nicht zur Mitarbeitenden.
    const leserin = a.auswahl.find((p) => p.raum === 'reader')!.mitglied
    expect((await sende(OWNER, { person: konto(a, 'Dora'), mitglied: leserin })).status).toBe(200)
    expect(await isCoCreatorOrOwner(LIB, LESERIN)).toBe(false)
    expect((await sende(LESERIN, { person: konto(a, 'Dora'), mitglied: null })).status).toBe(403)
    expect(await canReadLibrary(LIB, FREMD)).toBe(false)
  })
})

describe('Wie lange sie gilt', () => {
  it('bleibt beim neuen Prüfen und nach einem Fehlversuch', async () => {
    await klaere('Dora', 'Coco Creator')
    expect((await pruefe()).hinweis).toEqual({ art: 'passt' })
    z.liesZugriffe.mockResolvedValue({ art: 'fehler', speicher: 'nextcloud', grund: 'nicht_erreichbar' })
    await pruefe()
    z.liesZugriffe.mockResolvedValue(ergebnis([DORA]))
    expect((await pruefe()).hinweis).toEqual({ art: 'passt' })
  })

  it('endet, wenn die Freigabe verschwindet, auch wenn sie später wiederkommt', async () => {
    await klaere('Dora', 'Coco Creator')
    z.liesZugriffe.mockResolvedValue(ergebnis())
    await pruefe()
    expect(staende()[0].zuordnungen).toEqual([])
    z.liesZugriffe.mockResolvedValue(ergebnis([DORA]))
    expect((await pruefe()).hinweis.art).toBe('ungeklaert')
  })

  it('endet, wenn die Library umzieht', async () => {
    await klaere('Dora', 'Coco Creator')
    await aendereLibrary({ path: '/Anderswo' })
    expect((await pruefe()).hinweis.art).toBe('ungeklaert')
  })

  it('endet, wenn das Mitglied entfernt wird; der Hinweis beim Entfernen kennt sie vorher', async () => {
    await klaere('Dora', 'Coco Creator')
    expect([...(await ordnerZugriff(LIB, [CO, LESERIN])).keys()]).toEqual([CO])
    await entzieheZugang(LIB, CO, OWNER)
    expect(staende()[0].zuordnungen).toEqual([])
    expect((await hole()).hinweis.art).toBe('ungeklaert')
  })

  it('„Niemand von hier“ ist wieder offen, sobald jemand Neues dazukommt', async () => {
    await klaere('Dora', null)
    expect((await hole()).hinweis.art).toBe('fremde')
    await neuDabei(spaeter())
    expect((await hole()).hinweis.art).toBe('ungeklaert')
  })

  it('eine später neu eingeladene Person erbt keine alte Zuordnung', async () => {
    await neuDabei(new Date(Date.now() - 1000))
    await klaere('Dora', 'Dora')
    expect((await hole()).hinweis).toEqual({ art: 'passt' })
    attrappe.sammlung('library_members').docs.find((d) => d.userEmail === NEU)!.addedAt = spaeter()
    expect((await hole()).hinweis.art).toBe('ungeklaert')
  })
})
