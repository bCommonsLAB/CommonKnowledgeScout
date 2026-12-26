/** Loesch-Route der Dateiliste: Identitaet aus der Sitzung, Owner und Co-Creators, sonst nichts. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({ email: null as string | null, loesche: vi.fn(async () => ({ uebrig: [], hinweise: [] })), provider: vi.fn(async () => ({})), vorschau: vi.fn(async () => ({ weitere: [] })),
  reste: vi.fn(async () => ({ sicher: true, reste: [] })), verwaist: vi.fn(async (a: { nurVorschau: boolean }) => ({ vorschau: a.nurVorschau, sourceName: 'a.pdf' })),
}))
vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/sitzungs-email', () => ({ sitzungsPerson: async () => ({ email: h.email, isAuthenticated: h.email !== null }) }))
vi.mock('@/lib/quelle-loeschen/quelle-loeschen', () => ({ loescheQuelle: h.loesche }))
vi.mock('@/lib/quelle-loeschen/vorschau', () => ({ ermittleVorschau: h.vorschau, vorschauZuQuellen: h.vorschau }))
vi.mock('@/lib/quelle-loeschen/reste', () => ({ findeReste: h.reste }))
vi.mock('@/lib/quelle-loeschen/verwaister-twin', () => ({ loescheVerwaistenTwin: h.verwaist }))
vi.mock('@/lib/storage/server-provider', () => ({ getServerProvider: h.provider }))

import { POST } from '@/app/api/library/[libraryId]/quellen/loeschen/route'
import { GET as RESTE, POST as REST } from '@/app/api/library/[libraryId]/quellen/reste/route'
import { POST as SPUREN } from '@/app/api/library/[libraryId]/quellen/spuren/route'
import { CO, LESERIN, LIB, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const ruf = (body: unknown = { itemId: 'q1' }) =>
  POST(new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ libraryId: LIB }) })

beforeEach(async () => { vi.clearAllMocks(); await rollenAnlegen() })

describe('POST quellen/loeschen', () => {
  it.each([OWNER, CO])('%s darf loeschen', async (email) => {
    h.email = email
    expect((await ruf()).status).toBe(200)
    expect(h.loesche).toHaveBeenCalledWith(expect.objectContaining({ userEmail: email, itemId: 'q1' }))
  })
  it.each([[null, 401], [LESERIN, 403], [MODERATION, 403], ['fremd@example.org', 404]] as const)('%s: %i, nichts geloescht', async (email, status) => {
    h.email = email
    expect((await ruf()).status).toBe(status)
    expect(h.loesche).not.toHaveBeenCalled()
  })
  it('Hauptordner und fehlende Kennung: 400', async () => {
    h.email = OWNER
    for (const body of [{}, { itemId: 'root' }]) expect((await ruf(body)).status).toBe(400)
    expect(h.loesche).not.toHaveBeenCalled()
  })
  it('gibt die Auswahl weiter; eine unbekannte Art ist 400, nichts geloescht', async () => {
    h.email = OWNER
    expect((await ruf({ itemId: 'q1', mitloeschen: ['antworten'] })).status).toBe(200)
    expect(h.loesche).toHaveBeenLastCalledWith(expect.objectContaining({ mitloeschen: ['antworten'] }))
    h.loesche.mockClear()
    expect((await ruf({ itemId: 'q1', mitloeschen: ['alles'] })).status).toBe(400)
    expect(h.loesche).not.toHaveBeenCalled()
  })
})

describe('POST quellen/spuren', () => {
  const frage = (body: unknown = { itemIds: ['q1', 'q1'] }) =>
    SPUREN(new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ libraryId: LIB }) })

  it.each([[OWNER, 200], [CO, 200], [null, 401], [LESERIN, 403], [MODERATION, 403], ['fremd@example.org', 404]] as const)('%s: %i', async (email, status) => {
    h.email = email
    expect((await frage()).status).toBe(status)
    if (status === 200) expect(h.vorschau).toHaveBeenCalledWith(expect.objectContaining({ itemIds: ['q1'] }))
    else expect(h.vorschau).not.toHaveBeenCalled()
  })
  it('leere Liste und Hauptordner: 400', async () => {
    h.email = OWNER
    for (const body of [{}, { itemIds: [] }, { itemIds: ['q1', 'root'] }]) expect((await frage(body)).status).toBe(400)
  })
})

describe('quellen/reste', () => {
  const ctx = { params: Promise.resolve({ libraryId: LIB }) }
  const post = (body: unknown) => REST(new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify(body) }), ctx)

  it.each([[OWNER, 200], [CO, 200], [null, 401], [LESERIN, 403], [MODERATION, 403], ['fremd@example.org', 404]] as const)('%s: %i', async (email, status) => {
    h.email = email
    expect((await RESTE(new NextRequest('http://localhost/x'), ctx)).status).toBe(status)
    expect((await post({ sourceId: 'q1' })).status).toBe(status)
    expect([h.reste.mock.calls.length, h.verwaist.mock.calls.length]).toEqual(status === 200 ? [1, 1] : [0, 0])
  })
  it('Vorschau loescht nicht; Auswahl geht weiter; Unklares ist 400', async () => {
    h.email = OWNER
    expect(await (await post({ sourceId: 'q1', vorschau: true })).json()).toEqual({ vorschau: { weitere: [] } })
    expect(h.verwaist).toHaveBeenLastCalledWith(expect.objectContaining({ nurVorschau: true }))
    expect(h.vorschau).toHaveBeenLastCalledWith(expect.objectContaining({ sourceIds: ['q1'], namen: ['a.pdf'] }))
    await post({ sourceId: 'q1', mitloeschen: ['sterne'] })
    expect(h.verwaist).toHaveBeenLastCalledWith(expect.objectContaining({ nurVorschau: false, mitloeschen: ['sterne'] }))
    h.verwaist.mockClear()
    for (const body of [{}, { sourceId: 'root' }, { sourceId: 'q1', vorschau: 'ja' }, { sourceId: 'q1', mitloeschen: ['x'] }]) expect((await post(body)).status).toBe(400)
    expect(h.verwaist).not.toHaveBeenCalled()
  })
})
