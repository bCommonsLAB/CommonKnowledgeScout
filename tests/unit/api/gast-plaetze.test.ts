/**
 * Plaetze fuer Gaeste (ADR 0017): Der Gastgeber waehlt Person, Speicher und
 * Ordner; niemand landet im Ordner eines anderen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', async () => (await import('./einladung.fixtures')).authAttrappe())
vi.mock('@/lib/storage/storage-factory-server', async () => (await import('./gast-speicher.fixtures')).fabrikAttrappe())
vi.mock('@/lib/library/library-datei-nachziehen', () => ({ libraryDateiNachSpeichern: vi.fn(async () => ({ geschrieben: false })) }))
vi.mock('@/lib/repositories/storage-connections-repo', async (original) => ({ ...(await original<object>()), ...(await import('./gast-speicher.fixtures')).verbindungenAttrappe }))

import { GET as ansicht } from '@/app/api/account/gastgeber/route'
import { GET as ordnerRoute } from '@/app/api/account/gastgeber/ordner/route'
import { DELETE as platzRoute } from '@/app/api/account/gastgeber/plaetze/[id]/route'
import { GET as angebote } from '@/app/api/account/gast-libraries/route'
import { LibraryService } from '@/lib/services/library-service'
import { toFactoryLibrary } from '@/lib/storage-connections/library-storage'
import { library } from '../repositories/libraries-fixtures'
import { als, FREMD } from './einladung.fixtures'
import { aktion, bereiteGast, gastLibrary, kennung, legeAn, libs, post, gibPlatz, vermerke } from './gast-library.fixtures'
import { speicher } from './gast-speicher.fixtures'
import { BEGLEITUNG, CO, LESERIN, MITWIRKEND, MODERATION, OWNER } from './rollen-routen.fixtures'

const service = LibraryService.getInstance()
const params = (id: string) => ({ params: Promise.resolve({ id }) })
const entferne = (id: string, wer: string | null = OWNER) => { als(wer); return platzRoute(post({}), params(id)) }
const ordnerListe = (wer: string | null, verbindung: string, pfad = '') => { als(wer); return ordnerRoute(new NextRequest(`http://localhost/api/x?${new URLSearchParams({ verbindung, pfad })}`)) }

beforeEach(async () => {
  await bereiteGast()
  for (const m of ['warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => undefined)
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('Platz geben', () => {
  const ansichtVon = async (wer = OWNER) => { als(wer); return (await ansicht()).json() }

  it('ohne Anmeldung nichts', async () => {
    als(null)
    for (const res of [await ansicht(), await angebote(), await gibPlatz('/X', CO, 'v-1', null), await ordnerListe(null, 'v-1'), await entferne('x', null), await legeAn('X', null as never, 'k'), await aktion('x', 'beenden', null as never)]) expect(res.status).toBe(401)
  })

  it('jeder Gast an einem anderen Ort; wer keinen Platz hat, bekommt kein Angebot', async () => {
    expect(await ansichtVon()).toMatchObject({ plaetze: [], waehlbar: [{ person: BEGLEITUNG, name: 'Bea Gleitung' }, { person: CO, name: 'Coco Creator' }] })
    expect(await kennung()).toBeUndefined()
    expect((await gibPlatz('Projekte/ Garten ')).status).toBe(200)
    expect([...speicher.ordner]).toEqual(['/Projekte', '/Projekte/Garten'])
    expect(await kennung(BEGLEITUNG)).toBeUndefined()
    await gibPlatz('/Schulung/Mai/Bea', BEGLEITUNG)
    expect((await legeAn('Kräuter')).status).toBe(200)
    expect((await legeAn('Kräuter', BEGLEITUNG, await kennung(BEGLEITUNG))).status).toBe(200)
    expect(vermerke().map((v) => v.pfad)).toEqual(['/Projekte/Garten/Kräuter', '/Schulung/Mai/Bea/Kräuter'])
    expect(await ansichtVon()).toMatchObject({ plaetze: [{ name: 'Bea Gleitung' }, { person: CO, speicher: 'Meine Wolke', ordner: '/Projekte/Garten', arbeitetMit: true }], waehlbar: [] })
  })

  it('Ordner ändern: Vorhandenes bleibt, Neues kommt hinein', async () => {
    await gastLibrary()
    expect((await gibPlatz('/Anderswo')).status).toBe(200)
    expect((await legeAn('Zweite')).status).toBe(200)
    expect(vermerke().map((v) => v.pfad)).toEqual(['/Gäste/Coco/Kräuter', '/Anderswo/Zweite'])
  })

  it('entfernen: nichts Neues mehr, Vorhandenes läuft weiter; nur der eigene Gastgeber', async () => {
    const lib = await gastLibrary()
    const id = (await ansichtVon()).plaetze[0].id
    expect((await entferne(id, CO)).status).toBe(404)
    expect((await entferne(id)).status).toBe(200)
    expect(await kennung()).toBeUndefined()
    expect((await legeAn('Zweite', CO, id)).status).toBe(403)
    await expect(toFactoryLibrary(lib, lib.path)).resolves.toBeTruthy()
  })

  it.each([['v-co', 403], ['v-2', 400], ['weg', 403], ['', 400]])('Verbindung %s: %s', async (id, status) => {
    expect((await gibPlatz('/Gäste', CO, id)).status).toBe(status)
    expect((await ordnerListe(OWNER, id)).status).toBe(status)
    expect(speicher.createFolder).not.toHaveBeenCalled()
  })

  it.each([LESERIN, MODERATION, MITWIRKEND, FREMD, OWNER])('%s kann nicht Gast sein', async (person) => {
    expect((await gibPlatz('/X', person)).status).toBe(404)
  })

  it('ein Co-Creator hat selbst keine Personen zur Wahl', async () => {
    expect((await gibPlatz('/X', BEGLEITUNG, 'v-co', CO)).status).toBe(404)
  })

  it.each([['', 400], ['/', 400], ['/a/../b', 400], ['/Archiv', 409], ['/archiv/Gäste', 409], ['/Archiv 2', 200]])('Ordner "%s": %s', async (ordner, status) => {
    await service.updateUserLibraries(OWNER, [...(await libs(OWNER)), library('eigene', {}, { type: 'nextcloud', path: '/Archiv', storageConnectionId: 'v-1' })])
    expect((await gibPlatz(ordner)).status).toBe(status)
  })

  it.each([['/Gäste/Coco', 409], ['/gäste/COCO', 409], ['/Gäste/Coco/Kräuter', 409], ['/Gäste', 409], ['/Gäste/Coco 2', 200]])('zweiter Gast in „%s“: %s, auch wenn der erste umgezogen ist', async (ordner, status) => {
    await gastLibrary()
    expect((await gibPlatz(ordner, BEGLEITUNG)).status).toBe(status)
    await gibPlatz('/Anderswo')
    expect((await gibPlatz(ordner, BEGLEITUNG)).status).toBe(status)
  })

  it('Ordner zum Auswählen: Unterordner je Ebene, Verschwundenes wird gesagt', async () => {
    for (const p of ['/B', '/A', '/A/Innen', '/.versteckt']) speicher.ordner.add(p)
    expect(await (await ordnerListe(OWNER, 'v-1')).json()).toEqual([{ name: 'A' }, { name: 'B' }])
    expect(await (await ordnerListe(OWNER, 'v-1', '/A')).json()).toEqual([{ name: 'Innen' }])
    expect((await ordnerListe(OWNER, 'v-1', '/Weg')).status).toBe(404)
  })
})
