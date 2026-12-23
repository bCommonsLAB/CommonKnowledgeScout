/**
 * Besucher-Passwort von Ende zu Ende gegen die Mongo-Attrappe: Formular-Route,
 * Zugang, oeffentliche Routen und der Chat-Loader als gemeinsame Lesestelle.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({ email: null as string | null, cookies: new Map<string, string>() }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (n: string) => (h.cookies.has(n) ? { name: n, value: h.cookies.get(n) } : undefined) }),
}))
vi.mock('@/lib/auth/server', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('@/lib/auth/capabilities').catch(() => ({}))),
  auth: async () => ({ userId: h.email ? 'u' : null }),
  currentUser: async () => (h.email ? { emailAddresses: [{ emailAddress: h.email }] } : null),
}))
vi.mock('@/lib/library/library-datei-nachziehen', () => ({ libraryDateiNachSpeichern: vi.fn(async () => ({ geschrieben: false })) }))

import { PUT } from '@/app/api/libraries/[id]/public/route'
import { GET as details } from '@/app/api/public/libraries/[slug]/route'
import { GET as liste } from '@/app/api/public/libraries/route'
import { POST as kontakt } from '@/app/api/public/libraries/[slug]/contact/route'
import { POST as zugang } from '@/app/api/public/libraries/[slug]/zugang/route'
import { versucheZuruecksetzen } from '@/lib/besucher-passwort/versuche'
import { invalidateLibraryContextCache, loadLibraryChatContext } from '@/lib/chat/loader'
import { stripLibraryConfigSecrets } from '@/lib/library/config-export'
import { LibraryService } from '@/lib/services/library-service'
import { BEGLEITUNG, CO, LESERIN, LIB, OWNER, rollenAnlegen } from '../api/rollen-routen.fixtures'

const PUB = { isPublic: true, slugName: 'lib-a', publicName: 'Lib A', description: 'Eine Beschreibung der Library', showOnHomepage: false }
const PW = 'sommerwiese'
const slugP = { params: Promise.resolve({ slug: 'lib-a' }) }
const req = (body?: unknown, ip = '1.1.1.1') => new NextRequest('http://localhost/x', {
  ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }), headers: { 'x-forwarded-for': ip },
})

async function speichern(body: Record<string, unknown>, email = OWNER) {
  h.email = email
  const res = await PUT(req({ ...PUB, ...body }), { params: Promise.resolve({ id: LIB }) })
  h.email = null
  return res
}
async function gespeichert() {
  return (await LibraryService.getInstance().getUserLibraries(OWNER)).find((l) => l.id === LIB)?.config?.publicPublishing
}
/** Passwort eingeben; das Cookie der Antwort gilt danach fuer den „Browser" des Tests. */
async function eingeben(password: string, ip?: string) {
  const res = await zugang(req({ password }, ip), slugP)
  const [, name, wert] = /^([^=]+)=([^;]+)/.exec(res.headers.get('set-cookie') ?? '') ?? []
  if (name) h.cookies.set(name, wert)
  return res
}

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  h.email = null
  h.cookies.clear()
  versucheZuruecksetzen()
  invalidateLibraryContextCache(LIB)
  await rollenAnlegen({}, { publicPublishing: PUB, chat: { vectorStore: { collectionName: 'c' } } })
})

describe('Formular-Route', () => {
  it('speichert nur den Pruefwert; ohne neue Eingabe bleibt er', async () => {
    expect((await speichern({ passwordProtected: true, password: PW })).status).toBe(200)
    const erst = await gespeichert()
    expect(erst?.passwordHash).toMatch(/^scrypt1\$/)
    expect(JSON.stringify(erst)).not.toContain(PW)
    expect((await speichern({ passwordProtected: true })).status).toBe(200)
    expect((await gespeichert())?.passwordHash).toBe(erst?.passwordHash)
  })
  it('Schutz ohne Passwort, zu kurzes Passwort, Passwort ohne Schutz: 400', async () => {
    expect((await speichern({ passwordProtected: true })).status).toBe(400)
    expect((await speichern({ passwordProtected: true, password: 'kurz' })).status).toBe(400)
    expect((await speichern({ password: PW })).status).toBe(400)
    expect((await gespeichert())?.passwordProtected).toBeUndefined()
  })
  it('schliesst Startseite und Freigabe aus — auch fuer Formulare, die das Feld nicht kennen', async () => {
    expect((await speichern({ passwordProtected: true, password: PW, showOnHomepage: true })).status).toBe(400)
    expect((await speichern({ passwordProtected: true, password: PW, requiresAuth: true })).status).toBe(400)
    await speichern({ passwordProtected: true, password: PW })
    expect((await speichern({ showOnHomepage: true })).status).toBe(400)
    expect((await gespeichert())?.passwordProtected).toBe(true)
  })
  it('Ausschalten loescht den Pruefwert, danach darf sie auf die Startseite', async () => {
    await speichern({ passwordProtected: true, password: PW })
    expect((await speichern({ passwordProtected: false, showOnHomepage: true })).status).toBe(200)
    expect((await gespeichert())?.passwordHash).toBeFalsy()
  })
  it('eine geschuetzte Library laesst sich zurueckziehen', async () => {
    await speichern({ passwordProtected: true, password: PW })
    expect((await speichern({ passwordProtected: true, isPublic: false })).status).toBe(200)
  })
  it('die Prozessbegleitung setzt kein Passwort', async () => {
    expect((await speichern({ passwordProtected: true, password: PW }, BEGLEITUNG)).status).toBe(403)
  })
})

