/**
 * Welle BR4: Routen unter /api/library/[libraryId]/website-seite/*.
 * Anmeldung, Rechte, Library, Provider, Ablauf und Protokoll sind gemockt;
 * geprueft werden 401, 403 (Leserin), 400, 422 (abgebrochen), 200 und dass das
 * Protokoll mit kanal 'app' schreibt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({
  userId: vi.fn(), darf: vi.fn(), pruefe: vi.fn(), veroeffentliche: vi.fn(), protokolliere: vi.fn(),
}))
vi.mock('@/lib/auth/server', () => ({
  auth: async () => ({ userId: h.userId() }),
  currentUser: async () => ({ emailAddresses: [{ emailAddress: 'co@example.com' }] }),
}))
vi.mock('@/lib/auth/user-email', () => ({ getPreferredUserEmail: () => 'co@example.com' }))
vi.mock('@/lib/repositories/library-members-repo', () => ({ isCoCreatorOrOwner: h.darf }))
vi.mock('@/lib/services/library-service', () => ({
  LibraryService: { getInstance: () => ({ getLibrary: async () => ({ id: 'lib-1', config: {} }) }) },
}))
vi.mock('@/lib/storage/server-provider', () => ({ getServerProvider: async () => ({}) }))
vi.mock('@/lib/website-seite/seite-pruefen', () => ({ pruefeSeite: h.pruefe }))
vi.mock('@/lib/website-seite/seite-veroeffentlichen', () => ({ veroeffentlicheSeite: h.veroeffentliche }))
vi.mock('@/lib/repositories/aktions-protokoll-repo', () => ({ MAX_BEGRUENDUNG: 500, protokolliereAktion: h.protokolliere }))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }))

const ctx = { params: Promise.resolve({ libraryId: 'lib-1' }) }
function req(body?: Record<string, unknown>) {
  return new Request('http://localhost/x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }) as unknown as NextRequest
}

beforeEach(() => {
  h.userId.mockReset().mockReturnValue('user-1')
  h.darf.mockReset().mockResolvedValue(true)
  h.pruefe.mockReset().mockResolvedValue({ quelle: 'start.md', fehler: [], warnungen: [], bilder: [], veroeffentlichbar: true })
  h.veroeffentliche.mockReset()
  h.protokolliere.mockReset().mockResolvedValue(undefined)
})

describe('GET rechte', () => {
  it('Co-Creator: darf true; Leserin: darf false (200, kein Fehler)', async () => {
    const { GET } = await import('@/app/api/library/[libraryId]/website-seite/rechte/route')
    expect(await (await GET(req(), ctx)).json()).toEqual({ darf: true })
    h.darf.mockResolvedValue(false)
    expect(await (await GET(req(), ctx)).json()).toEqual({ darf: false })
  })
  it('ohne Anmeldung: 401', async () => {
    h.userId.mockReturnValue(null)
    const { GET } = await import('@/app/api/library/[libraryId]/website-seite/rechte/route')
    expect((await GET(req(), ctx)).status).toBe(401)
  })
})

describe('POST pruefen', () => {
  it('Leserin: 403, Pruefung nicht gerufen', async () => {
    h.darf.mockResolvedValue(false)
    const { POST } = await import('@/app/api/library/[libraryId]/website-seite/pruefen/route')
    expect((await POST(req({ sourceId: 'q1' }), ctx)).status).toBe(403)
    expect(h.pruefe).not.toHaveBeenCalled()
  })
  it('ohne sourceId: 400', async () => {
    const { POST } = await import('@/app/api/library/[libraryId]/website-seite/pruefen/route')
    expect((await POST(req({}), ctx)).status).toBe(400)
  })
  it('mit Recht: 200 mit Pruefung, kein Protokoll (liest nur)', async () => {
    const { POST } = await import('@/app/api/library/[libraryId]/website-seite/pruefen/route')
    const res = await POST(req({ sourceId: 'q1' }), ctx)
    expect(res.status).toBe(200)
    expect(h.pruefe.mock.calls[0][0]).toMatchObject({ sourceId: 'q1' })
    expect(h.protokolliere).not.toHaveBeenCalled()
  })
})

describe('POST veroeffentlichen', () => {
  it('Leserin: 403, nichts veroeffentlicht, kein Protokoll', async () => {
    h.darf.mockResolvedValue(false)
    const { POST } = await import('@/app/api/library/[libraryId]/website-seite/veroeffentlichen/route')
    expect((await POST(req({ sourceId: 'q1' }), ctx)).status).toBe(403)
    expect(h.veroeffentliche).not.toHaveBeenCalled()
    expect(h.protokolliere).not.toHaveBeenCalled()
  })
  it('trotzWarnungen kein Boolean: 400', async () => {
    const { POST } = await import('@/app/api/library/[libraryId]/website-seite/veroeffentlichen/route')
    expect((await POST(req({ sourceId: 'q1', trotzWarnungen: 'ja' }), ctx)).status).toBe(400)
    expect(h.veroeffentliche).not.toHaveBeenCalled()
  })
  it('veroeffentlicht: 200 und Protokoll mit kanal app', async () => {
    h.veroeffentliche.mockResolvedValue({ stand: 'veroeffentlicht', zeile: {}, bilderVeroeffentlicht: ['a.jpg'], adresse: '/explore/x', hinweis: null })
    const { POST } = await import('@/app/api/library/[libraryId]/website-seite/veroeffentlichen/route')
    const res = await POST(req({ sourceId: 'q1' }), ctx)
    expect(res.status).toBe(200)
    expect(h.veroeffentliche.mock.calls[0][0]).toMatchObject({ sourceId: 'q1', trotzWarnungen: false })
    expect(h.protokolliere).toHaveBeenCalledWith(expect.objectContaining({
      werkzeug: 'seite_veroeffentlichen', kanal: 'app', libraryId: 'lib-1', akteur: 'co@example.com', sourceId: 'q1', status: 'ok',
    }))
  })
  it('abgebrochen (Fehler/Warnung/Bild fehlt): 422 mit Grund', async () => {
    h.veroeffentliche.mockResolvedValue({ stand: 'abgebrochen', grund: 'Fehler: Bild "x.jpg" fehlt', pruefung: {} })
    const { POST } = await import('@/app/api/library/[libraryId]/website-seite/veroeffentlichen/route')
    const res = await POST(req({ sourceId: 'q1' }), ctx)
    expect(res.status).toBe(422)
    expect((await res.json()).grund).toContain('x.jpg')
  })
  it('Dienst wirft: 500 mit Meldung und Fehler-Eintrag im Protokoll', async () => {
    h.veroeffentliche.mockRejectedValue(new Error('Storage weg'))
    const { POST } = await import('@/app/api/library/[libraryId]/website-seite/veroeffentlichen/route')
    const res = await POST(req({ sourceId: 'q1' }), ctx)
    expect(res.status).toBe(500)
    expect(h.protokolliere).toHaveBeenCalledWith(expect.objectContaining({ kanal: 'app', status: 'fehler', fehler: 'Storage weg' }))
  })
})
