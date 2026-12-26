// @vitest-environment node
/**
 * `/api/storage/streaming-url`: Der Zugang zur Library wird geprueft, bevor
 * etwas nachgeschlagen oder weitergeleitet wird. Rechte und Besucher-Passwort
 * laufen echt gegen die Mongo-Attrappe.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), suche: vi.fn(), quelle: vi.fn(), provider: vi.fn(), cookies: new Map<string, string>() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (h.cookies.has(name) ? { value: h.cookies.get(name) } : undefined) }),
}))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({
  findBinaryFragmentInLibraryByLookupName: h.suche, getShadowTwinBinaryFragments: h.quelle,
}))
vi.mock('@/lib/storage/server-provider', () => ({ getServerProvider: h.provider }))

import { GET } from '@/app/api/storage/streaming-url/route'
import { erzeugePasswortHash, erzeugeZugang, zugangsCookieName } from '@/lib/besucher-passwort/passwort-hash'
import { invalidateLibraryContextCache } from '@/lib/chat/loader'
import { CO, LESERIN, LIB, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const FREMD = 'fremd@example.org'
const BILD = 'https://medien.example.org/bild.png'
const id = (pfad: string) => Buffer.from(pfad).toString('base64')
const rufe = (email: string | null, rest: Record<string, string> = {}, libraryId = LIB) => {
  h.auth.mockResolvedValue({ userId: email ? 'u' : null })
  h.currentUser.mockResolvedValue(email ? { emailAddresses: [{ emailAddress: email }] } : null)
  const query = new URLSearchParams({ libraryId, fileId: id('Ordner/bild.png'), ...rest })
  return GET(new NextRequest(`http://localhost/api/storage/streaming-url?${query}`))
}
const nichtsGeschehen = () => { for (const f of [h.suche, h.quelle, h.provider]) expect(f).not.toHaveBeenCalled() }
const ANFRAGEN: Array<[string, Record<string, string>]> = [
  ['Bild ueber den Namen', {}],
  ['Bild einer Quelle', { sourceId: 'q-1' }],
  ['andere Datei', { fileId: id('Ordner/ton.mp3') }],
]

beforeEach(async () => {
  vi.clearAllMocks()
  h.cookies.clear()
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  for (const m of ['log', 'warn', 'error', 'info'] as const) vi.spyOn(console, m).mockImplementation(() => undefined)
  h.suche.mockResolvedValue({ name: 'bild.png', url: BILD })
  h.quelle.mockResolvedValue([{ name: 'bild.png', url: BILD }])
  h.provider.mockResolvedValue({ name: 'P', getStreamingUrl: async () => '/api/storage/filesystem?x=1' })
  invalidateLibraryContextCache(LIB)
  await rollenAnlegen()
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe.each(ANFRAGEN)('%s', (_name, rest) => {
  it('ohne Zugang: 404 ohne Adresse, nichts nachgeschlagen', async () => {
    const antwort = await rufe(FREMD, rest)
    expect(antwort.status).toBe(404)
    expect(antwort.headers.get('location')).toBeNull()
    nichtsGeschehen()
  })

  it('ohne Anmeldung: 401, nichts nachgeschlagen', async () => {
    expect((await rufe(null, rest)).status).toBe(401)
    nichtsGeschehen()
  })

  it.each([OWNER, CO, LESERIN])('%s wird weitergeleitet', async (email) => {
    const antwort = await rufe(email, rest)
    expect(antwort.status).toBe(302)
    expect(antwort.headers.get('location')).toBe(rest.fileId ? 'http://localhost/api/storage/filesystem?x=1' : BILD)
  })
})

it('eine unbekannte Library sieht aus wie eine ohne Zugang', async () => {
  const [fremd, unbekannt] = [await rufe(FREMD), await rufe(FREMD, {}, 'gibt-es-nicht')]
  expect(unbekannt.status).toBe(fremd.status)
  expect(await unbekannt.json()).toEqual(await fremd.json())
})

describe('oeffentliche Library', () => {
  const anlegen = (mehr: Record<string, unknown> = {}) => rollenAnlegen({}, { publicPublishing: { slugName: 'raum', isPublic: true, ...mehr } })

  it('angemeldete Besucher sehen Bilder weiter', async () => {
    await anlegen()
    expect((await rufe(FREMD)).headers.get('location')).toBe(BILD)
  })

  it('mit Besucher-Passwort: erst nach dem Passwort, Mitglieder immer', async () => {
    const passwordHash = await erzeugePasswortHash('geheim-genug-123')
    await anlegen({ passwordProtected: true, passwordHash })
    expect((await rufe(FREMD)).status).toBe(404)
    nichtsGeschehen()
    expect((await rufe(LESERIN)).status).toBe(302)
    h.cookies.set(zugangsCookieName(LIB), erzeugeZugang(LIB, passwordHash))
    expect((await rufe(FREMD)).headers.get('location')).toBe(BILD)
  })
})
