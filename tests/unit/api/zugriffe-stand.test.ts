/** Letzter Stand der Freigaben: ersetzt, veraltet, Fehlversuche, Umzug, Loeschen; Hinweis beim Entfernen. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', async () => (await import('./einladung.fixtures')).authAttrappe())
vi.mock('@/lib/storage/storage-factory-server', async () => (await import('./zugriffe.fixtures')).fabrikAttrappe())
vi.mock('@/lib/storage-connections/library-storage', async (original) => ({ ...(await original<object>()), toFactoryLibrary: async (l: object) => l }))

import { GET as anfragenGET } from '@/app/api/libraries/[id]/access-requests/route'
import { GET as dabeiGET } from '@/app/api/libraries/[id]/members/dabei/route'
import { GET as mitgliederGET } from '@/app/api/libraries/[id]/members/route'
import { GET, POST } from '@/app/api/libraries/[id]/zugriffe/route'
import { LibraryService } from '@/lib/services/library-service'
import type { ZugriffeVoll } from '@/types/library-zugriffe'
import { attrappe } from '../db/mongo-attrappe'
import { als, anfrage, idParams, NEU } from './einladung.fixtures'
import { BEGLEITUNG, CO, LESERIN, LIB, MODERATION, OWNER } from './rollen-routen.fixtures'
import { aendereLibrary, bereite, eintrag, ergebnis, staende, z } from './zugriffe.fixtures'

const lies = async (weg: typeof GET, wer = OWNER) => { als(wer); return (await weg(anfrage(), idParams)).json() }
const hole = () => lies(GET) as Promise<ZugriffeVoll>
const pruefe = () => lies(POST) as Promise<ZugriffeVoll>
const vorStunden = (n: number) => new Date(Date.now() - n * 3_600_000)

beforeEach(async () => { await bereite(); vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('Stand', () => {
  it('nie geprüft: nicht grün, Prüfung fällig, GET prüft nicht selbst', async () => {
    expect(await hole()).toMatchObject({ hinweis: { art: 'nie_geprueft' }, geprueftAm: null, pruefungFaellig: true, speicher: 'unbekannt' })
    expect(z.liesZugriffe).not.toHaveBeenCalled()
  })

  it('eine Prüfung ersetzt den vorigen Stand ganz', async () => {
    z.liesZugriffe.mockResolvedValue(ergebnis([eintrag('person', 'Dora', 'dora@example.org')]))
    await pruefe()
    z.liesZugriffe.mockResolvedValue(ergebnis())
    expect((await pruefe()).hinweis).toEqual({ art: 'passt' })
    expect(staende()).toHaveLength(1)
    expect(JSON.stringify(staende())).not.toContain('Dora')
  })

  it.each([[23, false], [25, true]])('%s Stunden alt: fällig %s', async (stunden, faellig) => {
    await pruefe()
    staende()[0].geprueftAm = vorStunden(stunden)
    expect((await hole()).pruefungFaellig).toBe(faellig)
  })

  it('zieht die Library um, gilt der alte Stand nicht mehr', async () => {
    await pruefe()
    await aendereLibrary({ path: '/Anderswo' })
    expect(await hole()).toMatchObject({ hinweis: { art: 'nie_geprueft' }, geprueftAm: null })
  })

  it('verschwindet mit der Library', async () => {
    await pruefe()
    expect(await LibraryService.getInstance().deleteLibrary('andere@example.org', LIB)).toBe(false)
    expect(staende()).toHaveLength(1)
    expect(await LibraryService.getInstance().deleteLibrary(OWNER, LIB)).toBe(true)
    expect(staende()).toEqual([])
  })

  it('drücken mehrere gleichzeitig, wird einmal gefragt', async () => {
    await Promise.all([pruefe(), pruefe()])
    expect(z.liesZugriffe).toHaveBeenCalledTimes(1)
  })
})

describe('Ein Fehler ist nie „alles passt“', () => {
  const GRUENDE = ['nicht_erreichbar', 'abgelehnt', 'ordner_fehlt', 'unerwartete_antwort'] as const
  it.each(GRUENDE)('%s ohne und mit altem Stand', async (grund) => {
    z.liesZugriffe.mockResolvedValue({ art: 'fehler', speicher: 'nextcloud', grund })
    expect(await pruefe()).toMatchObject({ hinweis: { art: 'fehler', grund }, geprueftAm: null, speicher: 'nextcloud', pruefungFaellig: false })
    z.liesZugriffe.mockResolvedValue(ergebnis([eintrag('person', 'Coco', CO)]))
    const { geprueftAm } = await pruefe()
    z.liesZugriffe.mockResolvedValue({ art: 'fehler', speicher: 'nextcloud', grund })
    const a = await pruefe()
    expect(a).toMatchObject({ hinweis: { art: 'fehler', grund }, geprueftAm })
    expect(a.zeilen.find((p) => p.name === 'Coco Creator')!.ordner).toBe('aendern')
    expect(await lies(GET, LESERIN)).toMatchObject({ hinweis: { art: 'fehler', grund } })
  })

  it('wirft der Provider, steht der Text des Fehlers nicht im Protokoll', async () => {
    z.getProvider.mockRejectedValue(new Error('Konto anna@example.org fehlt'))
    expect((await pruefe()).hinweis).toEqual({ art: 'fehler', grund: 'nicht_erreichbar' })
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('@')
  })

  it.each([
    ['fremder Ordner', { ordner: { name: 'Garten', besitz: 'andere', besitzerName: 'Bruno', besitzerKennung: '0:bruno', verbindungDarf: 'lesen' } }, 'fremder_ordner'],
    ['Besitz offen', { ordner: { name: 'Garten', besitz: 'unbekannt', besitzerName: null, besitzerKennung: null, verbindungDarf: null } }, 'besitz_unbekannt'],
    ['unbekannte Art', { luecken: ['unbekannte_art'] }, 'unbekannte_art'],
    ['Link', { eintraege: [eintrag('link', null, null, 'lesen')] }, 'gruppe_oder_link'],
    ['Gruppe', { eintraege: [eintrag('gruppe', 'Vorstand')] }, 'gruppe_oder_link'],
  ] as const)('%s: unvollständig statt grün', async (_was, ueber, weil) => {
    z.liesZugriffe.mockResolvedValue(ergebnis([], ueber as never))
    const a = await pruefe()
    expect(a.hinweis).toEqual({ art: 'unvollstaendig', weil })
    if (weil === 'fremder_ordner') {
      expect(a.zeilen[0].ordner).toBe('lesen')
      expect(a.zeilen.at(-1)).toMatchObject({ name: 'Bruno', raum: 'ungeklaert', ordner: 'gehoert' })
      expect(JSON.stringify(await lies(GET, LESERIN))).not.toContain('Bruno')
    }
  })
})

describe('Hinweis beim Entfernen', () => {
  beforeEach(async () => {
    const gast = attrappe.sammlung('library_access_requests').docs[0]
    Object.assign(gast, { id: 'a-9', source: 'self' })
    z.liesZugriffe.mockResolvedValue(ergebnis([eintrag('person', 'Coco', CO), eintrag('person', 'Lea', LESERIN)]))
    await pruefe()
  })

  it('Owner sieht ihn in Mitglieder- und Leserliste', async () => {
    const { members } = (await lies(mitgliederGET as typeof GET)) as { members: Array<{ userEmail: string; oeffnetOrdner?: string }> }
    expect(members.filter((m) => m.oeffnetOrdner).map((m) => [m.userEmail, m.oeffnetOrdner])).toEqual([[CO, 'nextcloud']])
    const { requests } = (await lies(anfragenGET as typeof GET)) as { requests: Array<{ oeffnetOrdner?: string }> }
    expect(requests.map((r) => r.oeffnetOrdner)).toEqual(['nextcloud'])
  })

  it('Moderation und Begleitung erfahren es in keiner Liste', async () => {
    expect(JSON.stringify(await lies(anfragenGET as typeof GET, MODERATION))).not.toContain('oeffnetOrdner')
    expect(JSON.stringify(await lies(mitgliederGET as typeof GET, BEGLEITUNG))).not.toContain('oeffnetOrdner')
    expect(JSON.stringify(await lies(dabeiGET as typeof GET, MODERATION))).not.toContain('oeffnetOrdner')
  })

  it('„Wer ist dabei?“: nur an Personen, die man entfernen darf', async () => {
    await attrappe.sammlung('library_members').insertOne({ libraryId: LIB, userEmail: NEU, role: 'co-creator', status: 'pending', addedBy: CO, addedAt: new Date(), einladungId: 'e-1' })
    z.liesZugriffe.mockResolvedValue(ergebnis([eintrag('person', 'Ben', NEU)]))
    await pruefe()
    const offen = async (wer: string) => ((await lies(dabeiGET as typeof GET, wer)) as { offen: Array<{ oeffnetOrdner?: string }> }).offen[0].oeffnetOrdner
    expect([await offen(OWNER), await offen(CO), await offen(BEGLEITUNG)]).toEqual(['nextcloud', 'nextcloud', undefined])
  })
})
