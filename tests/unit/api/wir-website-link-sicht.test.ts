/**
 * Welle BR8: Website eines Wir-Raums ueber den Link (Owner-Entscheid 21.12.2026).
 * Server-seitig erzwungen — Rechte echt gegen die Mongo-Attrappe:
 * - Schalter aus: Fremde sehen nichts (wie bisher).
 * - Schalter an: Fremde sehen Seite und Website-Docs, aber keine Galerie-Docs,
 *   keine anderen Dokumente, keinen Chat-Kontext, keine Geheimnisse.
 * - Leserin: Explore und Fragen (Chat-Kontext) ja.
 * - Oeffentliche Library: unveraendert.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), getByFileIds: vi.fn(), findDocs: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/repositories/vector-repo', () => ({
  getByFileIds: h.getByFileIds,
  findDocs: h.findDocs,
  findDocsGrouped: vi.fn(),
  distinctViewTypes: vi.fn(async () => ['website', 'session']),
}))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: () => ({ art: 'attrappe' }) }))

import { loadLibraryChatContext } from '@/lib/chat/loader'
import { GET as docMeta } from '@/app/api/chat/[libraryId]/doc-meta/route'
import { GET as docs } from '@/app/api/chat/[libraryId]/docs/route'
import { GET as oeffentlich } from '@/app/api/public/libraries/[slug]/route'
import { GET as exploreBySlug } from '@/app/api/library/explore-by-slug/[slug]/route'
import { LESERIN, LIB, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const FREMD = 'fremd@example.org'
const CHAT = { embeddings: { dimensions: 1024 }, vectorStore: { collectionName: 'doc_meta_lib_a' } }
const WIR = (siteLinkVisible: boolean) => ({
  publicPublishing: { isPublic: false, siteEnabled: true, siteLinkVisible, slugName: 'wir-raum', publicName: 'Wir-Raum' },
  chat: CHAT,
})
const params = { params: Promise.resolve({ libraryId: LIB }) }

function anonym(): void {
  h.auth.mockResolvedValue({ userId: null })
  h.currentUser.mockResolvedValue(null)
}
function anmelden(email: string): void {
  h.auth.mockResolvedValue({ userId: 'user-1' })
  h.currentUser.mockResolvedValue({ emailAddresses: [{ emailAddress: email }] })
}
function dokument(detailViewType: string): void {
  h.getByFileIds.mockResolvedValue(new Map([[
    'datei-1',
    { fileId: 'datei-1', fileName: 'a.md', docMetaJson: { detailViewType, publication: { status: 'published' }, testimonialWriteKey: 'geheim' } },
  ]]))
}
const docMetaHolen = async () => docMeta(new NextRequest(`http://localhost/api/chat/${LIB}/doc-meta?fileId=datei-1`), params)
const docsHolen = async (query: string) => docs(new NextRequest(`http://localhost/api/chat/${LIB}/docs?${query}`), params)
const slugHolen = async (route: typeof oeffentlich) =>
  route(new NextRequest('http://localhost/api/public/libraries/wir-raum'), { params: Promise.resolve({ slug: 'wir-raum' }) })

beforeEach(() => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.clearAllMocks()
  h.findDocs.mockResolvedValue({ items: [{ fileId: 'datei-1' }], total: 1 })
})

describe('Schalter aus (Vorgabe): wie bisher', () => {
  beforeEach(async () => { await rollenAnlegen({}, WIR(false)) })

  it('anonym: keine Library, kein Dokument, keine Seiten', async () => {
    anonym()
    expect((await slugHolen(oeffentlich)).status).toBe(404)
    dokument('website')
    expect((await docMetaHolen()).status).toBe(404)
    expect((await docsHolen('detailViewType=website')).status).toBe(404)
  })
})

describe('Schalter an: Link-Sicht fuer Fremde', () => {
  beforeEach(async () => { await rollenAnlegen({}, WIR(true)) })

  it('oeffentliche Route liefert nurWebsite, ohne Chat-Konfig', async () => {
    anonym()
    const antwort = await slugHolen(oeffentlich)
    expect(antwort.status).toBe(200)
    const { library } = await antwort.json()
    expect(library).toMatchObject({ id: LIB, nurWebsite: true, isPublic: false, siteEnabled: true, carpetEnabled: false })
    expect(library).not.toHaveProperty('chat')
  })

  it('anonym: Website-Seite ja, ohne Geheimnis', async () => {
    anonym()
    dokument('website')
    const json = await (await docMetaHolen()).json()
    expect(json.exists).toBe(true)
    expect(json.docMetaJson).not.toHaveProperty('testimonialWriteKey')
  })

  it('anonym: jedes andere Dokument gilt als nicht vorhanden', async () => {
    anonym()
    dokument('session')
    expect(await (await docMetaHolen()).json()).toEqual({ exists: false })
  })

  it('anonym: Docs nur mit detailViewType=website, streng gefiltert', async () => {
    anonym()
    expect((await docsHolen('detailViewType=website&limit=50')).status).toBe(200)
    expect(JSON.stringify(h.findDocs.mock.calls[0][1])).toContain('docMetaJson.detailViewType')
    for (const query of ['', 'excludeDetailViewType=website', 'detailViewType=session', 'tags=x']) {
      expect((await docsHolen(query)).status).toBe(403)
    }
  })

  it('angemeldet ohne Teilnahme: dieselbe Link-Sicht', async () => {
    anmelden(FREMD)
    dokument('session')
    expect(await (await docMetaHolen()).json()).toEqual({ exists: false })
    expect((await docsHolen('')).status).toBe(403)
    expect((await slugHolen(exploreBySlug)).status).toBe(403)
  })

  it('Chat und Fragen: kein Kontext fuer Anonyme und Fremde', async () => {
    expect(await loadLibraryChatContext('', LIB)).toBeNull()
    expect(await loadLibraryChatContext(FREMD, LIB)).toBeNull()
  })

  it('Leserin: Explore als Mitglied und Fragen (Chat-Kontext)', async () => {
    anmelden(LESERIN)
    const antwort = await slugHolen(exploreBySlug)
    expect(antwort.status).toBe(200)
    expect((await antwort.json()).library.exploreContext).toBe('member')
    expect(await loadLibraryChatContext(LESERIN, LIB)).not.toBeNull()
    dokument('session')
    expect((await (await docMetaHolen()).json()).exists).toBe(true)
  })

  it('Owner: Geheimnis bleibt sichtbar', async () => {
    anmelden(OWNER)
    dokument('website')
    expect((await (await docMetaHolen()).json()).docMetaJson).toHaveProperty('testimonialWriteKey', 'geheim')
  })
})

describe('oeffentliche Library: unveraendert', () => {
  beforeEach(async () => {
    await rollenAnlegen({}, { publicPublishing: { isPublic: true, siteEnabled: true, slugName: 'wir-raum', publicName: 'Wir-Raum', description: 'Eine oeffentliche Library' }, chat: CHAT })
  })

  it('anonym: Galerie-Docs ohne Typ und andere Dokumente lesbar, kein nurWebsite', async () => {
    anonym()
    expect((await docsHolen('')).status).toBe(200)
    dokument('session')
    expect((await (await docMetaHolen()).json()).exists).toBe(true)
    const { library } = await (await slugHolen(oeffentlich)).json()
    expect(library).not.toHaveProperty('nurWebsite')
  })
})
