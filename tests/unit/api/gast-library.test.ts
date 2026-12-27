/**
 * Gast-Library (ADR 0017): Angebot, Anlegen, Grenze und Beenden. Der Gast
 * kommt nur an seinen Ordner und nie an die Zugangsdaten des Gastgebers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', async () => (await import('./einladung.fixtures')).authAttrappe())
vi.mock('@/lib/storage/storage-factory-server', async () => (await import('./gast-speicher.fixtures')).fabrikAttrappe())
vi.mock('@/lib/library/library-datei-nachziehen', () => ({ libraryDateiNachSpeichern: vi.fn(async () => ({ geschrieben: false })) }))
vi.mock('@/lib/repositories/storage-connections-repo', async (original) => ({ ...(await original<object>()), ...(await import('./gast-speicher.fixtures')).verbindungenAttrappe }))

import { GET as angebote } from '@/app/api/account/gast-libraries/route'
import { GET as hinweis } from '@/app/api/libraries/[id]/gast/route'
import { SpeicherortFehler } from '@/lib/library-access/speicherort-fehler'
import { beschreibeSpeicherVerbindung } from '@/lib/mcp/speicher-verbindung-info'
import { LibraryService } from '@/lib/services/library-service'
import { deleteStorageConnection } from '@/lib/storage-connections/connection-service'
import { toFactoryLibrary } from '@/lib/storage-connections/library-storage'
import { library } from '../repositories/libraries-fixtures'
import { als, FREMD } from './einladung.fixtures'
import { aktion, bereiteGast, gastLibrary, kennung, legeAn, libs, post, gibPlatz, vermerke } from './gast-library.fixtures'
import { speicher } from './gast-speicher.fixtures'
import { BEGLEITUNG, CO, LESERIN, MITWIRKEND, MODERATION, OWNER } from './rollen-routen.fixtures'

const service = LibraryService.getInstance()
const params = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(async () => {
  await bereiteGast()
  for (const m of ['warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => undefined)
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('Angebot', () => {
  it('nur für aktive Co-Creators, ohne Adresse des Gastgebers', async () => {
    await gibPlatz()
    await gibPlatz('/Gäste/Bea', BEGLEITUNG)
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
    expect(lib).toMatchObject({ type: 'nextcloud', path: '/Gäste/Coco/Kräuter', storageConnectionId: 'v-1' })
    expect(await service.isOwner(CO, lib.id)).toBe(true)
    expect((await libs(OWNER)).map((l) => l.id)).not.toContain(lib.id)
    expect([...speicher.ordner]).toEqual(['/Gäste', '/Gäste/Coco', '/Gäste/Coco/Kräuter'])
    expect((await toFactoryLibrary(lib, lib.path)).config).toMatchObject({ nextcloud: { username: 'ona' } })
  })

  it('wer kein Angebot hat, kommt auch mit bekannter Kennung nicht hinein', async () => {
    await gibPlatz()
    const bei = await kennung()
    for (const wer of [LESERIN, MODERATION, MITWIRKEND, FREMD, OWNER]) expect((await legeAn('X', wer, bei)).status).toBe(403)
    expect(vermerke()).toEqual([])
  })

  it.each(['', '  ', '..', 'a/b', 'a\\b', 'x'.repeat(121)])('Name "%s": 400', async (name) => {
    await gibPlatz()
    expect((await legeAn(name)).status).toBe(400)
    expect(vermerke()).toEqual([])
  })

  it('vorhandener Ordner, auch in anderer Schreibweise: 409, nichts übernommen und nichts gelöscht', async () => {
    await gibPlatz()
    speicher.ordner.add('/Gäste/Coco/Kräuter')
    expect((await legeAn('KRÄUTER')).status).toBe(409)
    expect((await legeAn('Kräuter')).status).toBe(409)
    expect(speicher.deleteItem).not.toHaveBeenCalled()
    expect(vermerke()).toEqual([])
    expect(await libs(CO)).toEqual([])
  })

  it('zwei gleichzeitige Versuche: einer gewinnt', async () => {
    await gibPlatz()
    const bei = await kennung()
    const status = (await Promise.all([legeAn('Kräuter', CO, bei), legeAn('Kräuter', CO, bei)])).map((r) => r.status).sort()
    expect(status).toEqual([200, 409])
    expect(vermerke()).toHaveLength(1)
  })

  it('Speicher antwortet nicht: 502 ohne Einzelheiten, nichts bleibt zurück', async () => {
    await gibPlatz()
    speicher.createFolder.mockRejectedValueOnce(new Error('https://cloud.example.com ona'))
    const res = await legeAn()
    expect(res.status).toBe(502)
    expect(await res.text()).not.toMatch(/cloud|ona/)
    expect(vermerke()).toEqual([])
  })

  it('Library lässt sich nicht speichern: der leere Ordner geht wieder weg, ein gefüllter bleibt', async () => {
    await gibPlatz()
    vi.spyOn(service, 'updateLibrary').mockResolvedValue(false)
    expect((await legeAn()).status).toBe(500)
    expect([...speicher.ordner]).toEqual(['/Gäste', '/Gäste/Coco'])
    speicher.createFolder.mockImplementationOnce(async () => { speicher.ordner.add('/Gäste/Coco/Voll').add('/Gäste/Coco/Voll/drin'); return { id: '/Gäste/Coco/Voll' } })
    expect((await legeAn('Voll')).status).toBe(500)
    expect(speicher.ordner.has('/Gäste/Coco/Voll')).toBe(true)
    expect(vermerke()).toEqual([])
  })
})

describe('Grenze', () => {
  it.each([['/Gäste'], ['/'], [''], ['/Gäste/Andere'], ['/Gäste/Coco'], ['/Gäste/Coco/Kräuter/..']])('Pfad „%s“ lässt sich nicht setzen und nicht lesen', async (path) => {
    const lib = await gastLibrary()
    await expect(service.updateLibrary(CO, { ...lib, path })).rejects.toBeInstanceOf(SpeicherortFehler)
    await expect(toFactoryLibrary(lib, path)).rejects.toThrow()
    // Stand trotzdem so in der Datenbank: Auch dann gibt es keinen Zugang.
    await expect(toFactoryLibrary({ ...lib, path }, path)).rejects.toThrow()
  })

  it('eine andere Library des Gastes bekommt die Verbindung nicht', async () => {
    await gastLibrary()
    await expect(service.updateLibrary(CO, library('zweite', {}, { type: 'nextcloud', path: '/Gäste/Coco/Kräuter', storageConnectionId: 'v-1' }))).rejects.toMatchObject({ status: 403 })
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
    expect(await (await aktion(lib.id, 'beenden')).json()).toMatchObject({ gaeste: [{ library: 'Kräuter', gast: 'Coco Creator', ordner: '/Gäste/Coco/Kräuter', beendetAm: expect.any(String), oeffentlich: false }] })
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
