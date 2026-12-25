// @vitest-environment node
/**
 * Identitaet kommt nur aus der Sitzung: `/api/libraries` und
 * `/api/storage/filesystem` werten keinen E-Mail-Parameter aus. Rechte laufen
 * echt gegen die Mongo-Attrappe, Dateien in einem Temp-Ordner. Die
 * Anmelde-Schicht ist echt, nur Clerk selbst ist gemockt — so laesst sich
 * auch der Modus `lokal` (Desktop) pruefen.
 */
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn() }))
vi.mock('@clerk/nextjs/server', () => ({
  auth: h.auth, currentUser: h.currentUser, getAuth: vi.fn(), clerkClient: vi.fn(),
  clerkMiddleware: vi.fn(), createRouteMatcher: vi.fn(),
}))
vi.mock('@/lib/library/library-datei-nachziehen', () => ({ libraryDateiNachSpeichern: vi.fn(async () => ({ geschrieben: false })) }))

import * as libraries from '@/app/api/libraries/route'
import * as dateien from '@/app/api/storage/filesystem/route'
import { LOCAL_OWNER_EMAIL } from '@/lib/auth/local-owner'
import { LibraryService } from '@/lib/services/library-service'
import { library } from '../repositories/libraries-fixtures'
import { LIB, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const FREMD = 'fremd@example.org'
const DATEI = Buffer.from('notiz.md').toString('base64')
let ordner: string

const niemand = () => { h.auth.mockResolvedValue({ userId: null }); h.currentUser.mockResolvedValue(null) }
const anmelden = (email: string) => {
  h.auth.mockResolvedValue({ userId: 'user-1' })
  h.currentUser.mockResolvedValue({ emailAddresses: [{ emailAddress: email }], primaryEmailAddress: { emailAddress: email } })
}
const alsOwner = `email=${encodeURIComponent(OWNER)}`
const datei = (method: string, rest: string, body?: unknown) =>
  new NextRequest(`http://localhost/api/storage/filesystem?libraryId=${LIB}&${alsOwner}&${rest}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) })
const libs = (method: string, rest = '', body?: unknown) =>
  new NextRequest(`http://localhost/api/libraries?${alsOwner}${rest}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) })

/** Alle vier Methoden der Datei-Route, jeweils mit fremdem E-Mail-Parameter. */
const alleDateiAufrufe = async () => [
  await dateien.GET(datei('GET', 'action=list&fileId=root')),
  await dateien.POST(datei('POST', 'action=createFolder&fileId=root', { name: 'neu' })),
  await dateien.PATCH(datei('PATCH', `action=rename&fileId=${DATEI}`, { name: 'anders.md' })),
  await dateien.DELETE(datei('DELETE', `fileId=${DATEI}`)),
]
const unveraendert = async () => {
  expect(await readFile(path.join(ordner, 'notiz.md'), 'utf8')).toBe('Inhalt')
  await expect(stat(path.join(ordner, 'neu'))).rejects.toThrow()
}

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.stubEnv('KS_AUTH_MODE', 'clerk')
  for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => {})
  ordner = await mkdtemp(path.join(os.tmpdir(), 'ks-identitaet-'))
  await writeFile(path.join(ordner, 'notiz.md'), 'Inhalt')
  await rollenAnlegen({ type: 'local', path: ordner })
})
afterEach(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await rm(ordner, { recursive: true, force: true })
})

describe('/api/storage/filesystem', () => {
  it('ohne Sitzung: jede Methode antwortet 401, nichts geschieht', async () => {
    niemand()
    expect((await alleDateiAufrufe()).map((r) => r.status)).toEqual([401, 401, 401, 401])
    await unveraendert()
  })

  it('eine angegebene fremde E-Mail ist wirkungslos', async () => {
    anmelden(FREMD)
    expect((await alleDateiAufrufe()).map((r) => r.status)).toEqual([404, 404, 404, 404])
    await unveraendert()
  })

  it('der Owner arbeitet mit der eigenen Sitzung wie bisher', async () => {
    anmelden(OWNER)
    expect((await alleDateiAufrufe()).map((r) => r.status)).toEqual([200, 200, 200, 500])
    // DELETE lief nach dem Umbenennen ins Leere; der neue Name laesst sich loeschen.
    const neu = Buffer.from('anders.md').toString('base64')
    expect((await dateien.DELETE(datei('DELETE', `fileId=${neu}`))).status).toBe(200)
  })
})

describe('/api/libraries', () => {
  it('ohne Sitzung: 401 bei GET, POST und DELETE', async () => {
    niemand()
    expect((await libraries.GET()).status).toBe(401)
    expect((await libraries.POST(libs('POST', '', library('lib-neu')))).status).toBe(401)
    expect((await libraries.DELETE(libs('DELETE', `&libraryId=${LIB}`))).status).toBe(401)
  })

  it('eine fremde E-Mail zeigt, aendert und loescht nichts beim Owner', async () => {
    anmelden(FREMD)
    expect(await (await libraries.GET()).json()).toEqual([])
    expect((await libraries.POST(libs('POST', '', library(LIB, {}, { label: 'Anders' })))).status).toBe(403)
    expect((await libraries.DELETE(libs('DELETE', `&libraryId=${LIB}`))).status).toBe(404)
    const beimOwner = await LibraryService.getInstance().getUserLibraries(OWNER)
    expect(beimOwner.map((l) => l.id)).toEqual([LIB])
    expect(beimOwner[0].label).not.toBe('Anders')
  })

  it('der Owner sieht seine Libraries, auch mit abweichend geschriebener Adresse', async () => {
    anmelden(OWNER.toUpperCase())
    const liste = (await (await libraries.GET()).json()) as Array<{ id: string; accessRole: string }>
    expect(liste).toMatchObject([{ id: LIB, accessRole: 'owner' }])
  })
})

describe('Modus lokal (Desktop): der feste Besitzer arbeitet ohne Clerk', () => {
  it('sieht seine Library und deren Dateien, der Parameter aendert nichts', async () => {
    vi.stubEnv('KS_AUTH_MODE', 'lokal')
    niemand()
    await LibraryService.getInstance().updateUserLibraries(LOCAL_OWNER_EMAIL, [library('lib-lokal', {}, { type: 'local', path: ordner })], 'Lokal')
    const liste = (await (await libraries.GET()).json()) as Array<{ id: string }>
    expect(liste.map((l) => l.id)).toContain('lib-lokal')
    const antwort = await dateien.GET(new NextRequest('http://localhost/api/storage/filesystem?action=list&fileId=root&libraryId=lib-lokal'))
    expect(((await antwort.json()) as Array<{ metadata: { name: string } }>).map((i) => i.metadata.name)).toEqual(['notiz.md'])
    expect((await dateien.GET(datei('GET', 'action=list&fileId=root'))).status).toBe(404)
    expect(h.auth).not.toHaveBeenCalled()
  })
})
