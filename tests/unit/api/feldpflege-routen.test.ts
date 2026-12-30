/** Zusatz „Feldpflege“: wer Felder ändert, wer den Zusatz vergibt, und dass das Archiv zu bleibt. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), lese: vi.fn(), speichere: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/feldpflege/speichern', () => ({ lesePflegeFelder: h.lese, speicherePflegeFelder: h.speichere }))

import { PATCH as zusatzRoute } from '@/app/api/libraries/[id]/members/feldpflege/route'
import { GET as darfIch } from '@/app/api/libraries/[id]/me/feldpflege/route'
import { GET, PATCH } from '@/app/api/library/[libraryId]/feldpflege/route'
import { GET as twinInhalt } from '@/app/api/library/[libraryId]/shadow-twins/content/route'
import { POST as bildAdresse } from '@/app/api/library/[libraryId]/shadow-twins/resolve-binary-url/route'
import { libraryMitRecht } from '@/lib/geraete/fern-rechte'
import { istArchivGesperrt } from '@/lib/repositories/library-feldpflege'
import { getServerProvider } from '@/lib/storage/server-provider'
import { attrappe } from '../db/mongo-attrappe'
import { BEGLEITUNG, CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const PFLEGE = 'pflege@example.org'
const FREMD = 'fremd@example.org'
const params = { params: Promise.resolve({ libraryId: LIB }) }
const als = (email: string | null) => {
  h.auth.mockResolvedValue({ userId: email ? 'u' : null })
  h.currentUser.mockResolvedValue(email ? { primaryEmailAddress: { emailAddress: email }, emailAddresses: [{ emailAddress: email }] } : null)
}
const anfrage = (body?: object, query = '') => new NextRequest(`http://localhost/x${query}`, body ? { method: 'PATCH', body: JSON.stringify(body) } : undefined)
const setze = (email: string, feldpflege: unknown = true) => zusatzRoute(anfrage({ email, feldpflege }), { params: Promise.resolve({ id: LIB }) })

beforeEach(async () => {
  vi.clearAllMocks()
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  for (const m of ['log', 'warn', 'error', 'info'] as const) vi.spyOn(console, m).mockImplementation(() => undefined)
  h.lese.mockResolvedValue([])
  h.speichere.mockResolvedValue({ felder: [{ key: 'status', vorher: 'a', nachher: 'b' }] })
  await rollenAnlegen()
  await attrappe.sammlung('library_members').insertOne({ libraryId: LIB, userEmail: PFLEGE, role: 'contributor', status: 'active', feldpflege: true })
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('Felder ändern', () => {
  it.each([[OWNER, 200], [CO, 200], [PFLEGE, 200], [MITWIRKEND, 403], [MODERATION, 403], [LESERIN, 403], [FREMD, 404], [null, 401]])('%s: %s', async (wer, status) => {
    als(wer)
    expect((await GET(anfrage(undefined, '?fileId=f1'), params)).status).toBe(status)
    expect((await PATCH(anfrage({ fileId: 'f1', felder: { status: { bisher: 'a', neu: 'b' } } }), params)).status).toBe(status)
    expect(h.speichere).toHaveBeenCalledTimes(status === 200 ? 1 : 0)
  })

  it('Mitwirkende schreiben mit dem Speicher des Owners; das Protokoll nennt die Person', async () => {
    als(PFLEGE)
    await PATCH(anfrage({ fileId: 'f1', felder: { status: { bisher: 'a', neu: 'b' } } }), params)
    expect(h.speichere.mock.calls[0][3]).toBe(OWNER)
    expect(attrappe.sammlung('aktions_protokoll').docs).toEqual([expect.objectContaining({ akteur: PFLEGE, kanal: 'app', werkzeug: 'feldpflege', sourceId: 'f1' })])
  })
})

describe('Knopf in der Galerie', () => {
  const frage = async (wer: string | null) => { als(wer); const r = await darfIch(anfrage(), { params: Promise.resolve({ id: LIB }) }); return r.status === 200 ? ((await r.json()) as { darf: boolean }).darf : r.status }
  it('nur mit Recht und nur, wenn die Library pflegbare Felder hat', async () => {
    expect(await frage(OWNER)).toBe(false)
    await rollenAnlegen({}, { chat: { gallery: { facets: [{ metaKey: 'status', type: 'string', pflege: 'auswahl' }] } } })
    await attrappe.sammlung('library_members').insertOne({ libraryId: LIB, userEmail: PFLEGE, role: 'contributor', status: 'active', feldpflege: true })
    for (const wer of [OWNER, CO, PFLEGE]) expect(await frage(wer)).toBe(true)
    for (const wer of [MITWIRKEND, LESERIN, FREMD]) expect(await frage(wer)).toBe(false)
    expect(await frage(null)).toBe(401)
  })
})

describe('Zusatz vergeben', () => {
  it.each([[OWNER, 200], [CO, 403], [BEGLEITUNG, 403], [PFLEGE, 403], [FREMD, 404]])('%s: %s', async (wer, status) => {
    als(wer)
    expect((await setze(MITWIRKEND)).status).toBe(status)
    expect(await istArchivGesperrt(LIB, MITWIRKEND)).toBe(status === 200)
  })
  it('nur an Mitwirkenden, und wieder abnehmbar', async () => {
    als(OWNER)
    expect((await setze(CO)).status).toBe(400)
    expect((await setze(FREMD)).status).toBe(404)
    expect((await setze(PFLEGE, 'ja')).status).toBe(400)
    expect((await setze(PFLEGE, false)).status).toBe(200)
    expect(await istArchivGesperrt(LIB, PFLEGE)).toBe(false)
  })
})

describe('Archiv', () => {
  it('bleibt nur für Personen mit Zusatz zu', async () => {
    await expect(getServerProvider(PFLEGE, LIB)).rejects.toMatchObject({ name: 'ArchivGesperrtFehler', status: 403 })
    for (const wer of [OWNER, CO, MITWIRKEND, LESERIN]) expect(await istArchivGesperrt(LIB, wer)).toBe(false)
    expect(await libraryMitRecht('library-lesen', PFLEGE, LIB)).toBeNull()
    expect(await libraryMitRecht('library-lesen', MITWIRKEND, LIB)).not.toBeNull()
    als(PFLEGE)
    expect((await twinInhalt(anfrage(undefined, '?sourceId=f1&kind=transcript&targetLanguage=de'), params)).status).toBe(403)
  })
  it('Galeriebilder: nur aus dem Twin-Bestand, ohne Suche im Speicher', async () => {
    als(PFLEGE)
    const suche = (fragmentName: string) => bildAdresse(new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify({ sourceId: 'f1', sourceName: 'S.md', parentId: 'p', fragmentName }) }), params)
    expect((await suche('gibt-es-nicht.png')).status).toBe(404)
    expect((await suche('_S.pdf/img-0.jpeg')).status).toBe(404)
  })
})
