/**
 * BR8, Owner-Entscheid 22.12.2026: Zugriff anfragen aus der Link-Sicht (Punkt 6)
 * und keine Link-Sicht unter eigener Domain (Punkt 8). Rechte echt gegen die
 * Mongo-Attrappe; nur Mails und der 10-Sekunden-Cache sind ersetzt.
 * - Angemeldete Fremde: `access-check` ohne Zugang, `access-request` legt eine
 *   Anfrage an, danach steht sie auf `pending` (Knopf „Anfrage gestellt").
 * - Leserin: hat Zugang, keine Anfrage noetig.
 * - Schalter aus: die Library ist fuer die Anfrage-Routen nicht vorhanden.
 * - Gemappte Domain: weder Seiten noch Anfrage; Hauptplattform unveraendert.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), getByFileIds: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/services/mailjet-service', () => ({
  MailjetService: { sendAccessRequestConfirmation: vi.fn(), sendAccessRequestNotificationToAdmin: vi.fn() },
}))
vi.mock('@/lib/library-access/access-check-cache', () => ({ getCachedResult: () => null, setCachedResult: () => {}, invalidateAccessCheckCache: () => {} }))
vi.mock('@/lib/repositories/vector-repo', () => ({
  getByFileIds: h.getByFileIds,
  findDocs: vi.fn(),
  findDocsGrouped: vi.fn(),
  distinctViewTypes: vi.fn(async () => ['website']),
}))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: () => ({ art: 'attrappe' }) }))

import { GET as accessCheck } from '@/app/api/libraries/[id]/access-check/route'
import { POST as accessRequest } from '@/app/api/libraries/[id]/access-request/route'
import { GET as oeffentlich } from '@/app/api/public/libraries/[slug]/route'
import { GET as docMeta } from '@/app/api/chat/[libraryId]/doc-meta/route'
import { LESERIN, LIB, rollenAnlegen } from './rollen-routen.fixtures'

const FREMD = 'fremd@example.org'
const DOMAIN = 'wir.example.org'
const WIR = (siteLinkVisible: boolean) => ({
  publicPublishing: { isPublic: false, siteEnabled: true, siteLinkVisible, slugName: 'wir-raum', publicName: 'Wir-Raum' },
  chat: { embeddings: { dimensions: 1024 }, vectorStore: { collectionName: 'doc_meta_lib_a' } },
})
const idParams = { params: Promise.resolve({ id: LIB }) }

function anmelden(email: string | null): void {
  h.auth.mockResolvedValue({ userId: email ? 'user-1' : null })
  h.currentUser.mockResolvedValue(email ? { emailAddresses: [{ emailAddress: email }], firstName: 'Gast' } : null)
}
const anfrage = (pfad: string, host = 'localhost', method = 'GET') =>
  new NextRequest(`http://${host}${pfad}`, { method, headers: { host } })
const pruefen = async (host?: string) => accessCheck(anfrage(`/api/libraries/${LIB}/access-check`, host), idParams)
const anfragen = async (host?: string) =>
  accessRequest(anfrage(`/api/libraries/${LIB}/access-request`, host, 'POST'), idParams)

beforeEach(() => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.stubEnv('PUBLIC_DOMAIN_LIBRARY_MAP', JSON.stringify({ [DOMAIN]: 'wir-raum' }))
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.clearAllMocks()
})

describe('Punkt 6: Zugriff anfragen aus der Link-Sicht', () => {
  beforeEach(async () => { await rollenAnlegen({}, WIR(true)) })

  it('angemeldet fremd: kein Zugang, Anfrage legt pending an, zweite wird abgelehnt', async () => {
    anmelden(FREMD)
    const vorher = await (await pruefen()).json()
    expect(vorher).toMatchObject({ hasAccess: false })
    expect(vorher.status).toBeUndefined()

    const erste = await anfragen()
    expect(erste.status).toBe(200)
    expect(await (await pruefen()).json()).toMatchObject({ hasAccess: false, status: 'pending' })
    expect((await anfragen()).status).toBe(400)
  })

  it('anonym: Anmeldung verlangt, keine Anfrage moeglich', async () => {
    anmelden(null)
    expect(await (await pruefen()).json()).toMatchObject({ hasAccess: false, requiresAuth: true })
    expect((await anfragen()).status).toBe(401)
  })

  it('Leserin: hat Zugang, braucht keine Anfrage', async () => {
    anmelden(LESERIN)
    expect(await (await pruefen()).json()).toMatchObject({ hasAccess: true })
    expect((await anfragen()).status).toBe(400)
  })
})

describe('Punkt 6: Schalter aus — die Library gibt es fuer Fremde nicht', () => {
  beforeEach(async () => { await rollenAnlegen({}, WIR(false)) })

  it('weder Pruefung noch Anfrage', async () => {
    anmelden(FREMD)
    expect((await pruefen()).status).toBe(404)
    expect((await anfragen()).status).toBe(404)
  })
})

describe('Punkt 8: keine Link-Sicht unter eigener Domain', () => {
  beforeEach(async () => { await rollenAnlegen({}, WIR(true)) })

  it('gemappte Domain: keine Library, keine Seite, keine Anfrage — laut geloggt', async () => {
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => {})
    anmelden(null)
    const slug = await oeffentlich(anfrage('/api/public/libraries/wir-raum', DOMAIN), {
      params: Promise.resolve({ slug: 'wir-raum' }),
    })
    expect(slug.status).toBe(404)

    h.getByFileIds.mockResolvedValue(new Map([[
      'datei-1', { fileId: 'datei-1', fileName: 'a.md', docMetaJson: { detailViewType: 'website' } },
    ]]))
    const meta = await docMeta(anfrage(`/api/chat/${LIB}/doc-meta?fileId=datei-1`, DOMAIN), { params: Promise.resolve({ libraryId: LIB }) })
    expect(meta.status).toBe(404)

    anmelden(FREMD)
    expect((await pruefen(DOMAIN)).status).toBe(404)
    expect((await anfragen(DOMAIN)).status).toBe(404)
    expect(fehler.mock.calls.some((c) => String(c[0]).includes('[link-sicht]'))).toBe(true)
  })

  it('Hauptplattform: dieselbe Library bleibt ueber den Link sichtbar', async () => {
    anmelden(null)
    const slug = await oeffentlich(anfrage('/api/public/libraries/wir-raum'), { params: Promise.resolve({ slug: 'wir-raum' }) })
    expect(slug.status).toBe(200)
    expect((await slug.json()).library).toMatchObject({ nurWebsite: true })
  })
})
