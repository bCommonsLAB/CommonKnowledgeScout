/**
 * Gast-Library (ADR 0017): Einschalten, Anlegen, Grenze und Beenden. Der Gast
 * kommt nur an seinen Ordner und nie an die Zugangsdaten des Gastgebers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', async () => (await import('./einladung.fixtures')).authAttrappe())
vi.mock('@/lib/storage/storage-factory-server', async () => (await import('./gast-speicher.fixtures')).fabrikAttrappe())
vi.mock('@/lib/library/library-datei-nachziehen', () => ({ libraryDateiNachSpeichern: vi.fn(async () => ({ geschrieben: false })) }))
vi.mock('@/lib/repositories/storage-connections-repo', async (original) => ({ ...(await original<object>()), ...(await import('./gast-speicher.fixtures')).verbindungenAttrappe }))

import { GET as ansicht, POST as einstellen } from '@/app/api/account/gastgeber/route'
import { POST as personOrdner } from '@/app/api/account/gastgeber/personen/route'
import { GET as angebote } from '@/app/api/account/gast-libraries/route'
import { GET as hinweis } from '@/app/api/libraries/[id]/gast/route'
import { SpeicherortFehler } from '@/lib/library-access/speicherort-fehler'
import { beschreibeSpeicherVerbindung } from '@/lib/mcp/speicher-verbindung-info'
import { LibraryService } from '@/lib/services/library-service'
import { deleteStorageConnection } from '@/lib/storage-connections/connection-service'
import { toFactoryLibrary } from '@/lib/storage-connections/library-storage'
import { library } from '../repositories/libraries-fixtures'
import { als, FREMD } from './einladung.fixtures'
import { aktion, bereiteGast, gastLibrary, kennung, legeAn, libs, post, schalteEin, vermerke } from './gast-library.fixtures'
import { speicher } from './gast-speicher.fixtures'
import { BEGLEITUNG, CO, LESERIN, MITWIRKEND, MODERATION, OWNER } from './rollen-routen.fixtures'

const service = LibraryService.getInstance()
const params = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(async () => {
  await bereiteGast()
  for (const m of ['warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => undefined)
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('Einschalten', () => {
  it('ohne Anmeldung nichts', async () => {
    als(null)
    for (const res of [await ansicht(), await angebote(), await einstellen(post({ an: true })), await legeAn('X', null as never, 'k'), await aktion('x', 'beenden', null as never)]) expect(res.status).toBe(401)
  })

  it('legt den Ordner an; ausgeschaltet gibt es kein Angebot', async () => {
    expect(await kennung()).toBeUndefined()
    expect((await schalteEin('Schulung/ Gäste ')).status).toBe(200)
    expect([...speicher.ordner]).toEqual(['/Schulung', '/Schulung/Gäste'])
    expect(await kennung()).toBeTruthy()
    als(OWNER)
    await einstellen(post({ an: false }))
    expect(await kennung()).toBeUndefined()
  })

  it.each([['v-co', 403], ['v-2', 400], ['weg', 403], ['', 400]])('Verbindung %s: %s', async (id, status) => {
    expect((await schalteEin('/Gäste', id)).status).toBe(status)
    expect(speicher.createFolder).not.toHaveBeenCalled()
  })

  it.each([['', 400], ['/', 400], ['/a/../b', 400], ['/Archiv', 409], ['/archiv/Gäste', 409], ['/Archiv 2', 200]])('Ordner "%s": %s', async (ordner, status) => {
    await service.updateUserLibraries(OWNER, [...(await libs(OWNER)), library('eigene', {}, { type: 'nextcloud', path: '/Archiv', storageConnectionId: 'v-1' })])
    expect((await schalteEin(ordner)).status).toBe(status)
  })
})

describe('Angebot', () => {
  it('nur für aktive Co-Creators, ohne Adresse des Gastgebers', async () => {
    await schalteEin()
    for (const wer of [LESERIN, MODERATION, MITWIRKEND, FREMD, OWNER]) expect(await kennung(wer)).toBeUndefined()
    expect(await kennung(BEGLEITUNG)).toBeTruthy()
    als(CO)
    const text = await (await angebote()).text()
    expect(text).not.toMatch(/@|v-1|Wolke/)
    expect(JSON.parse(text)).toEqual([{ kennung: expect.any(String), name: 'Ona Owner', raum: 'Mein Raum' }])
  })
})

describe('Anlegen', () => {
  it('der Gast ist Owner, die Dateien liegen im eigenen Ordner beim Gastgeber', async () => {
    const lib = await gastLibrary()
    expect(lib).toMatchObject({ type: 'nextcloud', path: '/Gäste/Coco Creator/Kräuter', storageConnectionId: 'v-1' })
    expect(await service.isOwner(CO, lib.id)).toBe(true)
    expect((await libs(OWNER)).map((l) => l.id)).not.toContain(lib.id)
    expect([...speicher.ordner]).toEqual(['/Gäste', '/Gäste/Coco Creator', '/Gäste/Coco Creator/Kräuter'])
    expect((await toFactoryLibrary(lib, lib.path)).config).toMatchObject({ nextcloud: { username: 'ona' } })
  })

  it('wer kein Angebot hat, kommt auch mit bekannter Kennung nicht hinein', async () => {
    await schalteEin()
    const bei = await kennung()
    for (const wer of [LESERIN, MODERATION, MITWIRKEND, FREMD, OWNER]) expect((await legeAn('X', wer, bei)).status).toBe(403)
    expect(vermerke()).toEqual([])
  })

  it.each(['', '  ', '..', 'a/b', 'a\\b', 'x'.repeat(121)])('Name "%s": 400', async (name) => {
    await schalteEin()
    expect((await legeAn(name)).status).toBe(400)
    expect(vermerke()).toEqual([])
  })

  it('vorhandener Ordner, auch in anderer Schreibweise: 409, nichts übernommen und nichts gelöscht', async () => {
    await schalteEin()
    speicher.ordner.add('/Gäste/Coco Creator/Kräuter')
    expect((await legeAn('KRÄUTER')).status).toBe(409)
    expect((await legeAn('Kräuter')).status).toBe(409)
    expect(speicher.deleteItem).not.toHaveBeenCalled()
    expect(vermerke()).toEqual([])
    expect(await libs(CO)).toEqual([])
  })

  it('zwei gleichzeitige Versuche: einer gewinnt', async () => {
    await schalteEin()
    const bei = await kennung()
    const status = (await Promise.all([legeAn('Kräuter', CO, bei), legeAn('Kräuter', CO, bei)])).map((r) => r.status).sort()
    expect(status).toEqual([200, 409])
    expect(vermerke()).toHaveLength(1)
  })

  it('Speicher antwortet nicht: 502 ohne Einzelheiten, nichts bleibt zurück', async () => {
    await schalteEin()
    speicher.createFolder.mockRejectedValueOnce(new Error('https://cloud.example.com ona'))
    const res = await legeAn()
    expect(res.status).toBe(502)
    expect(await res.text()).not.toMatch(/cloud|ona/)
    expect(vermerke()).toEqual([])
  })

  it('Library lässt sich nicht speichern: der leere Ordner geht wieder weg, ein gefüllter bleibt', async () => {
    await schalteEin()
    vi.spyOn(service, 'updateLibrary').mockResolvedValue(false)
    expect((await legeAn()).status).toBe(500)
    expect([...speicher.ordner]).toEqual(['/Gäste', '/Gäste/Coco Creator'])
    speicher.createFolder.mockImplementationOnce(async () => { speicher.ordner.add('/Gäste/Coco Creator/Voll').add('/Gäste/Coco Creator/Voll/drin'); return { id: '/Gäste/Coco Creator/Voll' } })
    expect((await legeAn('Voll')).status).toBe(500)
    expect(speicher.ordner.has('/Gäste/Coco Creator/Voll')).toBe(true)
    expect(vermerke()).toEqual([])
  })
})

describe('Ordner je Person', () => {
  const setze = (person: string, ordner: string, wer = OWNER) => { als(wer); return personOrdner(post({ person, ordner })) }
  const pfade = async () => vermerke().map((v) => v.pfad)

  it('gleicher Name bei zwei Personen: beide bekommen ihre Library im eigenen Ordner', async () => {
    await schalteEin()
    expect((await legeAn('Kräuter', CO)).status).toBe(200)
    expect((await legeAn('Kräuter', BEGLEITUNG, await kennung(BEGLEITUNG))).status).toBe(200)
    expect(await pfade()).toEqual(['/Gäste/Coco Creator/Kräuter', '/Gäste/Bea Gleitung/Kräuter'])
  })

  it('der Gastgeber legt ihn fest; Vorhandenes bleibt, Neues kommt hinein', async () => {
    await gastLibrary()
    const res = await setze(CO, 'Schulung Mai')
    expect((await res.json()).personen).toEqual([{ person: BEGLEITUNG, name: 'Bea Gleitung', ordner: 'Bea Gleitung', vergeben: false }, { person: CO, name: 'Coco Creator', ordner: 'Schulung Mai', vergeben: true }])
    expect((await legeAn('Zweite')).status).toBe(200)
    expect(await pfade()).toEqual(['/Gäste/Coco Creator/Kräuter', '/Gäste/Schulung Mai/Zweite'])
  })

  it('zwei Personen nie im selben Ordner, auch nicht in anderer Schreibweise oder von selbst', async () => {
    await schalteEin()
    expect((await setze(CO, 'Bea Gleitung')).status).toBe(200)
    expect((await setze(BEGLEITUNG, 'BEA GLEITUNG')).status).toBe(409)
    await legeAn('Kräuter', BEGLEITUNG, await kennung(BEGLEITUNG))
    expect(await pfade()).toEqual(['/Gäste/Bea Gleitung 2/Kräuter'])
  })

  it.each([['..', 400], ['a/b', 400], ['', 400]])('Ordner "%s": %s', async (ordner, status) => {
    await schalteEin()
    expect((await setze(CO, ordner)).status).toBe(status)
  })

  it('nur für Personen, die Gast sein dürfen, und nur beim eigenen Speicher', async () => {
    await schalteEin()
    for (const person of [LESERIN, FREMD, OWNER]) expect((await setze(person, 'X')).status).toBe(404)
    expect((await setze(BEGLEITUNG, 'X', CO)).status).toBe(404)
    expect((await setze(CO, 'X', null as never)).status).toBe(401)
  })
})

describe('Grenze', () => {
  it.each([['/Gäste'], ['/'], [''], ['/Gäste/Andere'], ['/Gäste/Coco Creator'], ['/Gäste/Coco Creator/Kräuter/..']])('Pfad „%s“ lässt sich nicht setzen und nicht lesen', async (path) => {
    const lib = await gastLibrary()
    await expect(service.updateLibrary(CO, { ...lib, path })).rejects.toBeInstanceOf(SpeicherortFehler)
    await expect(toFactoryLibrary(lib, path)).rejects.toThrow()
    // Stand trotzdem so in der Datenbank: Auch dann gibt es keinen Zugang.
    await expect(toFactoryLibrary({ ...lib, path }, path)).rejects.toThrow()
  })

  it('eine andere Library des Gastes bekommt die Verbindung nicht', async () => {
    await gastLibrary()
    await expect(service.updateLibrary(CO, library('zweite', {}, { type: 'nextcloud', path: '/Gäste/Coco Creator/Kräuter', storageConnectionId: 'v-1' }))).rejects.toMatchObject({ status: 403 })
  })

  it('andere Einstellungen gehen, umziehen auf den eigenen Speicher auch', async () => {
    const lib = await gastLibrary()
    expect(await service.updateLibrary(CO, { ...lib, label: 'Neu' })).toBe(true)
    expect(await service.updateLibrary(CO, { ...lib, path: '/Eigenes', storageConnectionId: 'v-co' })).toBe(true)
    als(CO)
    expect(await (await hinweis(post({}), params(lib.id))).json()).toEqual({ hinweis: null })
  })

  it('der Gast erfährt den Namen, nie Konto, Adresse oder Bezeichnung', async () => {
    const lib = await gastLibrary()
    als(CO)
    expect(await (await hinweis(post({}), params(lib.id))).json()).toEqual({ hinweis: { gastgeber: 'Ona Owner', beendetAm: null } })
    als(OWNER)
    expect((await hinweis(post({}), params(lib.id))).status).toBe(404)
    expect(JSON.stringify(await beschreibeSpeicherVerbindung(lib))).not.toMatch(/cloud\.example|"ona"|Wolke|geheim-/)
  })
})

describe('Beenden', () => {
  it('gilt sofort, lässt sich zurücknehmen und löscht nichts', async () => {
    const lib = await gastLibrary()
    expect(await (await aktion(lib.id, 'beenden')).json()).toMatchObject({ gaeste: [{ library: 'Kräuter', gast: 'Coco Creator', ordner: '/Gäste/Coco Creator/Kräuter', beendetAm: expect.any(String), oeffentlich: false }] })
    await expect(toFactoryLibrary(lib, lib.path)).rejects.toThrow(/beendet/)
    expect(speicher.deleteItem).not.toHaveBeenCalled()
    await aktion(lib.id, 'erlauben')
    await expect(toFactoryLibrary(lib, lib.path)).resolves.toBeTruthy()
  })

  it('nur der Gastgeber, nur mit bekannter Aktion', async () => {
    const lib = await gastLibrary()
    expect((await aktion(lib.id, 'beenden', CO)).status).toBe(404)
    expect((await aktion(lib.id, 'loeschen')).status).toBe(400)
    await expect(toFactoryLibrary(lib, lib.path)).resolves.toBeTruthy()
  })

  it('Verbindung löschen geht erst ohne Gäste und Einstellung', async () => {
    const lib = await gastLibrary()
    await expect(deleteStorageConnection(OWNER, 'v-1')).rejects.toThrow(/Kräuter.*Gäste in meinem Speicher/)
    await aktion(lib.id, 'beenden')
    await expect(deleteStorageConnection(OWNER, 'v-1')).rejects.toThrow(/Gäste in meinem Speicher/)
  })
})
