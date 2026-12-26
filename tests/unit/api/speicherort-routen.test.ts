// @vitest-environment node
/**
 * Speicherort einer Library (26.12.2026): Auf der Web-Instanz traegt nur der
 * Betreiber einen Serverordner ein, ueber keinen Weg jemand sonst. Eine
 * Speicher-Verbindung gehoert dem Konto der Library. Das Geraet bleibt frei.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), verbindung: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/library/library-datei-nachziehen', () => ({ libraryDateiNachSpeichern: vi.fn(async () => ({ geschrieben: false })) }))
vi.mock('@/lib/repositories/storage-connections-repo', async (original) => ({ ...(await original<object>()), getStorageConnection: h.verbindung }))

import { PATCH, PUT } from '@/app/api/libraries/[id]/route'
import { POST as importieren } from '@/app/api/libraries/import/route'
import { POST } from '@/app/api/libraries/route'
import { SpeicherortFehler } from '@/lib/library-access/speicherort-fehler'
import { LibraryService } from '@/lib/services/library-service'
import type { Library } from '@/types/library'
import { library } from '../repositories/libraries-fixtures'
import { LIB, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const service = LibraryService.getInstance()
const anfrage = (method: string, body: unknown) => new NextRequest('http://localhost/api/libraries', { method, body: JSON.stringify(body) })
const params = { params: Promise.resolve({ id: LIB }) }
const gespeichert = () => service.getUserLibraries(OWNER)
const bestand = (ueber: Partial<Library>) => rollenAnlegen(ueber)

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.stubEnv('KS_AUTH_MODE', 'clerk')
  vi.stubEnv('KS_ADMIN_EMAIL', 'betrieb@example.org')
  for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => undefined)
  h.auth.mockResolvedValue({ userId: 'u' })
  h.currentUser.mockResolvedValue({ emailAddresses: [{ emailAddress: OWNER }], primaryEmailAddress: { emailAddress: OWNER } })
  h.verbindung.mockResolvedValue(null)
  await bestand({ type: 'onedrive', path: '/Archiv' })
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

/** Jeder Weg, der Typ oder Pfad setzt. */
const WEGE: Array<[string, () => Promise<Response>]> = [
  ['neu anlegen', () => POST(anfrage('POST', library('neu', {}, { type: 'local', path: '/srv/x' })))],
  ['neu anlegen ohne Pfad', () => POST(anfrage('POST', library('neu', {}, { type: 'local', path: '' })))],
  ['bestehende umstellen (POST)', () => POST(anfrage('POST', library(LIB, {}, { type: 'local', path: '/srv/x' })))],
  ['bestehende umstellen (PATCH)', () => PATCH(anfrage('PATCH', { type: 'local', path: '/srv/x' }), params)],
  ['bestehende umstellen (PUT)', () => PUT(anfrage('PUT', { id: LIB, type: 'local', config: {} }), params)],
  ['importieren', () => importieren(anfrage('POST', { libraryData: { label: 'Neu', type: 'local', path: '/srv/x' } }))],
]

describe('lokaler Ordner auf der Web-Instanz', () => {
  it.each(WEGE)('%s: 403, nichts gespeichert, Meldung ohne Pfad', async (_name, weg) => {
    const vorher = await gespeichert()
    const antwort = await weg()
    expect(antwort.status).toBe(403)
    expect(JSON.stringify(await antwort.json())).not.toContain('/srv')
    expect(await gespeichert()).toEqual(vorher)
  })

  it.each(WEGE)('%s: der Betreiber darf', async (_name, weg) => {
    vi.stubEnv('KS_ADMIN_EMAIL', OWNER)
    expect((await weg()).status).toBe(200)
  })

  it('bestehende lokale Library: Einstellungen gehen weiter, ein anderer Pfad nicht', async () => {
    await bestand({ type: 'local', path: '/srv/alt' })
    expect((await PATCH(anfrage('PATCH', { config: { scanExcludeGlobs: ['tmp/**'] } }), params)).status).toBe(200)
    expect((await POST(anfrage('POST', library(LIB, {}, { type: 'local', path: '/srv/alt', label: 'Neu' })))).status).toBe(200)
    expect((await PATCH(anfrage('PATCH', { path: '/srv' }), params)).status).toBe(403)
    expect((await gespeichert())[0]).toMatchObject({ path: '/srv/alt', label: 'Neu' })
  })

  it('der Dienst selbst lehnt ab — damit auch die Bruecke', async () => {
    await expect(service.updateLibrary(OWNER, library('neu', {}, { type: 'local', path: '/srv/x' }))).rejects.toBeInstanceOf(SpeicherortFehler)
  })

  it('auf dem Geraet bleibt es wie bisher', async () => {
    vi.stubEnv('KS_AUTH_MODE', 'lokal')
    expect(await service.updateLibrary(OWNER, library('neu', {}, { type: 'local', path: 'C:/Archiv' }))).toBe(true)
  })
})

describe('Typ und Speicher-Verbindung', () => {
  it.each(['inbox', 'unbekannt'])('Typ %s: 400', async (type) => {
    expect((await POST(anfrage('POST', { ...library('neu'), type }))).status).toBe(400)
    expect((await PUT(anfrage('PUT', { id: LIB, type, config: {} }), params)).status).toBe(400)
  })

  it('eine Verbindung eines anderen Kontos: 403 beim Anlegen und beim Umstellen', async () => {
    expect((await POST(anfrage('POST', library('neu', {}, { type: 'onedrive', path: '', storageConnectionId: 'fremd' })))).status).toBe(403)
    expect((await PATCH(anfrage('PATCH', { storageConnectionId: 'fremd' }), params)).status).toBe(403)
    expect(h.verbindung).toHaveBeenCalledWith(OWNER, 'fremd')
    expect((await gespeichert()).map((l) => l.storageConnectionId)).toEqual([undefined])
  })

  it('eigene Verbindung: passender Typ geht, falscher Typ 400', async () => {
    h.verbindung.mockResolvedValue({ id: 'c', type: 'onedrive' })
    expect((await PATCH(anfrage('PATCH', { storageConnectionId: 'c', path: '/Neu' }), params)).status).toBe(200)
    expect((await POST(anfrage('POST', library('neu', {}, { type: 'nextcloud', path: '', storageConnectionId: 'c' })))).status).toBe(400)
  })
})