describe('Besucher', () => {
  beforeEach(async () => { await speichern({ passwordProtected: true, password: PW }) })

  it('ohne Passwort: nur Name und Farben, kein Inhalt, kein Kontakt, nicht gelistet', async () => {
    const { library } = await (await details(req(), slugP)).json()
    expect(library).toMatchObject({ id: LIB, passwordRequired: true })
    expect(library).not.toHaveProperty('chat')
    expect(library).not.toHaveProperty('description')
    expect(await loadLibraryChatContext('', LIB)).toBeNull()
    expect(await loadLibraryChatContext('', 'lib-a')).toBeNull()
    expect(await loadLibraryChatContext('fremd@example.org', LIB)).toBeNull()
    expect((await kontakt(req({ fileId: 'f1', name: 'Test', email: 'test@example.org', subject: 'Frage', message: 'Eine Frage zur Seite', privacyAccepted: true }), slugP)).status).toBe(403)
    expect(JSON.stringify(await (await liste(req())).json())).not.toContain(LIB)
  })
  it('mit Passwort offen; der Cache oeffnet sie nicht fuer andere', async () => {
    const res = await eingeben(PW)
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toMatch(/HttpOnly/i)
    expect(await loadLibraryChatContext('', LIB)).not.toBeNull()
    const antwort = await (await details(req(), slugP)).json()
    expect(antwort.library.passwordRequired).toBeUndefined()
    expect(JSON.stringify(antwort)).not.toContain('scrypt1')
    h.cookies.clear()
    expect(await loadLibraryChatContext('', LIB)).toBeNull()
  })
  it('ein neues Passwort sperrt alte Zugaenge sofort', async () => {
    await eingeben(PW)
    expect(await loadLibraryChatContext('', LIB)).not.toBeNull()
    await speichern({ passwordProtected: true, password: 'herbstwald' })
    expect(await loadLibraryChatContext('', LIB)).toBeNull()
  })
  it('falsches Passwort 401 ohne Cookie, nach acht Versuchen 429 auch fuer das richtige', async () => {
    for (let i = 0; i < 8; i++) expect((await eingeben('falschfalsch')).status).toBe(401)
    expect(h.cookies.size).toBe(0)
    const res = await eingeben(PW)
    expect(res.status).toBe(429)
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0)
    expect((await eingeben(PW, '2.2.2.2')).status).toBe(200)
  })
  it.each([OWNER, CO, LESERIN])('%s braucht kein Passwort', async (email) => {
    expect(await loadLibraryChatContext(email, LIB)).not.toBeNull()
  })
})

describe('Der Pruefwert verlaesst den Server nicht', () => {
  it('fehlt in Client-Antwort und library.json; der Schutz selbst wandert mit', async () => {
    await speichern({ passwordProtected: true, password: PW })
    const libs = await LibraryService.getInstance().getUserLibraries(OWNER)
    const client = LibraryService.getInstance().toClientLibraries(libs)
    expect(JSON.stringify(client)).not.toContain('scrypt1')
    expect(client[0].config?.publicPublishing).toMatchObject({ passwordProtected: true, passwordSet: true })
    const datei = stripLibraryConfigSecrets(libs[0].config ?? {})
    expect(datei.publicPublishing?.passwordProtected).toBe(true)
    expect(datei.publicPublishing?.passwordHash).toBeUndefined()
  })
  it('Schutz ohne Pruefwert (aus der Datei aufgebaut) ist zu, nicht offen', async () => {
    await rollenAnlegen({}, { publicPublishing: { ...PUB, passwordProtected: true } })
    invalidateLibraryContextCache(LIB)
    expect((await eingeben(PW)).status).toBe(409)
    expect(await loadLibraryChatContext('', LIB)).toBeNull()
  })
  it('Speichern aus Client-Daten verliert den Pruefwert nicht', async () => {
    await speichern({ passwordProtected: true, password: PW })
    const vorher = (await gespeichert())?.passwordHash
    const [client] = LibraryService.getInstance().toClientLibraries(await LibraryService.getInstance().getUserLibraries(OWNER))
    await LibraryService.getInstance().updateLibrary(OWNER, client as never)
    expect((await gespeichert())?.passwordHash).toBe(vorher)
  })
})
